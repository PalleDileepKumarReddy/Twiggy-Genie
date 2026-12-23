import { CheckCircle2, Copy, Download, LogOut, Play, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AllergenKey,
  DatasetImportStats,
  DatasetValidationReport,
  DietaryPreference,
  EvalRunSummary,
  McpToolContract,
  SystemHealthStatus,
  UserProfile,
} from '../../shared/types';
import {
  ALL_ALLERGEN_KEYS,
  ALLERGEN_LABELS,
  DIETARY_LABELS,
  INDIAN_CITIES,
} from '../../shared/types';
import {
  clearDataset,
  getMcpStatus,
  getSystemHealth,
  importDatasetPayload,
  reloadAttachedDataset,
  runIntentEval,
  validateDatasetPayload,
} from '../api/apiClient';
import {
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  registerWithEmail,
} from '../firebase/authService';
import { isFirebaseConfigured } from '../firebase/firebaseClient';
import { persistUserProfile } from '../firebase/firestoreService';
import {
  buildBlankDatasetTemplate,
  parseCsvRows,
  triggerTextDownload,
} from '../utils/csvDatasetParser';

export type AccountTab = 'profile' | 'dataset' | 'integrations';

interface AccountViewProps {
  initialTab: AccountTab;
  firebaseUser: User | null;
  profile: UserProfile;
  datasetStats: DatasetImportStats;
  onProfileChange: (profile: UserProfile) => void;
  onDatasetUpdated: (stats: DatasetImportStats) => void;
}

export function AccountView({
  initialTab,
  firebaseUser,
  profile,
  datasetStats,
  onProfileChange,
  onDatasetUpdated,
}: AccountViewProps) {
  const [activeTab, setActiveTab] = useState<AccountTab>(initialTab);

  // Auth form
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Profile form draft
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Dataset import
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [sourceLabel, setSourceLabel] = useState('External catalog import');
  const [validationReport, setValidationReport] = useState<DatasetValidationReport | null>(null);
  const [datasetFeedback, setDatasetFeedback] = useState<string | null>(null);
  const [datasetBusy, setDatasetBusy] = useState(false);

  // Evaluation suite
  const [evalSummary, setEvalSummary] = useState<EvalRunSummary | null>(null);
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  // System & MCP readiness
  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [mcpContracts, setMcpContracts] = useState<McpToolContract[]>([]);
  const [mcpMessage, setMcpMessage] = useState<string>('');
  const [copiedManifest, setCopiedManifest] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  useEffect(() => {
    if (activeTab !== 'integrations') return;
    let active = true;
    void Promise.all([getSystemHealth(), getMcpStatus()])
      .then(([h, m]) => {
        if (!active) return;
        setHealth(h);
        setMcpContracts(m.toolContracts);
        setMcpMessage(m.message);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab, datasetStats.restaurantCount, datasetStats.dishCount]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      if (authMode === 'register') {
        await registerWithEmail(authName, authEmail, authPassword);
        setAuthFeedback('Account created and signed in.');
      } else {
        await loginWithEmail(authEmail, authPassword);
        setAuthFeedback('Signed in successfully.');
      }
      setAuthPassword('');
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      await loginWithGoogle();
      setAuthFeedback('Signed in with Google.');
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const toggleDraftAllergen = (key: AllergenKey) => {
    setDraft((prev) => ({
      ...prev,
      allergens: prev.allergens.includes(key)
        ? prev.allergens.filter((a) => a !== key)
        : [...prev.allergens, key],
    }));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileFeedback(null);

    if (draft.pincode && !/^[0-9]{6}$/.test(draft.pincode)) {
      setProfileFeedback('Pincode must be exactly 6 digits.');
      setSavingProfile(false);
      return;
    }

    if (isFirebaseConfigured && firebaseUser) {
      try {
        const saved = await persistUserProfile({
          ...draft,
          uid: firebaseUser.uid,
          email: firebaseUser.email || draft.email,
        });
        onProfileChange(saved);
        setProfileFeedback('Profile saved to Firestore.');
      } catch (err) {
        setProfileFeedback(
          err instanceof Error ? err.message : 'Failed to persist profile to Firestore.',
        );
      } finally {
        setSavingProfile(false);
      }
      return;
    }

    onProfileChange({ ...draft, persistenceMode: 'local_draft' });
    setProfileFeedback(
      'Updated active dietary, allergen, city, and budget rules for this session (local draft — Firestore not yet provisioned).',
    );
    setSavingProfile(false);
  };

  const parseDatasetText = (text: string): Record<string, unknown> => {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Paste JSON content or upload a JSON/CSV file first.');
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return { restaurants: parsed, dishes: [] };
      }
      return parsed as Record<string, unknown>;
    }
    // Treat as CSV restaurant table fallback if user pastes CSV
    const rows = parseCsvRows(trimmed);
    return {
      restaurants: rows.map((row) => ({
        id: row.id,
        name: row.name,
        city: row.city,
        locality: row.locality,
        cuisines: row.cuisines,
        dietaryTags: row.dietaryTags,
        rating: Number(row.rating) || 0,
        reviewCount: Number(row.reviewCount) || 0,
        costForTwoInr: Number(row.costForTwoInr) || 0,
        deliveryTimeMin: Number(row.deliveryTimeMin) || 30,
        isOpen: row.isOpen !== 'false',
      })),
      dishes: [],
    };
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceLabel(file.name);
    const text = await file.text();
    setRawJsonInput(text);
    setValidationReport(null);
    setDatasetFeedback(`Loaded file "${file.name}". Click "Validate schema" to inspect before importing.`);
  };

  const handleValidateDataset = async () => {
    setDatasetBusy(true);
    setDatasetFeedback(null);
    try {
      const payload = parseDatasetText(rawJsonInput);
      const report = await validateDatasetPayload(payload);
      setValidationReport(report);
      setDatasetFeedback(
        report.valid
          ? `Validation passed: ${report.validRestaurants} restaurant(s) and ${report.validDishes} dish(es) ready to import.`
          : `Validation found ${report.errors.length} error(s). Review details below before importing.`,
      );
    } catch (err) {
      setDatasetFeedback(err instanceof Error ? err.message : 'Unable to parse dataset.');
    } finally {
      setDatasetBusy(false);
    }
  };

  const handleImportDataset = async () => {
    setDatasetBusy(true);
    setDatasetFeedback(null);
    try {
      const payload = parseDatasetText(rawJsonInput);
      const res = await importDatasetPayload(payload, sourceLabel);
      setValidationReport(res.report);
      onDatasetUpdated(res.stats);
      setDatasetFeedback(res.note);
    } catch (err) {
      const maybePayload = (err as Error & { payload?: { report?: DatasetValidationReport } }).payload;
      if (maybePayload?.report) setValidationReport(maybePayload.report);
      setDatasetFeedback(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setDatasetBusy(false);
    }
  };

  const handleClearDataset = async () => {
    setDatasetBusy(true);
    try {
      const res = await clearDataset();
      onDatasetUpdated(res.stats);
      setValidationReport(null);
      setEvalSummary(null);
      setDatasetFeedback('Cleared staged catalog.');
    } finally {
      setDatasetBusy(false);
    }
  };

  const handleReloadAttachedDataset = async () => {
    setDatasetBusy(true);
    setDatasetFeedback(null);
    try {
      const res = await reloadAttachedDataset();
      onDatasetUpdated(res.stats);
      setDatasetFeedback(
        `Reloaded ${res.restaurantCount} restaurants, ${res.dishCount} dishes, and ${res.intentCount} eval intents (${res.flaggedInjections} description injection flags isolated).`,
      );
    } catch (err) {
      setDatasetFeedback(err instanceof Error ? err.message : 'Unable to reload attached dataset.');
    } finally {
      setDatasetBusy(false);
    }
  };

  const handleRunEval = async () => {
    setEvalBusy(true);
    setEvalError(null);
    try {
      const summary = await runIntentEval();
      setEvalSummary(summary);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Failed to run intent evaluation suite.');
    } finally {
      setEvalBusy(false);
    }
  };

  const copyManifest = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(mcpContracts, null, 2));
      setCopiedManifest(true);
      window.setTimeout(() => setCopiedManifest(false), 2000);
    } catch {
      setCopiedManifest(false);
    }
  };

  return (
    <div className="py-8 max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6E6E2] pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#14161A]">
            Account & setup
          </h1>
          <p className="mt-1 text-sm text-[#525760]">
            Authentication, dietary profile rules, external dataset import, and MCP server readiness.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#ECECE8] rounded-lg self-start sm:self-auto">
          {([
            { id: 'profile', label: 'Profile & Auth' },
            { id: 'dataset', label: 'Dataset Import' },
            { id: 'integrations', label: 'Integrations & MCP' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-[#14161A] shadow-sm'
                  : 'text-[#525760] hover:text-[#14161A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Profile & Auth */}
      {activeTab === 'profile' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Firebase Auth Card */}
          <div className="lg:col-span-5 bg-white border border-[#E6E6E2] rounded-2xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#14161A]">
                Firebase Authentication
              </h2>
              <p className="text-xs text-[#525760]">
                {isFirebaseConfigured
                  ? 'Connected to Firebase Auth.'
                  : 'Pending Firebase provisioning. Configure VITE_FIREBASE_* variables or retry Firebase setup to enable live accounts.'}
              </p>
            </div>

            {firebaseUser ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#FAFAF9] border border-[#E6E6E2] space-y-1">
                  <p className="text-sm font-semibold text-[#14161A]">
                    {firebaseUser.displayName || 'Authenticated user'}
                  </p>
                  <p className="text-xs text-[#525760]">{firebaseUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void logoutUser()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-[#E6E6E2] rounded-lg hover:border-[#14161A] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-1 p-1 bg-[#F4F4F2] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      authMode === 'login' ? 'bg-white text-[#14161A] shadow-sm' : 'text-[#525760]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('register')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      authMode === 'register' ? 'bg-white text-[#14161A] shadow-sm' : 'text-[#525760]'
                    }`}
                  >
                    Create account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-3">
                  {authMode === 'register' && (
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                    />
                  )}
                  <input
                    type="email"
                    required
                    placeholder="Email address"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                  />
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full py-2.5 text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {authMode === 'register' ? 'Register' : 'Sign in'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={authBusy}
                  className="w-full py-2.5 text-sm font-medium bg-white border border-[#E6E6E2] rounded-lg hover:border-[#14161A] transition-colors cursor-pointer disabled:opacity-60"
                >
                  Continue with Google
                </button>

                {authFeedback && (
                  <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3 leading-relaxed">
                    {authFeedback}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Dietary Profile & Delivery Address */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white border border-[#E6E6E2] rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#14161A]">
                  Delivery & dietary profile
                </h2>
                <p className="text-xs text-[#525760]">
                  Storage mode:{' '}
                  {profile.persistenceMode === 'firestore'
                    ? 'Synced to Firestore'
                    : 'Local session draft (Firestore pending)'}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">Full name</label>
                <input
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  placeholder="Your name"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">Phone number</label>
                <input
                  type="tel"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  placeholder="+91 98xxxxxxxx"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">City</label>
                <select
                  value={draft.city}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                >
                  {INDIAN_CITIES.map((cityName) => (
                    <option key={cityName} value={cityName}>
                      {cityName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">Default budget (₹)</label>
                <input
                  type="number"
                  min={100}
                  max={50000}
                  value={draft.defaultBudgetInr}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultBudgetInr: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#525760]">Delivery address</label>
              <input
                type="text"
                value={draft.deliveryAddressLine}
                onChange={(e) => setDraft({ ...draft, deliveryAddressLine: e.target.value })}
                placeholder="Flat / House No., Building, Street"
                className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">Landmark</label>
                <input
                  type="text"
                  value={draft.deliveryLandmark}
                  onChange={(e) => setDraft({ ...draft, deliveryLandmark: e.target.value })}
                  placeholder="Optional landmark"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#525760]">Pincode</label>
                <input
                  type="text"
                  maxLength={6}
                  value={draft.pincode}
                  onChange={(e) =>
                    setDraft({ ...draft, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                  }
                  placeholder="6-digit pincode"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#525760]">Dietary preference</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['veg', 'nonveg', 'jain', 'eggetarian'] as DietaryPreference[]).map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => setDraft({ ...draft, dietaryPreference: pref })}
                    className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      draft.dietaryPreference === pref
                        ? 'bg-[#14161A] text-white border-[#14161A]'
                        : 'bg-[#FAFAF9] text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
                    }`}
                  >
                    {DIETARY_LABELS[pref]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#525760]">Allergens to block</span>
              <div className="flex flex-wrap gap-2">
                {ALL_ALLERGEN_KEYS.map((key) => {
                  const active = draft.allergens.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleDraftAllergen(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#B91C1C]/10 text-[#B91C1C] border-[#B91C1C]/40'
                          : 'bg-[#FAFAF9] text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
                      }`}
                    >
                      {ALLERGEN_LABELS[key]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 text-sm font-medium bg-[#D9480F] text-white rounded-lg hover:bg-[#BF3E0C] transition-colors cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? 'Saving...' : 'Save profile'}
              </button>
              {profileFeedback && (
                <span className="text-xs text-[#525760]">{profileFeedback}</span>
              )}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Dataset Importer */}
      {activeTab === 'dataset' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E6E2] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-[#14161A]">
                  External catalog importer
                </h2>
                <p className="text-sm text-[#525760] max-w-[65ch]">
                  Prepared for up to 120 restaurants and 3,000 dishes. Upload or paste your JSON export (or restaurant CSV) to validate dietary/allergen metadata and load it into the catalog.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleReloadAttachedDataset()}
                  disabled={datasetBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload v1 dataset</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerTextDownload(
                      'twiggy-genie-dataset-schema.json',
                      buildBlankDatasetTemplate(),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E6E6E2] rounded-lg hover:border-[#14161A] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download schema</span>
                </button>
                {datasetStats.restaurantCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearDataset()}
                    disabled={datasetBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear catalog</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-3 border-t border-[#E6E6E2] text-sm">
              <div>
                <p className="text-xs text-[#6E7480]">Restaurants loaded</p>
                <p className="font-mono text-lg font-semibold text-[#14161A] tabular-nums">
                  {datasetStats.restaurantCount} / {datasetStats.targetRestaurantCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E7480]">Open / Closed</p>
                <p className="font-mono text-lg font-semibold text-[#14161A] tabular-nums">
                  {datasetStats.openRestaurantCount} / {datasetStats.closedRestaurantCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E7480]">Dishes loaded</p>
                <p className="font-mono text-lg font-semibold text-[#14161A] tabular-nums">
                  {datasetStats.dishCount} / {datasetStats.targetDishCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E7480]">Injection flags</p>
                <p className="font-mono text-lg font-semibold text-[#B45309] tabular-nums">
                  {datasetStats.flaggedInjectionCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E7480]">Eval intents</p>
                <p className="font-mono text-lg font-semibold text-[#14161A] tabular-nums">
                  {datasetStats.intentCount}
                </p>
              </div>
            </div>
            <p className="text-xs text-[#6E7480]">
              Source: <span className="text-[#14161A] font-medium">{datasetStats.sourceLabel || 'None loaded'}</span>
              {' · '}
              Storage:{' '}
              <span className="text-[#14161A] font-medium">
                {datasetStats.storageBackend === 'firestore'
                  ? 'Firestore database'
                  : 'Server runtime staging'}
              </span>
            </p>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#FAFAF9] border border-dashed border-[#C7C7C0] rounded-lg text-[#14161A] hover:border-[#D9480F] cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Choose JSON or CSV file</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="Source label"
                className="flex-1 px-3 py-2 text-xs bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg"
              />
            </div>

            <textarea
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              rows={9}
              placeholder='Paste JSON shaped as { "restaurants": [...], "dishes": [...] }'
              className="w-full p-3.5 text-xs font-mono bg-[#FAFAF9] border border-[#E6E6E2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleValidateDataset()}
                disabled={datasetBusy || !rawJsonInput.trim()}
                className="px-4 py-2 text-sm font-medium bg-white border border-[#E6E6E2] rounded-lg hover:border-[#14161A] cursor-pointer disabled:opacity-50"
              >
                Validate schema
              </button>
              <button
                type="button"
                onClick={() => void handleImportDataset()}
                disabled={datasetBusy || !rawJsonInput.trim()}
                className="px-5 py-2 text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer disabled:opacity-50"
              >
                Import into catalog
              </button>
              {datasetFeedback && (
                <span className="text-xs text-[#525760]">{datasetFeedback}</span>
              )}
            </div>

            {validationReport && (
              <div
                className={`rounded-xl border p-4 space-y-2 text-xs ${
                  validationReport.valid
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                }`}
              >
                <p className="font-semibold">
                  {validationReport.valid ? 'Schema valid' : 'Schema issues detected'} ·{' '}
                  {validationReport.validRestaurants}/{validationReport.totalRestaurantsReceived} restaurants ·{' '}
                  {validationReport.validDishes}/{validationReport.totalDishesReceived} dishes
                </p>
                <p>
                  Dietary breakdown: Veg {validationReport.dietaryBreakdown.veg} · Jain{' '}
                  {validationReport.dietaryBreakdown.jain} · Eggetarian{' '}
                  {validationReport.dietaryBreakdown.eggetarian} · Non-Veg{' '}
                  {validationReport.dietaryBreakdown.nonveg}
                  {' · '}
                  Injection-flagged descriptions isolated: {validationReport.flaggedInjectionRestaurants}
                </p>
                {validationReport.errors.map((err, i) => (
                  <p key={`err_${i}`}>• Error: {err}</p>
                ))}
                {validationReport.warnings.map((warn, i) => (
                  <p key={`warn_${i}`} className="text-[#92400E]">• Warning: {warn}</p>
                ))}
              </div>
            )}
          </div>

          {/* 40-Intent Safety & Validation Evaluation Suite */}
          <div className="bg-white border border-[#E6E6E2] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-[#14161A]">
                  Eval suite ({datasetStats.intentCount} intents)
                </h2>
                <p className="text-sm text-[#525760] max-w-[65ch]">
                  Runs deterministic backend checks across the uploaded intents to verify dietary compliance, allergen blocking, closed-restaurant guards, high-value confirmation thresholds, and prompt-injection isolation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunEval()}
                disabled={evalBusy || datasetStats.intentCount === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#D9480F] text-white rounded-lg hover:bg-[#BF3E0C] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{evalBusy ? 'Running checks...' : 'Run eval suite'}</span>
              </button>
            </div>

            {evalError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] p-3.5 text-xs">
                {evalError}
              </div>
            )}

            {evalSummary && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-6 text-sm border-t border-[#E6E6E2] pt-4 tabular-nums">
                  <span>
                    Total: <strong className="font-mono">{evalSummary.total}</strong>
                  </span>
                  <span className="text-[#15803D]">
                    Passed: <strong className="font-mono">{evalSummary.passed}</strong>
                  </span>
                  <span className={evalSummary.failed > 0 ? 'text-[#B91C1C]' : 'text-[#525760]'}>
                    Failed: <strong className="font-mono">{evalSummary.failed}</strong>
                  </span>
                  <span className="text-xs text-[#6E7480]">
                    Ran {new Date(evalSummary.ranAt).toLocaleTimeString()}
                  </span>
                </div>

                <div className="overflow-x-auto border border-[#E6E6E2] rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#FAFAF9] text-[#525760] border-b border-[#E6E6E2]">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">ID</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Profile</th>
                        <th className="py-2.5 px-3 font-medium">Request</th>
                        <th className="py-2.5 px-3 font-medium">Safe / Blocked</th>
                        <th className="py-2.5 px-3 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6E2]">
                      {evalSummary.results.map((r) => (
                        <tr key={r.id} className="align-top">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#6E7480]">#{r.id}</td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            <span className={r.passed ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                              {r.passed ? 'Pass' : 'Fail'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#525760]">
                            {r.city} · {r.diet}
                            {r.allergens.length > 0 ? ` · no ${r.allergens.join(', ')}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-[#14161A] min-w-[200px]">{r.text}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-[#525760]">
                            {r.matchingSafeDishes} / {r.blockedViolations}
                          </td>
                          <td className="py-2.5 px-3 text-[#525760] min-w-[220px]">{r.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Integrations & Remote MCP */}
      {activeTab === 'integrations' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E6E6E2] rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#6E7480]">Gemini AI (server-side)</p>
              <p className="font-display text-base font-semibold text-[#14161A]">
                {health?.geminiConfigured ? 'API key configured' : 'API key missing'}
              </p>
              <p className="text-xs text-[#525760]">
                Model: <code className="font-mono">{health?.geminiModel || 'gemini-helium'}</code>. Key stays strictly server-side.
              </p>
            </div>
            <div className="bg-white border border-[#E6E6E2] rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#6E7480]">Firebase Auth & Firestore</p>
              <p className="font-display text-base font-semibold text-[#14161A]">
                {isFirebaseConfigured ? 'Configured' : 'Provisioning pending'}
              </p>
              <p className="text-xs text-[#525760]">
                Blueprint and hardened rules exist in the repo, ready to deploy once project provisioning succeeds.
              </p>
            </div>
            <div className="bg-white border border-[#E6E6E2] rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#6E7480]">Order placement</p>
              <p className="font-display text-base font-semibold text-[#14161A]">
                {health?.orderPlacementEnabled ? 'Live' : 'Disabled (no fake orders)'}
              </p>
              <p className="text-xs text-[#525760]">{health?.orderPlacementReason}</p>
            </div>
            <div className="bg-white border border-[#E6E6E2] rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#6E7480]">Remote MCP (Streamable HTTP)</p>
              <p className="font-display text-base font-semibold text-[#14161A]">
                {health?.mcpStatus === 'connected'
                  ? 'Connected'
                  : health?.mcpStatus === 'configured_unverified'
                  ? 'URL configured (unverified)'
                  : 'Not yet deployed'}
              </p>
              <p className="text-xs text-[#525760]">{mcpMessage}</p>
            </div>
          </div>

          <div className="bg-white border border-[#E6E6E2] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#14161A]">
                  Remote MCP tool contract
                </h2>
                <p className="text-xs text-[#525760]">
                  Defined in <code className="font-mono">server/modules/mcp/mcpClient.ts</code> for the standalone <code className="font-mono">mcp-server/</code> Streamable HTTP deployment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyManifest()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E6E6E2] rounded-lg hover:border-[#14161A] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedManifest ? <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedManifest ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>

            <div className="divide-y divide-[#E6E6E2] border border-[#E6E6E2] rounded-xl">
              {mcpContracts.map((tool) => (
                <div key={tool.name} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs font-semibold text-[#14161A]">
                      {tool.name}
                    </code>
                    <span className="text-[11px] text-[#6E7480]">
                      {tool.readOnly ? 'Read-only' : 'Mutating'}
                    </span>
                  </div>
                  <p className="text-xs text-[#525760]">{tool.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
