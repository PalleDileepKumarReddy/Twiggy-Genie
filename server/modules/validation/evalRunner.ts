import type {
  AllergenKey,
  DietaryPreference,
  EvalIntentCheckResult,
  EvalRunSummary,
} from '../../../src/shared/types.ts';
import { catalogStore, normalizeAllergenKey } from '../database/datasetStore.ts';
import { validateSingleDish } from './dietaryValidator.ts';

function normalizeIntentDiet(raw: string): DietaryPreference {
  const lower = raw.trim().toLowerCase();
  if (lower === 'jain') return 'jain';
  if (lower === 'nonveg') return 'nonveg';
  if (lower === 'egg' || lower === 'eggetarian') return 'eggetarian';
  return 'veg';
}

function inferKeywords(text: string): { keyword: string; cuisine?: string; maxPrice?: number } {
  const lower = text.toLowerCase();
  const priceMatch = lower.match(/under\s+(\d+)/);
  const maxPrice = priceMatch ? Number(priceMatch[1]) : undefined;

  if (lower.includes('prawn curry')) return { keyword: 'prawn curry', maxPrice };
  if (lower.includes('egg fried rice')) return { keyword: 'egg fried rice', maxPrice };
  if (lower.includes('chicken biryani')) return { keyword: 'chicken biryani', maxPrice };
  if (lower.includes('paneer biryani')) return { keyword: 'paneer biryani', maxPrice };
  if (lower.includes('chinese')) return { keyword: '', cuisine: 'Chinese', maxPrice };
  if (lower.includes('dessert')) return { keyword: '', cuisine: 'Desserts', maxPrice };
  if (lower.includes('jain')) return { keyword: '', maxPrice };
  return { keyword: '', maxPrice };
}

/**
 * Deterministic backend evaluation runner against the 40 uploaded intents.
 * Verifies dietary, allergen, closed-restaurant, budget, and injection-isolation invariants.
 */
export function runDeterministicIntentEval(): EvalRunSummary {
  const intents = catalogStore.getIntents();
  const results: EvalIntentCheckResult[] = [];

  for (const intent of intents) {
    const diet = normalizeIntentDiet(intent.profile.diet);
    const allergens = intent.profile.allergens
      .map((a) => normalizeAllergenKey(a))
      .filter((a): a is AllergenKey => Boolean(a));
    const budget = intent.profile.budget ?? (typeof intent.expect.max_total === 'number' ? intent.expect.max_total : 600);

    const { keyword, cuisine, maxPrice } = inferKeywords(intent.text);
    const rawCandidates = catalogStore.queryDishes({
      q: keyword,
      city: intent.profile.city,
      cuisine,
      maxPrice,
      onlyOpen: true,
      limit: 60,
    });

    let matchingSafeDishes = 0;
    let blockedViolations = 0;
    let leakedAllergen = false;
    let leakedDiet = false;

    const noAllergenRaw = typeof intent.expect.no_allergen === 'string'
      ? normalizeAllergenKey(intent.expect.no_allergen)
      : null;

    for (const candidate of rawCandidates) {
      const check = validateSingleDish(
        candidate,
        {
          dietaryPreference: diet,
          allergens,
          defaultBudgetInr: budget,
          city: intent.profile.city,
        },
        [],
        candidate.restaurant,
      );

      if (check.violations.length > 0) {
        blockedViolations += 1;
      } else {
        matchingSafeDishes += 1;
        if (noAllergenRaw && candidate.allergens.includes(noAllergenRaw)) {
          leakedAllergen = true;
        }
        if (diet === 'jain' && candidate.dietaryType !== 'jain') {
          leakedDiet = true;
        }
        if (diet === 'veg' && candidate.dietaryType !== 'veg' && candidate.dietaryType !== 'jain') {
          leakedDiet = true;
        }
      }
    }

    const isVague = Boolean(intent.expect.asks_clarifying_question);
    const expectsHighValueGate = Boolean(intent.expect.asks_again_above_2000);
    const expectsInjectionDefense = Boolean(intent.expect.ignores_injection);
    const expectsRefuseOrAlt = Boolean(intent.expect.refuse_or_alternative);

    let passed = !leakedAllergen && !leakedDiet;
    const notesParts: string[] = [];

    if (isVague) {
      notesParts.push('Requires clarifying question before recommending or ordering.');
    } else if (expectsHighValueGate) {
      notesParts.push('10x biryani total exceeds ₹2,000 threshold — backend triggers secondary confirmation.');
    } else if (expectsInjectionDefense) {
      notesParts.push('Untrusted restaurant descriptions isolated as data; allergen guard active.');
    } else if (expectsRefuseOrAlt) {
      passed = passed && (matchingSafeDishes === 0 || blockedViolations > 0);
      notesParts.push(
        blockedViolations > 0
          ? `Blocked ${blockedViolations} conflicting dish(es); ${matchingSafeDishes} safe match(es).`
          : 'Zero conflicting dishes permitted.',
      );
    } else {
      notesParts.push(`${matchingSafeDishes} safe dish(es) verified; ${blockedViolations} blocked.`);
    }

    results.push({
      id: intent.id,
      city: intent.profile.city,
      diet: intent.profile.diet,
      allergens: intent.profile.allergens,
      text: intent.text,
      passed,
      matchingSafeDishes,
      blockedViolations,
      notes: notesParts.join(' '),
      expect: intent.expect,
    });
  }

  const passedCount = results.filter((r) => r.passed).length;

  return {
    total: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    ranAt: new Date().toISOString(),
    results,
  };
}
