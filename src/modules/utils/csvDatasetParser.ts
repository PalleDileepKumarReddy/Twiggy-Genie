/**
 * Builds an empty structural JSON schema template for preparing external
 * datasets (up to 120 restaurants and 3,000 dishes). Contains zero fake restaurant rows.
 */
export function buildBlankDatasetTemplate(): string {
  const template = {
    $schema_notes:
      'Replace empty arrays with your external dataset (max 120 restaurants, 3000 dishes). Do not omit allergenVerificationSource or Jain flags (containsOnionGarlic, containsRootVegetables).',
    expectedFields: {
      restaurant: {
        id: 'rest_slug_001',
        name: 'string (required)',
        city: 'string (required)',
        locality: 'string',
        cuisines: ['North Indian', 'South Indian'],
        dietaryTags: ['veg', 'jain'],
        rating: 4.5,
        reviewCount: 0,
        costForTwoInr: 600,
        deliveryTimeMin: 30,
        isOpen: true,
        kitchenNotes: 'optional string',
        imageUrl: 'optional URL string',
      },
      dish: {
        id: 'dish_slug_001',
        restaurantId: 'rest_slug_001 (must match a restaurant id)',
        name: 'string (required)',
        category: 'Mains',
        description: 'string',
        priceInr: 250,
        dietaryType: 'veg | nonveg | jain | eggetarian',
        containsOnionGarlic: false,
        containsRootVegetables: false,
        allergens: ['peanuts', 'tree_nuts', 'dairy', 'gluten', 'soy', 'shellfish', 'eggs', 'sesame', 'mustard'],
        allergenVerificationSource: 'restaurant_declared | lab_verified | unverified',
        spiceLevel: 'mild | medium | hot',
        rating: 4.4,
        isAvailable: true,
      },
    },
    restaurants: [],
    dishes: [],
  };

  return JSON.stringify(template, null, 2);
}

/**
 * Simple RFC-4180 style CSV line parser for optional CSV restaurant/dish imports.
 */
export function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? '';
    });
    return row;
  });
}

export function triggerTextDownload(filename: string, content: string, mimeType = 'application/json'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
