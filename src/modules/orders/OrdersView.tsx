import { CheckCircle2, Clock, Package, ShieldCheck, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { OrderRecord, OrderStatus } from '../../shared/types';
import { getOrdersFromApi } from '../api/apiClient';
import { fetchUserOrdersFromFirestore } from '../firebase/firestoreService';
import { isFirebaseConfigured } from '../firebase/firebaseClient';

interface OrdersViewProps {
  authUid: string | null;
  onNavigateRestaurants: () => void;
  onNavigateAccount: () => void;
}

const TRACKING_STEPS: Array<{
  key: OrderStatus;
  label: string;
  description: string;
  Icon: typeof Clock;
}> = [
  {
    key: 'received',
    label: 'Received',
    description: 'Order validated and logged',
    Icon: Clock,
  },
  {
    key: 'confirmed',
    label: 'Confirmed',
    description: 'Kitchen accepted the ticket',
    Icon: ShieldCheck,
  },
  {
    key: 'preparing',
    label: 'Preparing',
    description: 'Freshly cooked per dietary notes',
    Icon: Package,
  },
  {
    key: 'out_for_delivery',
    label: 'On the way',
    description: 'Partner en route to your address',
    Icon: Truck,
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'Handed over at doorstep',
    Icon: CheckCircle2,
  },
];

export function OrdersView({
  authUid,
  onNavigateRestaurants,
  onNavigateAccount,
}: OrdersViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (isFirebaseConfigured && authUid) {
          const firestoreOrders = await fetchUserOrdersFromFirestore(authUid);
          if (!active) return;
          setOrders(firestoreOrders);
          setStatusMessage(
            firestoreOrders.length === 0 ? 'No live orders placed on this account yet.' : '',
          );
        } else {
          const apiResult = await getOrdersFromApi();
          if (!active) return;
          setOrders(apiResult.orders);
          setStatusMessage(apiResult.message);
        }
      } catch (err) {
        if (!active) return;
        setStatusMessage(
          err instanceof Error ? err.message : 'Unable to load order history.',
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [authUid]);

  return (
    <div className="py-8 max-w-4xl mx-auto space-y-8">
      <div className="border-b border-[#E6E6E2] pb-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#14161A]">
          Orders & tracking
        </h1>
        <p className="mt-1 text-sm text-[#525760]">
          Live order status and immutable order history backed by Firestore.
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#525760]">Checking order records...</div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-[#E6E6E2] rounded-2xl p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="font-display text-xl font-semibold text-[#14161A]">
              No live orders recorded
            </h2>
            <p className="text-sm text-[#525760] leading-relaxed max-w-[65ch]">
              {statusMessage ||
                'Twiggy Genie never fabricates order confirmations. Once Firebase Firestore and payment/fulfillment webhooks are connected, every verified order appears here with live tracking updates.'}
            </p>
          </div>

          {/* Real Tracking Stage Pipeline Specification */}
          <div className="pt-4 border-t border-[#E6E6E2] space-y-3">
            <p className="text-xs font-medium text-[#525760]">
              Tracking state flow ready for Firestore <code className="font-mono">users/&#123;uid&#125;/orders</code>
            </p>
            <div className="grid sm:grid-cols-5 gap-3">
              {TRACKING_STEPS.map((step, idx) => (
                <div
                  key={step.key}
                  className="bg-[#FAFAF9] border border-[#E6E6E2] rounded-xl p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[#6E7480]">
                    <step.Icon className="w-4 h-4" />
                    <span className="font-mono text-[11px] tabular-nums">0{idx + 1}</span>
                  </div>
                  <p className="font-display text-xs font-semibold text-[#14161A]">
                    {step.label}
                  </p>
                  <p className="text-[11px] text-[#6E7480] leading-snug">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onNavigateRestaurants}
              className="px-4 py-2 text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
            >
              Browse restaurants
            </button>
            <button
              type="button"
              onClick={onNavigateAccount}
              className="px-4 py-2 text-sm font-medium bg-white border border-[#E6E6E2] rounded-lg text-[#14161A] hover:border-[#14161A] transition-colors cursor-pointer"
            >
              View integration status
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.orderId}
              className="bg-white border border-[#E6E6E2] rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-[#6E7480]">#{order.orderId}</p>
                  <h2 className="font-display text-lg font-semibold text-[#14161A]">
                    {order.restaurantName}
                  </h2>
                  <p className="text-xs text-[#525760]">{order.deliveryAddressSnapshot}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-base font-semibold text-[#14161A]">
                    ₹{order.totalInr}
                  </p>
                  <p className="text-xs font-medium text-[#D9480F] capitalize">
                    {order.status.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-2 pt-3 border-t border-[#E6E6E2]">
                {TRACKING_STEPS.map((step, idx) => {
                  const activeIndex = TRACKING_STEPS.findIndex((s) => s.key === order.status);
                  const reached = idx <= activeIndex;
                  return (
                    <div key={step.key} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          reached ? 'bg-[#D9480F]' : 'bg-[#E6E6E2]'
                        }`}
                      />
                      <p
                        className={`text-[11px] font-medium ${
                          reached ? 'text-[#14161A]' : 'text-[#6E7480]'
                        }`}
                      >
                        {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
