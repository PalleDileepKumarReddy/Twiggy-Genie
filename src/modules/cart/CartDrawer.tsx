import {
  AlertTriangle,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { CartItem, UserProfile, ValidationResult } from '../../shared/types';
import { DIETARY_LABELS } from '../../shared/types';
import { checkCartWithBackend, submitOrderAttempt } from '../api/apiClient';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  profile: UserProfile;
  onClose: () => void;
  onUpdateQuantity: (dishId: string, delta: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onNavigateAccount: () => void;
}

export function CartDrawer({
  open,
  items,
  profile,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onNavigateAccount,
}: CartDrawerProps) {
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.dish.priceInr * item.quantity, 0);
  const gst = Math.round(subtotal * 0.05);
  const deliveryFee = subtotal > 0 ? 40 : 0;
  const total = subtotal + gst + deliveryFee;

  const deliveryAddress = [
    profile.deliveryAddressLine,
    profile.deliveryLandmark,
    profile.city,
    profile.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const handleValidate = async () => {
    setValidating(true);
    setCheckoutError(null);
    try {
      const result = await checkCartWithBackend(items, profile);
      setValidation(result);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Backend validation failed.');
    } finally {
      setValidating(false);
    }
  };

  const handleAttemptCheckout = async () => {
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      const result = await submitOrderAttempt(items, profile, deliveryAddress);
      if (result.validation) setValidation(result.validation);
      setCheckoutError(result.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to place order right now.';
      const maybePayload = (err as Error & { payload?: { validation?: ValidationResult } }).payload;
      if (maybePayload?.validation) {
        setValidation(maybePayload.validation);
      }
      setCheckoutError(msg);
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside
        role="dialog"
        aria-label="Shopping bag"
        className="relative w-full max-w-md bg-[#FAFAF9] h-full flex flex-col shadow-2xl border-l border-[#E6E6E2]"
      >
        <div className="h-16 px-5 border-b border-[#E6E6E2] bg-white flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#14161A]">
              Your bag
            </h2>
            <p className="text-xs text-[#6E7480] tabular-nums">
              {items.reduce((sum, i) => sum + i.quantity, 0)} item(s) · {DIETARY_LABELS[profile.dietaryPreference]} guard
            </p>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearCart();
                  setValidation(null);
                  setCheckoutError(null);
                }}
                className="text-xs font-medium text-[#6E7480] hover:text-[#B91C1C] cursor-pointer px-2 py-1"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              aria-label="Close bag"
              onClick={onClose}
              className="p-2 rounded-lg text-[#525760] hover:bg-[#F4F4F2] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
              <p className="font-display text-lg font-semibold text-[#14161A]">
                Your bag is empty
              </p>
              <p className="text-sm text-[#525760] max-w-xs">
                Add dishes from any restaurant menu or ask Genie AI for backend-validated suggestions.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#E6E6E2] bg-white border border-[#E6E6E2] rounded-xl">
                {items.map((item) => (
                  <div key={item.dish.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <p className="text-[11px] text-[#6E7480] truncate">{item.restaurantName}</p>
                      <h3 className="font-display text-sm font-semibold text-[#14161A] truncate">
                        {item.dish.name}
                      </h3>
                      <p className="text-xs text-[#525760] tabular-nums">
                        {DIETARY_LABELS[item.dish.dietaryType]} · ₹{item.dish.priceInr} each
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="inline-flex items-center border border-[#E6E6E2] rounded-lg overflow-hidden bg-[#FAFAF9]">
                        <button
                          type="button"
                          aria-label={`Remove one ${item.dish.name}`}
                          onClick={() => onUpdateQuantity(item.dish.id, -1)}
                          className="p-1.5 hover:bg-[#ECECE8] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-xs font-mono font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.dish.name}`}
                          onClick={() => onUpdateQuantity(item.dish.id, 1)}
                          className="p-1.5 hover:bg-[#ECECE8] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#14161A] tabular-nums">
                          ₹{item.dish.priceInr * item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete ${item.dish.name}`}
                          onClick={() => onRemoveItem(item.dish.id)}
                          className="text-[#6E7480] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Validation Output */}
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => void handleValidate()}
                  disabled={validating}
                  className="w-full py-2.5 px-4 text-xs font-medium bg-white border border-[#E6E6E2] rounded-lg text-[#14161A] hover:border-[#14161A] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                  <span>{validating ? 'Validating on backend...' : 'Run backend safety check'}</span>
                </button>

                {validation && (
                  <div
                    className={`rounded-xl border p-4 text-xs space-y-2 ${
                      validation.safe
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    <p className="font-semibold inline-flex items-center gap-1.5">
                      {validation.safe ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <ShieldAlert className="w-4 h-4" />
                      )}
                      {validation.safe
                        ? 'Passed backend dietary & allergen checks'
                        : `${validation.violations.length} blocking safety violation(s) found`}
                    </p>
                    {validation.violations.map((v, idx) => (
                      <p key={`${v.dishId}_${idx}`} className="leading-relaxed">
                        • {v.message}
                      </p>
                    ))}
                    {validation.warnings.map((w, idx) => (
                      <p key={`w_${w.dishId}_${idx}`} className="text-[#92400E] flex items-start gap-1.5 leading-relaxed">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w.message}</span>
                      </p>
                    ))}
                  </div>
                )}

                {validation?.requiresExtraConfirmation && (
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] text-[#92400E] p-3.5 text-xs space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Secondary confirmation required (above ₹2,000)
                    </p>
                    <p className="leading-relaxed">
                      Orders above ₹2,000 require an extra confirmation step before payment or dispatch when live ordering is enabled.
                    </p>
                  </div>
                )}

                {checkoutError && (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] p-3.5 text-xs leading-relaxed">
                    {checkoutError}
                  </div>
                )}
              </div>

              {/* Delivery address snapshot */}
              <div className="bg-white border border-[#E6E6E2] rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#525760]">Delivery address</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAccount();
                    }}
                    className="text-xs font-medium text-[#D9480F] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
                <p className="text-xs text-[#14161A] leading-relaxed">
                  {deliveryAddress || 'No address saved yet. Add your delivery address in Account.'}
                </p>
              </div>
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#E6E6E2] bg-white p-5 space-y-4">
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#525760]">
                <span>Item subtotal</span>
                <span className="font-mono">₹{subtotal}</span>
              </div>
              <div className="flex justify-between text-[#525760]">
                <span>GST (5%)</span>
                <span className="font-mono">₹{gst}</span>
              </div>
              <div className="flex justify-between text-[#525760]">
                <span>Delivery fee</span>
                <span className="font-mono">₹{deliveryFee}</span>
              </div>
              <div className="pt-2 border-t border-[#E6E6E2] flex justify-between text-sm font-semibold text-[#14161A]">
                <span>Total</span>
                <span className="font-mono">₹{total}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleAttemptCheckout()}
              disabled={checkingOut}
              className="w-full py-3 px-4 text-sm font-medium bg-[#14161A] text-white rounded-xl hover:bg-[#D9480F] transition-colors cursor-pointer disabled:opacity-60"
            >
              {checkingOut ? 'Verifying checkout...' : 'Validate & checkout'}
            </button>
            <p className="text-[11px] text-center text-[#6E7480] leading-snug">
              Live order placement stays paused until Firestore & fulfillment webhooks are connected.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
