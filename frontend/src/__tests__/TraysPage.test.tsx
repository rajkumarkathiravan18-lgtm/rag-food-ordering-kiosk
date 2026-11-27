import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { currentPath, renderKiosk, toastEl } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

const planned = { plan: fixtures.plan, budgetSet: true, planId: null };

describe('TraysPage', () => {
  beforeEach(() => {
    vi.mocked(kioskService.choose).mockResolvedValue();
    vi.mocked(kioskService.quote).mockImplementation(async ({ lines }) => ({ ...fixtures.reviewQuote, lines: fixtures.reviewQuote.lines.filter((l) => lines.some((x) => x.item_id === l.item_id)) }));
  });

  it('renders the summary chips, AI note and tray facts with coverage checks', () => {
    renderKiosk('/k/demo/trays', planned);
    expect(screen.getByRole('button', { name: '₹1,200. Change' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4 people · 1 veg. Change' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No food goal. Change' })).toBeInTheDocument();
    expect(screen.getByText('AI')).toBeInTheDocument();

    const best = screen.getByRole('article', { name: 'Best value' });
    expect(within(best).getByText('Recommended for you')).toBeInTheDocument();
    expect(within(best).getByText('Total').nextSibling).toHaveTextContent('₹1,014');
    expect(within(best).getByText('Per person').nextSibling).toHaveTextContent('₹254');
    expect(within(best).getByText('Stays in budget').nextSibling).toHaveTextContent('₹186');
    expect(within(best).getByText('You save').nextSibling).toHaveTextContent('₹134');
    expect(within(best).getByText('Veg mains for 1')).toHaveClass('check', 'ok');
    expect(within(best).getByText('Non-veg for 3')).toHaveClass('ok');
    expect(within(best).getByText('4 drinks')).toHaveClass('ok');
    expect(within(best).getByText('Free: 2 free Soft Serves')).toBeInTheDocument();

    const chef = screen.getByRole('article', { name: 'Try something new' });
    expect(within(chef).getByText('Non-veg for 3')).toHaveClass('bad');
    expect(within(chef).getByText('2 drinks')).toHaveClass('bad');
    expect(within(chef).getByText('1 more item')).toBeInTheDocument();
  });

  it('opens the plan step when a summary chip is tapped', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays', planned);
    await user.click(screen.getByRole('button', { name: '4 people · 1 veg. Change' }));
    expect(currentPath()).toBe('/k/demo/plan');
    expect(screen.getByTestId('step-label')).toHaveTextContent('Step 2 of 3');
  });

  it('choosing a tray with an empty cart goes straight to review and records the choice', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays', planned);
    await user.click(within(screen.getByRole('article', { name: 'Biggest feast' })).getByRole('button', { name: 'Choose this tray' }));
    expect(kioskService.choose).toHaveBeenCalledWith(42, 1);
    await waitFor(() => expect(currentPath()).toBe('/k/demo/review'));
    expect(toastEl()).toHaveTextContent('Biggest feast added. Change anything you like.');
    expect(screen.getByText('Feast for 4')).toBeInTheDocument();
  });

  it('asks Replace or Add when the cart already has items', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays', { ...planned, cart: [{ item_id: 13, qty: 2 }] });
    await user.click(within(screen.getByRole('article', { name: 'Biggest feast' })).getByRole('button', { name: 'Choose this tray' }));
    const dialog = screen.getByRole('dialog', { name: 'You already have items in your order' });
    expect(within(dialog).getByRole('button', { name: 'Replace' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Add to order' }));
    await waitFor(() => expect(currentPath()).toBe('/k/demo/review'));
    expect(screen.getByText('Choco Lava Cake')).toBeInTheDocument();
    expect(screen.getByText('Feast for 4')).toBeInTheDocument();
  });

  it('Replace swaps the cart for the tray; Cancel and Escape close the dialog', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays', { ...planned, cart: [{ item_id: 13, qty: 2 }] });
    const choose = () => user.click(within(screen.getByRole('article', { name: 'Biggest feast' })).getByRole('button', { name: 'Choose this tray' }));
    await choose();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await choose();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await choose();
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(currentPath()).toBe('/k/demo/review'));
    expect(screen.queryByText('Choco Lava Cake')).not.toBeInTheDocument();
    expect(screen.getByText('Feast for 4')).toBeInTheDocument();
  });

  it('shows skeletons while planning and the tight-budget note', async () => {
    let resolve: (v: typeof fixtures.plan) => void = () => undefined;
    vi.mocked(kioskService.plan).mockReturnValue(new Promise((r) => { resolve = r; }));
    renderKiosk('/k/demo/trays');
    expect(await screen.findAllByTestId('tray-skeleton')).toHaveLength(3);
    expect(screen.getByText('Building 3 trays that fit your budget…')).toBeInTheDocument();
    resolve({ ...fixtures.plan, tight_budget: true, source: 'rules', note: 'Instant picks from our budget planner.' });
    expect(await screen.findByText(/is tight for 4 people/)).toBeInTheDocument();
    expect(screen.getByText('TIP')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change budget' })).toBeInTheDocument();
  });

  it('offers a retry when planning fails', async () => {
    vi.mocked(kioskService.plan).mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(fixtures.plan);
    const user = userEvent.setup();
    renderKiosk('/k/demo/trays');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article', { name: 'Best value' })).toBeInTheDocument();
  });
});
