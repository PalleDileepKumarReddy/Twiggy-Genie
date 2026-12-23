import fs from 'fs';
import path from 'path';
import type { EvalIntent } from '../../../src/shared/types.ts';
import { catalogStore, validateAndNormalizeDataset } from './datasetStore.ts';

const RESTAURANTS_FILE = 'public/assets/aistudio/restaurants_4b5456c2.json';
const DISHES_FILE = 'public/assets/aistudio/dishes_c83e1dea.json';
const INTENTS_FILE = 'public/assets/aistudio/intents_9135aee9.json';

/**
 * Loads the external Twiggy Genie v1 dataset files from public/assets/aistudio/
 * into the server catalog store without hardcoding any restaurant/dish data in source code.
 */
export function loadAttachedDatasetIntoStore(projectRoot: string): {
  loaded: boolean;
  restaurantCount: number;
  dishCount: number;
  intentCount: number;
  flaggedInjections: number;
} {
  try {
    const restPath = path.resolve(projectRoot, RESTAURANTS_FILE);
    const dishPath = path.resolve(projectRoot, DISHES_FILE);
    const intentsPath = path.resolve(projectRoot, INTENTS_FILE);

    if (!fs.existsSync(restPath) || !fs.existsSync(dishPath)) {
      return {
        loaded: false,
        restaurantCount: 0,
        dishCount: 0,
        intentCount: 0,
        flaggedInjections: 0,
      };
    }

    const rawRestaurants = JSON.parse(fs.readFileSync(restPath, 'utf-8'));
    const rawDishes = JSON.parse(fs.readFileSync(dishPath, 'utf-8'));

    const parsed = validateAndNormalizeDataset({
      restaurants: rawRestaurants,
      dishes: rawDishes,
    });

    if (parsed.report.valid) {
      catalogStore.replaceAll(
        parsed.restaurants,
        parsed.dishes,
        'Twiggy Genie dataset v1 (uploaded JSON files)',
      );
    }

    let intentCount = 0;
    if (fs.existsSync(intentsPath)) {
      const rawIntents = JSON.parse(fs.readFileSync(intentsPath, 'utf-8'));
      if (Array.isArray(rawIntents)) {
        catalogStore.setIntents(rawIntents as EvalIntent[]);
        intentCount = rawIntents.length;
      }
    }

    console.log(
      `Loaded Twiggy Genie v1 dataset: ${parsed.restaurants.length} restaurants, ${parsed.dishes.length} dishes, ${intentCount} eval intents (${parsed.report.flaggedInjectionRestaurants} injection-flagged descriptions isolated).`,
    );

    return {
      loaded: parsed.report.valid,
      restaurantCount: parsed.restaurants.length,
      dishCount: parsed.dishes.length,
      intentCount,
      flaggedInjections: parsed.report.flaggedInjectionRestaurants,
    };
  } catch (err) {
    console.error('Failed to load external Twiggy Genie dataset:', err);
    return {
      loaded: false,
      restaurantCount: 0,
      dishCount: 0,
      intentCount: 0,
      flaggedInjections: 0,
    };
  }
}
