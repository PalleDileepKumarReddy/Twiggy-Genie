import { ShoppingBag, Sparkles, Compass, Store, PackageCheck, User } from 'lucide-react';

export type AppRoute = 'discover' | 'restaurants' | 'genie' | 'orders' | 'account';

interface TopNavProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  cartCount: number;
  onOpenCart: () => void;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string }> = [
  { id: 'discover', label: 'Discover' },
  { id: 'restaurants', label: 'Restaurants' },
  { id: 'genie', label: 'Genie AI' },
  { id: 'orders', label: 'Orders' },
  { id: 'account', label: 'Account' },
];

export function TopNav({
  activeRoute,
  onNavigate,
  cartCount,
  onOpenCart,
}: TopNavProps) {
  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-[#FAFAF9]/95 backdrop-blur-sm border-b border-[#E6E6E2]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="font-display text-lg font-bold tracking-tight text-[#14161A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded"
          >
            Twiggy Genie
          </button>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#525760]"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded ${
                    active
                      ? 'text-[#14161A] font-semibold'
                      : 'text-[#525760] hover:text-[#14161A]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#D9480F]" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="tabular-nums">Bag ({cartCount})</span>
          </button>
        </div>
      </header>

      {/* Mobile bottom tab bar — compact height keeping sticky chrome well under 15% of viewport */}
      <nav
        aria-label="Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-t border-[#E6E6E2] grid grid-cols-5"
      >
        {([
          { id: 'discover', label: 'Discover', Icon: Compass },
          { id: 'restaurants', label: 'Menus', Icon: Store },
          { id: 'genie', label: 'Genie', Icon: Sparkles },
          { id: 'orders', label: 'Orders', Icon: PackageCheck },
          { id: 'account', label: 'Account', Icon: User },
        ] as const).map(({ id, label, Icon }) => {
          const active = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                active ? 'text-[#D9480F]' : 'text-[#525760]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
