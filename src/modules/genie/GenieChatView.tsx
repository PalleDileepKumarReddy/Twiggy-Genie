import { AlertTriangle, Plus, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  Dish,
  GenieChatResponse,
  Restaurant,
  UserProfile,
} from '../../shared/types';
import { ALLERGEN_LABELS, DIETARY_LABELS } from '../../shared/types';
import { sendGenieMessage } from '../api/apiClient';

interface GenieMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: GenieChatResponse;
  error?: string;
}

interface GenieChatViewProps {
  profile: UserProfile;
  queuedPrompt?: string | null;
  onConsumeQueuedPrompt: () => void;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
  onOpenDatasetImporter: () => void;
  onNavigateAccount: () => void;
}

const STARTER_PROMPTS = [
  'Find a Jain dinner under ₹400 without peanuts',
  'Suggest a high-protein veg lunch arriving in under 30 min',
  'What South Indian dishes match my allergen profile?',
  'Plan a meal for two under ₹700',
];

export function GenieChatView({
  profile,
  queuedPrompt,
  onConsumeQueuedPrompt,
  onAddToCart,
  onOpenDatasetImporter,
  onNavigateAccount,
}: GenieChatViewProps) {
  const [messages, setMessages] = useState<GenieMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const dispatchMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: GenieMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [
      ...messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text })),
    ];

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const response = await sendGenieMessage(trimmed, nextHistory, profile);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: response.reply,
          response,
        },
      ]);
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unable to reach Genie AI right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: errorMessage,
          error: errorMessage,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (queuedPrompt) {
      const prompt = queuedPrompt;
      onConsumeQueuedPrompt();
      void dispatchMessage(prompt);
    }
  }, [queuedPrompt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  return (
    <div className="py-8 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6E6E2] pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#14161A]">
            Genie AI
          </h1>
          <p className="mt-1 text-sm text-[#525760]">
            Natural-language food discovery paired with deterministic backend dietary and allergen checks.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateAccount}
          className="text-xs font-medium text-[#525760] hover:text-[#D9480F] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
        >
          Edit profile rules
        </button>
      </div>

      {/* Active Profile Guard Context */}
      <div className="bg-white border border-[#E6E6E2] rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#525760]">
        <span className="font-semibold text-[#14161A] inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#15803D]" />
          Active backend guard
        </span>
        <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
        <span>City: <strong className="text-[#14161A] font-medium">{profile.city}</strong></span>
        <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
        <span>Diet: <strong className="text-[#14161A] font-medium">{DIETARY_LABELS[profile.dietaryPreference]}</strong></span>
        <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
        <span>
          Allergens:{' '}
          <strong className="text-[#14161A] font-medium">
            {profile.allergens.length > 0
              ? profile.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')
              : 'None set'}
          </strong>
        </span>
        <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
        <span className="tabular-nums">
          Budget: <strong className="text-[#14161A] font-medium">₹{profile.defaultBudgetInr}</strong>
        </span>
      </div>

      {/* Conversation Surface */}
      <div className="bg-white border border-[#E6E6E2] rounded-2xl flex flex-col min-h-[460px] max-h-[65vh]">
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-6">
              <div className="w-11 h-11 rounded-full bg-[#F4F4F2] flex items-center justify-center text-[#D9480F]">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h2 className="font-display text-xl font-semibold text-[#14161A]">
                  What are you in the mood for?
                </h2>
                <p className="text-sm text-[#525760] leading-relaxed">
                  Genie parses your craving server-side via Gemini, then verifies every candidate dish against the backend dietary and allergen rules.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5 w-full max-w-xl">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void dispatchMessage(prompt)}
                    className="text-left px-4 py-3 text-xs sm:text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-xl text-[#14161A] hover:border-[#D9480F] hover:bg-white transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#14161A] text-white'
                      : msg.error
                      ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                      : 'bg-[#F4F4F2] text-[#14161A]'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.response && (
                  <div className="mt-3 w-full max-w-[92%] space-y-3">
                    <div className="text-xs text-[#6E7480] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-[#14161A]">Parsed intent</span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.response.parsedIntent.summary}</span>
                      {msg.response.parsedIntent.maxPriceInr && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">Max ₹{msg.response.parsedIntent.maxPriceInr}</span>
                        </>
                      )}
                      {msg.response.parsedIntent.maxDeliveryTimeMin && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">≤ {msg.response.parsedIntent.maxDeliveryTimeMin} min</span>
                        </>
                      )}
                    </div>

                    {msg.response.datasetEmpty && (
                      <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-[#92400E] leading-relaxed">
                          The catalog currently has 0 restaurants loaded. Import your external dataset to receive backend-validated dish cards.
                        </div>
                        <button
                          type="button"
                          onClick={onOpenDatasetImporter}
                          className="px-3.5 py-1.5 text-xs font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Import dataset
                        </button>
                      </div>
                    )}

                    {msg.response.validatedRecommendations.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        {msg.response.validatedRecommendations.map((rec) => (
                          <div
                            key={rec.dish.id}
                            className="bg-white border border-[#E6E6E2] rounded-xl p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span
                                  className={
                                    rec.validationStatus === 'verified_safe'
                                      ? 'font-medium text-[#15803D] inline-flex items-center gap-1'
                                      : 'font-medium text-[#B45309] inline-flex items-center gap-1'
                                  }
                                >
                                  {rec.validationStatus === 'verified_safe' ? (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  )}
                                  {rec.validationStatus === 'verified_safe'
                                    ? 'Backend passed'
                                    : 'Verify allergen'}
                                </span>
                                <span className="font-mono font-semibold text-[#14161A] tabular-nums">
                                  ₹{rec.dish.priceInr}
                                </span>
                              </div>
                              <h3 className="font-display text-sm font-semibold text-[#14161A]">
                                {rec.dish.name}
                              </h3>
                              <p className="text-xs text-[#525760]">
                                {rec.restaurant.name} · {rec.restaurant.deliveryTimeMin} min
                              </p>
                              <p className="text-[11px] text-[#6E7480]">{rec.reason}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onAddToCart(rec.dish, rec.restaurant)}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add to bag</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.response.blockedCandidates.length > 0 && (
                      <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 space-y-1.5">
                        <p className="text-xs font-semibold text-[#991B1B]">
                          Blocked by backend safety validator ({msg.response.blockedCandidates.length})
                        </p>
                        {msg.response.blockedCandidates.map((blocked) => (
                          <p key={blocked.dishId} className="text-xs text-[#7F1D1D]">
                            {blocked.dishName} ({blocked.restaurantName}): {blocked.reasons.join(' ')}
                          </p>
                        ))}
                      </div>
                    )}

                    <p className="text-[11px] text-[#6E7480]">{msg.response.safetyNotice}</p>
                  </div>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="text-xs text-[#525760]">
              Consulting Genie AI and verifying candidates on the backend...
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void dispatchMessage(input);
          }}
          className="border-t border-[#E6E6E2] p-3 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe what you want to eat, budget, cuisine, or delivery time..."
            disabled={sending}
            className="flex-1 px-4 py-2.5 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D9480F] disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-[#D9480F] text-white rounded-xl hover:bg-[#BF3E0C] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
