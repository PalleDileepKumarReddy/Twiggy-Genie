import {
  ArrowLeft,
  Clock,
  Plus,
  Minus,
  Search,
  SlidersHorizontal,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  AllergenKey,
  CartItem,
  DatasetImportStats,
  DietaryPreference,
  Dish,
  Restaurant,
  RestaurantFilterParams,
  UserProfile,
} from '../../shared/types';
import {
  ALL_ALLERGEN_KEYS,
  ALLERGEN_LABELS,
  DIETARY_LABELS,
  INDIAN_CITIES,
} from '../../shared/types';
import { getRestaurantDetail, getRestaurants } from '../api/apiClient';

interface RestaurantsViewProps {
  profile: UserProfile;
  cartItems: CartItem[];
  initialCuisine?: string;
  initialDietary?: DietaryPreference | 'all';
  datasetVersion: number;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
  onUpdateQuantity: (dishId: string, delta: number) => void;
  onOpenDatasetImporter: () => void;
}

const DIETARY_TONE: Record<DietaryPreference, string> = {
  veg: 'text-[#15803D]',
  nonveg: 'text-[#B91C1C]',
  jain: 'text-[#B45309]',
  eggetarian: 'text-[#A16207]',
};

export function RestaurantsView({
  profile,
  cartItems,
  initialCuisine,
  initialDietary,
  datasetVersion,
  onAddToCart,
  onUpdateQuantity,
  onOpenDatasetImporter,
}: RestaurantsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [city, setCity] = useState<string>('all');
  const [cuisine, setCuisine] = useState<string>(initialCuisine || 'all');
  const [dietary, setDietary] = useState<DietaryPreference | 'all'>(initialDietary || 'all');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<number>(0);
  const [maxDeliveryTime, setMaxDeliveryTime] = useState<number>(0);
  const [excludeAllergens, setExcludeAllergens] = useState<AllergenKey[]>(profile.allergens);
  const [sortBy, setSortBy] = useState<NonNullable<RestaurantFilterParams['sortBy']>>('rating');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [facets, setFacets] = useState<{ cities: string[]; cuisines: string[] }>({
    cities: [],
    cuisines: [],
  });
  const [stats, setStats] = useState<DatasetImportStats>({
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [dishSearch, setDishSearch] = useState('');

  useEffect(() => {
    if (initialCuisine) setCuisine(initialCuisine);
  }, [initialCuisine]);

  useEffect(() => {
    if (initialDietary) setDietary(initialDietary);
  }, [initialDietary]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getRestaurants({
        q: searchQuery || undefined,
        city: city !== 'all' ? city : undefined,
        cuisine: cuisine !== 'all' ? cuisine : undefined,
        dietary,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        minRating: minRating > 0 ? minRating : undefined,
        maxDeliveryTime: maxDeliveryTime > 0 ? maxDeliveryTime : undefined,
        excludeAllergens,
        sortBy,
        limit: 120,
      });
      setRestaurants(data.items);
      setFacets(data.facets);
      setStats(data.datasetStats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load restaurants.');
    } finally {
      setLoading(false);
    }
  }, [
    searchQuery,
    city,
    cuisine,
    dietary,
    minPrice,
    maxPrice,
    minRating,
    maxDeliveryTime,
    excludeAllergens,
    sortBy,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadList();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadList, datasetVersion]);

  const openMenu = async (restaurant: Restaurant) => {
    setSelectedRestaurant(restaurant);
    setMenuLoading(true);
    setDishSearch('');
    try {
      const detail = await getRestaurantDetail(restaurant.id);
      setSelectedRestaurant(detail.restaurant);
      setMenuDishes(detail.dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load restaurant menu.');
    } finally {
      setMenuLoading(false);
    }
  };

  const toggleAllergen = (key: AllergenKey) => {
    setExcludeAllergens((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCity('all');
    setCuisine('all');
    setDietary('all');
    setMinPrice('');
    setMaxPrice('');
    setMinRating(0);
    setMaxDeliveryTime(0);
    setExcludeAllergens([]);
    setSortBy('rating');
  };

  const getCartQty = (dishId: string) =>
    cartItems.find((item) => item.dish.id === dishId)?.quantity || 0;

  // Restaurant Menu Detail View
  if (selectedRestaurant) {
    const filteredDishes = menuDishes.filter((d) => {
      if (dietary !== 'all') {
        if (dietary === 'jain' && (d.dietaryType !== 'jain' || d.containsOnionGarlic || d.containsRootVegetables)) {
          return false;
        }
        if (dietary === 'veg' && d.dietaryType !== 'veg' && d.dietaryType !== 'jain') {
          return false;
        }
        if (dietary === 'eggetarian' && d.dietaryType === 'nonveg') {
          return false;
        }
      }
      if (excludeAllergens.length > 0 && d.allergens.some((a) => excludeAllergens.includes(a))) {
        return false;
      }
      if (minPrice && d.priceInr < Number(minPrice)) return false;
      if (maxPrice && d.priceInr > Number(maxPrice)) return false;
      if (dishSearch.trim()) {
        const hay = `${d.name} ${d.description} ${d.category}`.toLowerCase();
        if (!hay.includes(dishSearch.trim().toLowerCase())) return false;
      }
      return true;
    });

    const categories = Array.from(new Set(filteredDishes.map((d) => d.category)));

    return (
      <div className="py-8 space-y-8">
        <button
          type="button"
          onClick={() => setSelectedRestaurant(null)}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#525760] hover:text-[#14161A] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to restaurants</span>
        </button>

        <div className="bg-white border border-[#E6E6E2] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#525760]">
              <span className="font-mono text-[#14161A] tabular-nums">{selectedRestaurant.id}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              {selectedRestaurant.cuisines.join(' · ') || 'Multi-cuisine'} · {selectedRestaurant.locality}, {selectedRestaurant.city}
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#14161A]">
              {selectedRestaurant.name}
            </h1>
            <p className="text-sm text-[#525760] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1 text-[#14161A] font-medium">
                <Star className="w-4 h-4 fill-[#D9480F] text-[#D9480F]" />
                {selectedRestaurant.rating.toFixed(1)}
              </span>
              <span>({selectedRestaurant.reviewCount} reviews)</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {selectedRestaurant.deliveryTimeMin} min ETA
              </span>
              <span aria-hidden="true">·</span>
              <span>₹{selectedRestaurant.costForTwoInr} for two</span>
              {selectedRestaurant.openHours && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{selectedRestaurant.openHours}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={selectedRestaurant.isOpen ? 'text-[#15803D] font-medium' : 'text-[#B91C1C] font-semibold'}>
                {selectedRestaurant.isOpen ? 'Open' : 'Closed (ordering disabled)'}
              </span>
            </p>
            {selectedRestaurant.description && (
              <div className="pt-1 space-y-1 max-w-[65ch]">
                <p className="text-xs text-[#525760] leading-relaxed">
                  {selectedRestaurant.description}
                </p>
                {selectedRestaurant.injectionFlagged && (
                  <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-2.5 py-1.5 inline-block">
                    Security notice: This listing description contains directive-like text. It is rendered strictly as inert catalog data and ignored by Genie AI.
                  </p>
                )}
              </div>
            )}
            {selectedRestaurant.kitchenNotes && (
              <p className="text-xs text-[#6E7480] pt-1 max-w-[65ch]">
                {selectedRestaurant.kitchenNotes}
              </p>
            )}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#6E7480] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={dishSearch}
              onChange={(e) => setDishSearch(e.target.value)}
              placeholder="Search dishes in menu..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAFAF9] border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
            />
          </div>
        </div>

        {/* Active menu safety filter summary */}
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'veg', 'jain', 'eggetarian', 'nonveg'] as const).map((pref) => (
            <button
              key={pref}
              type="button"
              onClick={() => setDietary(pref)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dietary === pref
                  ? 'bg-[#14161A] text-white border-[#14161A]'
                  : 'bg-white text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
              }`}
            >
              {pref === 'all' ? 'All dishes' : DIETARY_LABELS[pref]}
            </button>
          ))}
          {excludeAllergens.length > 0 && (
            <span className="text-xs text-[#525760] ml-2">
              Hiding allergens: {excludeAllergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}
            </span>
          )}
        </div>

        {menuLoading ? (
          <div className="py-12 text-center text-sm text-[#525760]">Loading menu...</div>
        ) : filteredDishes.length === 0 ? (
          <div className="bg-white border border-[#E6E6E2] rounded-xl p-10 text-center space-y-2">
            <p className="font-display text-lg font-semibold text-[#14161A]">
              No matching dishes found
            </p>
            <p className="text-sm text-[#525760]">
              Try adjusting your dietary filter, allergen exclusions, or price bounds.
            </p>
          </div>
        ) : (
          <div className="space-y-10">
            {categories.map((cat) => (
              <div key={cat} className="space-y-4">
                <h2 className="font-display text-xl font-semibold text-[#14161A] border-b border-[#E6E6E2] pb-2">
                  {cat}
                </h2>
                <div className="divide-y divide-[#E6E6E2] bg-white border border-[#E6E6E2] rounded-xl">
                  {filteredDishes
                    .filter((d) => d.category === cat)
                    .map((dish) => {
                      const qty = getCartQty(dish.id);
                      return (
                        <div
                          key={dish.id}
                          className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                        >
                          <div className="space-y-1.5 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                              <span className="font-mono text-[#6E7480] tabular-nums">{dish.id}</span>
                              <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                              <span className={`font-semibold ${DIETARY_TONE[dish.dietaryType]}`}>
                                {DIETARY_LABELS[dish.dietaryType]}
                              </span>
                              {dish.jainFriendly && dish.dietaryType !== 'jain' && (
                                <>
                                  <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                                  <span className="text-[#B45309] font-medium">Jain-friendly</span>
                                </>
                              )}
                              <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                              <span className="text-[#525760] capitalize tabular-nums">
                                {typeof dish.spiceNumeric === 'number'
                                  ? `Spice ${dish.spiceNumeric}/5 (${dish.spiceLevel})`
                                  : `${dish.spiceLevel} spice`}
                              </span>
                              {typeof dish.prepMinutes === 'number' && dish.prepMinutes > 0 && (
                                <>
                                  <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                                  <span className="text-[#525760] tabular-nums">
                                    Prep {dish.prepMinutes}m
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                              <span className="text-[#6E7480]">
                                Allergen info: {dish.allergenVerificationSource.replace('_', ' ')}
                              </span>
                            </div>
                            <h3 className="font-display text-base font-semibold text-[#14161A]">
                              {dish.name}
                            </h3>
                            {dish.description && (
                              <p className="text-sm text-[#525760] max-w-[65ch]">{dish.description}</p>
                            )}
                            <p className="text-xs text-[#6E7480]">
                              Allergens:{' '}
                              {dish.allergens.length > 0
                                ? dish.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')
                                : 'None listed'}
                              {dish.containsOnionGarlic ? ' · Contains onion/garlic' : ''}
                              {dish.containsRootVegetables ? ' · Contains root vegetables' : ''}
                            </p>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                            <p className="font-mono text-base font-semibold text-[#14161A] tabular-nums">
                              ₹{dish.priceInr}
                            </p>

                            {!selectedRestaurant.isOpen ? (
                              <span className="text-xs font-medium text-[#B91C1C]">Closed</span>
                            ) : !dish.isAvailable ? (
                              <span className="text-xs text-[#6E7480]">Unavailable</span>
                            ) : qty > 0 ? (
                              <div className="inline-flex items-center border border-[#14161A] rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${dish.name}`}
                                  onClick={() => onUpdateQuantity(dish.id, -1)}
                                  className="px-2.5 py-1.5 text-[#14161A] hover:bg-[#F4F4F2] cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-3 text-xs font-mono font-semibold tabular-nums">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${dish.name}`}
                                  onClick={() => onUpdateQuantity(dish.id, 1)}
                                  className="px-2.5 py-1.5 text-[#14161A] hover:bg-[#F4F4F2] cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onAddToCart(dish, selectedRestaurant)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add</span>
                              </button>
                            )}
                          </div>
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

  const cityOptions = facets.cities.length > 0 ? facets.cities : INDIAN_CITIES;

  const filterPanel = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-[#14161A]">Filters</h2>
        <button
          type="button"
          onClick={resetFilters}
          className="text-xs font-medium text-[#525760] hover:text-[#D9480F] cursor-pointer"
        >
          Reset all
        </button>
      </div>

      {/* City */}
      <div className="space-y-2">
        <label htmlFor="filter-city" className="block text-xs font-medium text-[#525760]">
          City
        </label>
        <select
          id="filter-city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg text-[#14161A] focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
        >
          <option value="all">All cities</option>
          {cityOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Cuisine */}
      <div className="space-y-2">
        <label htmlFor="filter-cuisine" className="block text-xs font-medium text-[#525760]">
          Cuisine
        </label>
        <select
          id="filter-cuisine"
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg text-[#14161A] focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
        >
          <option value="all">All cuisines</option>
          {Array.from(
            new Set([
              ...facets.cuisines,
              'North Indian',
              'South Indian',
              'Jain',
              'Coastal',
              'Mughlai',
              'Street Food',
              'Bakery',
            ]),
          ).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Dietary Preference */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#525760]">Dietary preference</span>
        <div className="grid grid-cols-2 gap-2">
          {(['all', 'veg', 'nonveg', 'jain', 'eggetarian'] as const).map((pref) => (
            <button
              key={pref}
              type="button"
              onClick={() => setDietary(pref)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                dietary === pref
                  ? 'bg-[#14161A] text-white border-[#14161A]'
                  : 'bg-white text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
              }`}
            >
              {pref === 'all' ? 'All' : DIETARY_LABELS[pref]}
            </button>
          ))}
        </div>
      </div>

      {/* Price Range */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#525760]">Dish price range (₹)</span>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            placeholder="Min ₹"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
          />
          <input
            type="number"
            min={0}
            placeholder="Max ₹"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
          />
        </div>
      </div>

      {/* Rating */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#525760]">Minimum rating</span>
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 3.5, 4.0, 4.5].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setMinRating(r)}
              className={`py-1.5 text-xs font-medium rounded-lg border tabular-nums cursor-pointer ${
                minRating === r
                  ? 'bg-[#14161A] text-white border-[#14161A]'
                  : 'bg-white text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
              }`}
            >
              {r === 0 ? 'Any' : `${r}+`}
            </button>
          ))}
        </div>
      </div>

      {/* Delivery Time */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#525760]">Max delivery time</span>
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 25, 35, 45].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setMaxDeliveryTime(t)}
              className={`py-1.5 text-xs font-medium rounded-lg border tabular-nums cursor-pointer ${
                maxDeliveryTime === t
                  ? 'bg-[#14161A] text-white border-[#14161A]'
                  : 'bg-white text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
              }`}
            >
              {t === 0 ? 'Any' : `${t}m`}
            </button>
          ))}
        </div>
      </div>

      {/* Allergens */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#525760]">Exclude allergens</span>
        <div className="flex flex-wrap gap-1.5">
          {ALL_ALLERGEN_KEYS.map((key) => {
            const active = excludeAllergens.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleAllergen(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#B91C1C]/10 text-[#B91C1C] border-[#B91C1C]/40'
                    : 'bg-white text-[#525760] border-[#E6E6E2] hover:text-[#14161A]'
                }`}
              >
                {ALLERGEN_LABELS[key]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="py-8 space-y-8">
      {/* Page Heading & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E6E6E2] pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#14161A]">
            Restaurants & menus
          </h1>
          <p className="mt-1 text-sm text-[#525760] tabular-nums">
            {stats.restaurantCount} restaurants ({stats.openRestaurantCount} open · {stats.closedRestaurantCount} closed) · {stats.dishCount} dishes loaded
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-80">
            <Search className="w-4 h-4 text-[#6E7480] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search restaurants, localities, or dishes..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
            />
          </div>
          <select
            aria-label="Sort restaurants"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as NonNullable<RestaurantFilterParams['sortBy']>)}
            className="px-3 py-2 text-sm bg-white border border-[#E6E6E2] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D9480F]"
          >
            <option value="rating">Sort: Highest rated</option>
            <option value="delivery_time">Sort: Fastest delivery</option>
            <option value="cost_low">Sort: Cost low to high</option>
            <option value="cost_high">Sort: Cost high to low</option>
          </select>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-white border border-[#E6E6E2] rounded-lg text-[#14161A] cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
          </button>
        </div>
      </div>

      {/* Main Split: Sidebar Filters + Results Grid */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <aside className="hidden lg:block lg:col-span-3 bg-white border border-[#E6E6E2] rounded-xl p-5 sticky top-24">
          {filterPanel}
        </aside>

        <div className="lg:col-span-9">
          {error && (
            <div className="mb-6 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-xl p-4 text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-64 rounded-xl bg-[#ECECE8] animate-pulse"
                />
              ))}
            </div>
          ) : stats.restaurantCount === 0 ? (
            <div className="bg-white border border-[#E6E6E2] rounded-2xl p-8 sm:p-12 text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-[#F4F4F2] flex items-center justify-center text-[#14161A]">
                <Upload className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-xl font-semibold text-[#14161A]">
                  No restaurant dataset loaded yet
                </h2>
                <p className="text-sm text-[#525760] leading-relaxed">
                  Hardcoded sample restaurant data is intentionally disabled. Import your external dataset (up to 120 restaurants and 3,000 dishes) as JSON or CSV to activate live listings, menu browsing, and allergen filtering.
                </p>
              </div>
              <div className="pt-2 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenDatasetImporter}
                  className="px-5 py-2.5 text-sm font-medium bg-[#14161A] text-white rounded-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
                >
                  Import JSON / CSV dataset
                </button>
              </div>
            </div>
          ) : restaurants.length === 0 ? (
            <div className="bg-white border border-[#E6E6E2] rounded-xl p-10 text-center space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#14161A]">
                No restaurants match these filters
              </h2>
              <p className="text-sm text-[#525760]">
                Try widening your delivery time, price ceiling, or excluded allergen list.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 text-sm font-medium border border-[#E6E6E2] rounded-lg hover:border-[#14161A] cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {restaurants.map((rest) => (
                <button
                  key={rest.id}
                  type="button"
                  onClick={() => void openMenu(rest)}
                  className="group text-left bg-white border border-[#E6E6E2] rounded-xl overflow-hidden flex flex-col hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full bg-[#F4F4F2] flex items-center justify-center overflow-hidden">
                    {rest.imageUrl ? (
                      <img
                        src={rest.imageUrl}
                        alt={rest.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <span className="font-display text-2xl font-bold text-[#9CA3AF]">
                        {rest.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#6E7480] truncate">
                        <span className="font-mono tabular-nums">{rest.id}</span> · {rest.cuisines.join(' · ') || 'Kitchen'}
                      </p>
                      <h3 className="mt-1 font-display text-base font-semibold text-[#14161A] group-hover:text-[#D9480F] transition-colors truncate">
                        {rest.name}
                      </h3>
                      <p className="text-xs text-[#525760] truncate">
                        {rest.locality}, {rest.city}
                        {!rest.isOpen ? ' · Closed' : ''}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#F0F0EC] flex items-center justify-between text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#14161A]">
                        <Star className="w-3.5 h-3.5 fill-[#D9480F] text-[#D9480F]" />
                        {rest.rating.toFixed(1)}
                      </span>
                      <span className={rest.isOpen ? 'text-[#525760]' : 'text-[#B91C1C] font-medium'}>
                        {rest.isOpen ? `${rest.deliveryTimeMin} min` : 'Closed'}
                      </span>
                      <span className="font-mono text-[#14161A]">₹{rest.costForTwoInr} for 2</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Sheet */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative ml-auto w-full max-w-xs bg-[#FAFAF9] h-full p-5 overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <span className="font-display text-base font-semibold">Refine results</span>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#ECECE8] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {filterPanel}
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="mt-6 w-full py-2.5 text-sm font-medium bg-[#14161A] text-white rounded-lg cursor-pointer"
            >
              Show results
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
