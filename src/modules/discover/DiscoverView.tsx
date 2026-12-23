import { ArrowRight, Search } from 'lucide-react';
import { useState } from 'react';
import type {
  DatasetImportStats,
  DietaryPreference,
  UserProfile,
} from '../../shared/types';
import { DIETARY_LABELS } from '../../shared/types';
import type { AppRoute } from '../layout/TopNav';

interface DiscoverViewProps {
  profile: UserProfile;
  datasetStats: DatasetImportStats;
  onNavigate: (route: AppRoute) => void;
  onAskGenie: (prompt: string) => void;
  onQuickFilterCuisine: (cuisine: string, dietary?: DietaryPreference) => void;
  onOpenDatasetImporter: () => void;
}

const CUISINE_COLLECTIONS: Array<{
  title: string;
  subtitle: string;
  cuisine: string;
  dietary?: DietaryPreference;
  image: string;
  alt: string;
}> = [
  {
    title: 'North Indian & Tandoor',
    subtitle: 'Smoky dals, charcoal breads, slow gravies',
    cuisine: 'North Indian',
    image: '/src/assets/images/cuisine_north_indian_1798028260927.jpg',
    alt: 'North Indian dal makhani, charred paneer tikka, and tandoori roti',
  },
  {
    title: 'South Indian Coastal',
    subtitle: 'Crisp dosas, filter coffee, coconut chutneys',
    cuisine: 'South Indian',
    image: '/src/assets/images/cuisine_south_indian_1798028258556.jpg',
    alt: 'Golden crisp masala dosa with coconut and tomato chutneys and sambar',
  },
  {
    title: 'Jain & Sattvic Kitchens',
    subtitle: 'Zero onion, zero garlic, root-vegetable free',
    cuisine: 'Jain',
    dietary: 'jain',
    image: '/src/assets/images/cuisine_jain_sattvic_1798028261869.jpg',
    alt: 'Sattvic Jain bowl with saffron rice, kofta, cucumber raita, and pomegranate',
  },
  {
    title: 'Street & Tiffin Craft',
    subtitle: 'Evening chaat, regional snacks, masala chai',
    cuisine: 'Street Food',
    image: '/src/assets/images/cuisine_street_tiffin_1798028263519.jpg',
    alt: 'Indian papdi chaat with chutney and a brass tumbler of masala chai',
  },
];

export function DiscoverView({
  profile,
  datasetStats,
  onNavigate,
  onAskGenie,
  onQuickFilterCuisine,
  onOpenDatasetImporter,
}: DiscoverViewProps) {
  const [promptInput, setPromptInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed) {
      onNavigate('genie');
      return;
    }
    onAskGenie(trimmed);
  };

  return (
    <div className="space-y-16 lg:space-y-20">
      {/* Storefront Split Hero */}
      <section className="pt-8 sm:pt-12 lg:pt-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <p className="text-xs sm:text-sm font-medium text-[#525760] tracking-wide">
                {profile.city} · {DIETARY_LABELS[profile.dietaryPreference]} profile · ₹{profile.defaultBudgetInr} default budget
              </p>
              <h1
                className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.06] text-[#14161A]"
                style={{ textWrap: 'balance' }}
              >
                Indian dining, matched to how you actually eat.
              </h1>
              <p className="text-base sm:text-[17px] leading-relaxed text-[#525760] max-w-[56ch]">
                Tell Genie what you are craving in plain English. Every dish suggestion is checked by our backend validator against your dietary rules, Jain restrictions, allergens, and budget before reaching your bag.
              </p>
            </div>

            <div className="space-y-4">
              <form
                onSubmit={handleSubmit}
                className="flex flex-col sm:flex-row gap-2.5 bg-white border border-[#E6E6E2] rounded-xl p-2 shadow-sm"
              >
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-[#6E7480] absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="e.g. Jain dinner under ₹400 without peanuts in 30 min"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-transparent text-[#14161A] placeholder:text-[#6E7480] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#D9480F] text-white rounded-lg hover:bg-[#BF3E0C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Ask Genie</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#525760]">
                <button
                  type="button"
                  onClick={() => onNavigate('restaurants')}
                  className="underline underline-offset-4 decoration-[#D4D4CE] hover:decoration-[#14161A] hover:text-[#14161A] transition-colors cursor-pointer"
                >
                  Browse restaurants
                </button>
                <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                <button
                  type="button"
                  onClick={onOpenDatasetImporter}
                  className="underline underline-offset-4 decoration-[#D4D4CE] hover:decoration-[#14161A] hover:text-[#14161A] transition-colors cursor-pointer"
                >
                  Import external catalog ({datasetStats.restaurantCount} / {datasetStats.targetRestaurantCount} restaurants)
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] sm:min-h-[380px] rounded-2xl overflow-hidden bg-[#1D2026]">
              <img
                src="/src/assets/images/hero_indian_dining_1798028260350.jpg"
                alt="Contemporary Indian dinner spread with dal, saffron rice, kulcha, and paneer tikka"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:absolute lg:inset-0"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white">
                <div>
                  <p className="text-xs font-medium text-white/80">Server-validated ordering</p>
                  <p className="font-display text-lg font-semibold leading-snug">
                    Allergen & dietary rules enforced outside the AI model
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column architecture strip below hero */}
        <div className="mt-10 pt-8 border-t border-[#E6E6E2] grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
          <div>
            <p className="font-mono text-xl font-semibold text-[#14161A] tabular-nums">
              {datasetStats.restaurantCount} / {datasetStats.targetRestaurantCount}
            </p>
            <p className="mt-1 text-xs sm:text-sm text-[#525760]">Restaurants loaded in catalog</p>
          </div>
          <div>
            <p className="font-mono text-xl font-semibold text-[#14161A] tabular-nums">
              {datasetStats.dishCount} / {datasetStats.targetDishCount}
            </p>
            <p className="mt-1 text-xs sm:text-sm text-[#525760]">Dishes indexed for filtering</p>
          </div>
          <div>
            <p className="font-display text-xl font-semibold text-[#14161A]">4 Diets</p>
            <p className="mt-1 text-xs sm:text-sm text-[#525760]">Veg, Non-Veg, Jain, Eggetarian</p>
          </div>
          <div>
            <p className="font-display text-xl font-semibold text-[#14161A]">9 Allergens</p>
            <p className="mt-1 text-xs sm:text-sm text-[#525760]">Checked on backend before checkout</p>
          </div>
        </div>
      </section>

      {/* Regional & Dietary Collections */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#14161A]">
              Explore by kitchen style
            </h2>
            <p className="mt-1 text-sm text-[#525760]">
              Jump straight into filtered menus once your external dataset is imported.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('restaurants')}
            className="text-sm font-medium text-[#14161A] hover:text-[#D9480F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View all filters</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CUISINE_COLLECTIONS.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onQuickFilterCuisine(item.cuisine, item.dietary)}
              className="group text-left flex flex-col bg-white border border-[#E6E6E2] rounded-xl overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F]"
            >
              <div className="aspect-[4/3] w-full bg-[#ECECE8] overflow-hidden">
                <img
                  src={item.image}
                  alt={item.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#14161A] group-hover:text-[#D9480F] transition-colors">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#525760]">{item.subtitle}</p>
                </div>
                <span className="text-xs font-medium text-[#6E7480] group-hover:text-[#14161A] transition-colors">
                  Filter catalog
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Catalog Preparation Callout */}
      {datasetStats.restaurantCount === 0 && (
        <section className="bg-white border border-[#E6E6E2] rounded-2xl p-6 sm:p-8 lg:p-10">
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-2">
              <p className="text-xs font-medium text-[#B45309]">External dataset ready</p>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#14161A]">
                Ready for your 120-restaurant, 3,000-dish catalog
              </h2>
              <p className="text-sm leading-relaxed text-[#525760] max-w-[65ch]">
                No hardcoded sample restaurant dataset is bundled as the final catalog. Upload a JSON or CSV export via the Dataset Importer to populate restaurant listings, menus, search facets, allergen checks, and Genie AI matching.
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <button
                type="button"
                onClick={onOpenDatasetImporter}
                className="px-5 py-2.5 text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Dataset Importer
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
