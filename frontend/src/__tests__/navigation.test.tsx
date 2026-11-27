import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { currentPath, renderKiosk } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

describe('kiosk navigation and menu', () => {
  beforeEach(() => {
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
    vi.mocked(kioskService.plan).mockResolvedValue(fixtures.plan);
    vi.mocked(kioskService.choose).mockResolvedValue();
  });

  it('back buttons name the screen they return to, following the trail', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo');
    await user.click(screen.getByRole('button', { name: /Browse the menu/ }));
    expect(currentPath()).toBe('/k/demo/menu');
    expect(screen.getByRole('button', { name: 'Back to start' })).toHaveTextContent('← Back to start');

    await user.click(screen.getByRole('button', { name: 'Add Duo Meal' }));
    await user.click(screen.getByRole('button', { name: 'Review order →' }));
    expect(currentPath()).toBe('/k/demo/review');
    expect(screen.getByRole('button', { name: 'Back to menu' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to menu' }));
    expect(currentPath()).toBe('/k/demo/menu');
    expect(screen.getByRole('button', { name: 'Back to start' })).toBeInTheDocument();
  });

  it('review reached from trays goes back to trays; falls back to parents without a trail', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays', { plan: fixtures.plan, budgetSet: true });
    expect(screen.getByRole('button', { name: 'Back to questions' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('article', { name: 'Best value' })).getByRole('button', { name: 'Choose this tray' }));
    expect(screen.getByRole('button', { name: 'Back to trays' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to trays' }));
    expect(currentPath()).toBe('/k/demo/trays');
    await user.click(screen.getByRole('button', { name: 'Back to questions' }));
    expect(currentPath()).toBe('/k/demo/plan');
    expect(screen.getByTestId('step-label')).toHaveTextContent('Step 3 of 3');
  });

  it('menu: tabs, search, filters, item sheet and over-budget note', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu', { budgetSet: true, budget: 300 });
    expect(screen.getByRole('tab', { name: 'Combos' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Duo Meal')).toBeInTheDocument();
    expect(screen.getAllByText(/over your budget/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Veg only' }));
    expect(screen.queryByText('Duo Meal')).not.toBeInTheDocument();
    expect(screen.getByText('Veg Duo Meal')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Veg only' }));

    await user.type(screen.getByLabelText('Ask for anything'), 'lassi');
    expect(screen.getByText('Protein Lassi')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Combos' })).toHaveAttribute('aria-selected', 'false');
    await user.clear(screen.getByLabelText('Ask for anything'));
    await user.type(screen.getByLabelText('Ask for anything'), 'zzz');
    expect(screen.getByText('Nothing matches "zzz"')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }));

    await user.click(screen.getByRole('tab', { name: 'Desserts' }));
    await user.click(screen.getByRole('button', { name: 'Soft Serve, ₹49. Details' }));
    const sheet = screen.getByRole('dialog', { name: 'Soft Serve' });
    expect(within(sheet).getByText('Vegetarian')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'More' }));
    await user.click(within(sheet).getByRole('button', { name: 'Add to order · ₹98' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove one Soft Serve' })).toBeInTheDocument();
    expect(screen.getByTestId('cartbar')).toHaveTextContent('2 items');
  });

  it('home lists live offers and toggles order type', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo');
    expect(screen.getByText('₹799+')).toBeInTheDocument();
    expect(screen.getByText('Free Large Cola')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Takeaway' }));
    expect(screen.getByRole('radio', { name: 'Takeaway' })).toHaveAttribute('aria-checked', 'true');
  });
});
