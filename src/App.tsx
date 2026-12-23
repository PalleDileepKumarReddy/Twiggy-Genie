import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  CartItem,
  DatasetImportStats,
  DietaryPreference,
  Dish,
  Restaurant,
  UserProfile,
} from './shared/types';
import { DEFAULT_LOCAL_PROFILE } from './shared/types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getSystemHealth } from './modules/api/apiClient';
import { subscribeToAuth } from './modules/firebase/authService';
import { testFirestoreConnection } from './modules/firebase/firebaseClient';
import { fetchUserProfile } from './modules/firebase/firestoreService';
import { AccountView, type AccountTab } from './modules/account/AccountView';
import { CartDrawer } from './modules/cart/CartDrawer';
import { DiscoverView } from './modules/discover/DiscoverView';
import { GenieChatView } from './modules/genie/GenieChatView';
import { TopNav, type AppRoute } from './modules/layout/TopNav';
import { OrdersView } from './modules/orders/OrdersView';
import { RestaurantsView } from './modules/restaurants/RestaurantsView';

const PROFILE_STORAGE_KEY = 'twiggy_genie_local_profile_v1';
const CART_STORAGE_KEY = 'twiggy_genie_cart_v1';

function loadLocalProfile(): UserProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_LOCAL_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return { ...DEFAULT_LOCAL_PROFILE, ...parsed, persistenceMode: 'local_draft' };
  } catch {
    return DEFAULT_LOCAL_PROFILE;
  }
}

function loadLocalCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

function TwiggyGenieApp() {
  const [route, setRoute] = useState<AppRoute>('discover');
  const [accountTab, setAccountTab] = useState<AccountTab>('profile');
  const [cartOpen, setCartOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile>(loadLocalProfile);
  const [cartItems, setCartItems] = useState<CartItem[]>(loadLocalCart);

  const [datasetStats, setDatasetStats] = useState<DatasetImportStats>({
    restaurantCount: 0,
    dishCount: 0,
    openRestaurantCount: 0,
    closedRestaurantCount: 0,
    flaggedInjectionCount: 0,
    intentCount: 0,
    targetRestaurantCount: 120,
    targetDishCount: 3000,
    cities: [],
    cuisines: [],
    importedAt: null,
    sourceLabel: null,
    storageBackend: 'memory_staged',
  });
  const [datasetVersion, setDatasetVersion] = useState(0);

  const [queuedGeniePrompt, setQueuedGeniePrompt] = useState<string | null>(null);
  const [quickCuisine, setQuickCuisine] = useState<string | undefined>(undefined);
  const [quickDietary, setQuickDietary] = useState<DietaryPreference | 'all' | undefined>(
    undefined,
  );
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();
    void getSystemHealth()
      .then((status) => setDatasetStats(status.dataset))
      .catch(() => {});

    const unsubscribe = subscribeToAuth((user) => {
      setFirebaseUser(user);
      if (user) {
        void fetchUserProfile(user.uid)
          .then((remoteProfile) => {
            if (remoteProfile) {
              setProfile(remoteProfile);
            } else {
              setProfile((prev) => ({
                ...prev,
                uid: user.uid,
                email: user.email || prev.email,
                fullName: user.displayName || prev.fullName,
              }));
            }
          })
          .catch(() => {});
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (profile.persistenceMode === 'local_draft') {
      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [profile]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 2400);
  };

  const handleAddToCart = (dish: Dish, restaurant: Restaurant) => {
    if (!restaurant.isOpen) {
      showToast(`${restaurant.name} is currently closed`);
      return;
    }
    setCartItems((prev) => {
      const existing = prev.find((item) => item.dish.id === dish.id);
      if (existing) {
        return prev.map((item) =>
          item.dish.id === dish.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          dish,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          quantity: 1,
        },
      ];
    });
    showToast(`Added ${dish.name} to bag`);
  };

  const handleUpdateQuantity = (dishId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.dish.id === dishId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveItem = (dishId: string) => {
    setCartItems((prev) => prev.filter((item) => item.dish.id !== dishId));
  };

  const openDatasetImporter = () => {
    setAccountTab('dataset');
    setRoute('account');
  };

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] text-[#14161A]">
      <TopNav
        activeRoute={route}
        onNavigate={(next) => {
          setRoute(next);
          if (next !== 'account') setAccountTab('profile');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 pb-20 md:pb-12">
        {route === 'discover' && (
          <DiscoverView
            profile={profile}
            datasetStats={datasetStats}
            onNavigate={setRoute}
            onAskGenie={(prompt) => {
              setQueuedGeniePrompt(prompt);
              setRoute('genie');
            }}
            onQuickFilterCuisine={(cuisine, dietary) => {
              setQuickCuisine(cuisine);
              setQuickDietary(dietary || 'all');
              setRoute('restaurants');
            }}
            onOpenDatasetImporter={openDatasetImporter}
          />
        )}

        {route === 'restaurants' && (
          <RestaurantsView
            profile={profile}
            cartItems={cartItems}
            initialCuisine={quickCuisine}
            initialDietary={quickDietary}
            datasetVersion={datasetVersion}
            onAddToCart={handleAddToCart}
            onUpdateQuantity={handleUpdateQuantity}
            onOpenDatasetImporter={openDatasetImporter}
          />
        )}

        {route === 'genie' && (
          <GenieChatView
            profile={profile}
            queuedPrompt={queuedGeniePrompt}
            onConsumeQueuedPrompt={() => setQueuedGeniePrompt(null)}
            onAddToCart={handleAddToCart}
            onOpenDatasetImporter={openDatasetImporter}
            onNavigateAccount={() => {
              setAccountTab('profile');
              setRoute('account');
            }}
          />
        )}

        {route === 'orders' && (
          <OrdersView
            authUid={firebaseUser?.uid || null}
            onNavigateRestaurants={() => setRoute('restaurants')}
            onNavigateAccount={() => {
              setAccountTab('integrations');
              setRoute('account');
            }}
          />
        )}

        {route === 'account' && (
          <AccountView
            initialTab={accountTab}
            firebaseUser={firebaseUser}
            profile={profile}
            datasetStats={datasetStats}
            onProfileChange={setProfile}
            onDatasetUpdated={(stats) => {
              setDatasetStats(stats);
              setDatasetVersion((v) => v + 1);
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#E6E6E2] bg-white pb-16 md:pb-0">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#6E7480]">
          <p className="font-medium text-[#14161A]">Twiggy Genie</p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={openDatasetImporter}
              className="hover:text-[#14161A] cursor-pointer"
            >
              Dataset schema
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountTab('integrations');
                setRoute('account');
              }}
              className="hover:text-[#14161A] cursor-pointer"
            >
              Integrations & MCP
            </button>
            <span>All prices in INR (₹)</span>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        profile={profile}
        onClose={() => setCartOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCartItems([])}
        onNavigateAccount={() => {
          setAccountTab('profile');
          setRoute('account');
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2 text-xs font-medium bg-[#14161A] text-white rounded-lg shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TwiggyGenieApp />
    </ErrorBoundary>
  );
}
