import { describe, expect, it } from 'vitest';
import { resultsHeading } from '../components/kiosk/AnswerPanel';
import type { SearchFilters } from '../types';

const base: SearchFilters = {
  is_veg: null, max_price: null, max_kcal: null, min_protein: null, spice: null,
  kinds: [], categories: [], relaxed: [], exclude_allergens: [], jain: false,
};

describe('resultsHeading', () => {
  it('names the query when there is no allergen filter', () => {
    expect(resultsHeading(base, 'spicy veg')).toBe('Best matches for “spicy veg”');
  });
  it('says the cards are free of the allergen, never that they contain it', () => {
    expect(resultsHeading({ ...base, exclude_allergens: ['nuts', 'peanuts'] }, 'which items have nuts?')).toBe('Picks without nuts or peanuts');
    expect(resultsHeading({ ...base, exclude_allergens: ['milk'] }, 'dairy free')).toBe('Picks without dairy');
    expect(resultsHeading({ ...base, exclude_allergens: ['egg', 'milk', 'gluten'] }, 'x')).toBe('Picks without egg, dairy or gluten');
  });
  it('labels Jain results', () => {
    expect(resultsHeading({ ...base, jain: true, exclude_allergens: ['egg', 'onion_garlic'] }, 'jain options')).toBe('Jain-friendly picks');
  });
});
