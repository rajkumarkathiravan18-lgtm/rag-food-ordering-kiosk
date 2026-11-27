import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchInsights } from '../components/admin/SearchInsights';
import { filterChips } from '../lib/kiosk';
import { kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { renderKiosk } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

const S = fixtures.searches;
const field = () => screen.getByLabelText('Ask for anything');

describe('Menu AI search', () => {
  beforeEach(() => {
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
    vi.mocked(kioskService.search).mockImplementation(async ({ query }) => {
      if (/caviar/i.test(query)) return S.empty;
      if (/sweet/i.test(query)) return S.sweet;
      if (/protein/i.test(query)) return S.proteinDrink;
      return S.spicyVeg;
    });
  });

  it('typing filters instantly; Enter asks and the answer panel shows results with reasons', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    expect(field()).toHaveAttribute('placeholder', 'Try "spicy veg under ₹200" or "something light"');
    await user.type(field(), 'roll');
    expect(screen.getByText('Veg Roll')).toBeInTheDocument();
    expect(kioskService.search).not.toHaveBeenCalled();

    await user.clear(field());
    await user.type(field(), 'spicy veg under ₹200{Enter}');
    expect(kioskService.search).toHaveBeenCalledWith({ query: 'spicy veg under ₹200', people: undefined }, expect.any(AbortSignal));
    const heading = await screen.findByRole('heading', { name: 'Best matches for “spicy veg under ₹200”' });
    await waitFor(() => expect(heading).toHaveFocus());
    const panel = screen.getByTestId('answer-panel');
    expect(panel).toHaveAttribute('aria-live', 'polite');
    expect(within(panel).getByText('AI')).toBeInTheDocument();
    expect(within(panel).getByText('Three spicy veg picks under ₹200. The Veg Roll is the crowd favourite.')).toBeInTheDocument();
    const chips = within(panel).getByRole('list', { name: 'What we looked for' });
    expect(within(chips).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Veg', 'Under ₹200', 'Spicy']);
    const cards = within(panel).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent('Veg Roll');
    expect(cards[0]).toHaveTextContent('Paneer tikka with a chutney kick, ₹146 with GST');
    expect(screen.queryByText('Duo Meal')).not.toBeInTheDocument();
  });

  it('shows the loading message while waiting, and the Ask button also searches', async () => {
    let resolve: (v: typeof S.spicyVeg) => void = () => undefined;
    vi.mocked(kioskService.search).mockReturnValue(new Promise((r) => { resolve = r; }));
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.type(field(), 'paneer');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByText('Finding the best matches…')).toBeInTheDocument();
    expect(screen.getByTestId('answer-panel')).toHaveAttribute('aria-busy', 'true');
    resolve(S.spicyVeg);
    expect(await screen.findByText('Veg Roll')).toBeInTheDocument();
  });

  it('adding a result calls added (fire and forget); normal grid adds do not', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.click(screen.getByRole('button', { name: 'Add Duo Meal' }));
    expect(kioskService.searchAdded).not.toHaveBeenCalled();
    await user.type(field(), 'spicy veg{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add Veg Roll' }));
    expect(kioskService.searchAdded).toHaveBeenCalledWith(77, 14);
    expect(screen.getByRole('button', { name: 'Remove one Veg Roll' })).toBeInTheDocument();
    expect(screen.getByTestId('cartbar')).toHaveTextContent('2 items');
    await user.click(screen.getByRole('button', { name: 'Remove one Veg Roll' }));
    expect(kioskService.searchAdded).toHaveBeenCalledTimes(1);
  });

  it('a "Try:" suggestion chip runs a new search and relaxed filters are worded', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.type(field(), 'spicy veg{Enter}');
    await screen.findByText('Veg Roll');
    await user.click(screen.getByRole('button', { name: 'Sweet treats under ₹100' }));
    expect(kioskService.search).toHaveBeenLastCalledWith({ query: 'Sweet treats under ₹100', people: undefined }, expect.any(AbortSignal));
    expect(await screen.findByRole('heading', { name: 'Best matches for “Sweet treats under ₹100”' })).toBeInTheDocument();
    expect(field()).toHaveValue('Sweet treats under ₹100');
    expect(screen.getByText('TIP')).toBeInTheDocument();
    expect(screen.getByText('Price raised to ₹125')).toHaveClass('fchip', 'relaxed');
    expect(within(screen.getByRole('list', { name: 'What we looked for' })).getByText('Desserts')).toBeInTheDocument();
    expect(screen.getByText('Veg · ₹51 · 150 kcal · 4 g protein')).toBeInTheDocument();
  });

  it('quick-ask chips show when the field is empty, fill it and search', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu', { budgetSet: true, people: 3 });
    const quick = screen.getByRole('group', { name: 'Quick asks' });
    expect(within(quick).getAllByRole('button').map((b) => b.textContent)).toEqual(['Spicy veg under ₹200', 'Something light', 'High-protein drink', 'Jain options', 'What time do you close?']);
    await user.click(within(quick).getByRole('button', { name: 'High-protein drink' }));
    expect(field()).toHaveValue('High-protein drink');
    expect(kioskService.search).toHaveBeenCalledWith({ query: 'High-protein drink', people: 3 }, expect.any(AbortSignal));
    expect(await screen.findByText('Thick curd and whey, 18 g protein, no added sugar')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Quick asks' })).not.toBeInTheDocument();
  });

  it('empty result: message, suggestions and Back to full menu', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.type(field(), 'caviar{Enter}');
    expect(await screen.findByRole('heading', { name: "We couldn't find that on today's menu." })).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Veg combos to share' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to full menu' }));
    expect(screen.queryByTestId('answer-panel')).not.toBeInTheDocument();
    expect(field()).toHaveValue('');
    expect(screen.getByText('Duo Meal')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Quick asks' })).toBeInTheDocument();
  });

  it('typing again returns to instant filtering; errors offer a retry', async () => {
    vi.mocked(kioskService.search).mockRejectedValueOnce(new Error('down'));
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.type(field(), 'lassi{Enter}');
    expect(await screen.findByText("We couldn't search just now. Please try again.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Veg Roll')).toBeInTheDocument();
    await user.type(field(), 'x');
    expect(screen.queryByTestId('answer-panel')).not.toBeInTheDocument();
  });

  it('home "Browse the menu" card uses the new copy', () => {
    renderKiosk('/k/demo');
    expect(screen.getByText("Search by name or just ask, like 'spicy veg under ₹200'.")).toBeInTheDocument();
  });
});

describe('filterChips', () => {
  it('words relaxed filters', () => {
    const base = S.empty.filters;
    expect(filterChips({ ...base, is_veg: false, max_kcal: 450, min_protein: 20, spice: 'avoid', kinds: ['drink'] }).map((c) => c.label))
      .toEqual(['Non-veg', 'Light', 'High protein', 'Not spicy', 'Drinks']);
    expect(filterChips({ ...base, max_kcal: 500, spice: 'love', kinds: ['drink'], relaxed: ['max_kcal', 'spice', 'kinds'] }).map((c) => c.label))
      .toEqual(['Calories raised to 500 kcal', 'Any spice level', 'Other kinds included']);
  });
});

describe('Dashboard "What customers asked for"', () => {
  it('shows count, conversion, top searches and unanswered queries', () => {
    render(<SearchInsights a={fixtures.analytics} />);
    const card = screen.getByTestId('search-insights');
    expect(within(card).getByRole('heading', { name: 'What customers asked for' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Searches184');
    expect(card).toHaveTextContent('Led to an order item42%');
    const rows = within(card).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('spicy veg under 2003117');
    expect(within(card).getByText('Customers asked for these but your menu had nothing. Consider adding them.')).toBeInTheDocument();
    expect(within(card).getByText('momos')).toBeInTheDocument();
  });

  it('works with no searches at all', () => {
    render(<SearchInsights a={{ ...fixtures.analytics, search_count: 0, search_conversion_rate: 0, top_searches: [], unanswered_searches: [] }} />);
    expect(screen.getByText('No searches in this period yet.')).toBeInTheDocument();
    expect(screen.getByText('Every search found something.')).toBeInTheDocument();
    expect(screen.getByTestId('search-insights')).toHaveTextContent('Led to an order item—');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
