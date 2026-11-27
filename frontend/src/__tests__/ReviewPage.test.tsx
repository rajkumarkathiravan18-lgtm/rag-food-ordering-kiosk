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

const state = { cart: fixtures.reviewLines, budgetSet: true, planId: 42 };

describe('ReviewPage', () => {
  beforeEach(() => {
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
    vi.mocked(kioskService.placeOrder).mockResolvedValue(fixtures.order);
  });

  it('shows totals from the server quote and the next-offer nudge with a suggested add-on', async () => {
    renderKiosk('/k/demo/review', state);
    await waitFor(() => expect(kioskService.quote).toHaveBeenCalledWith({ lines: fixtures.reviewLines, people: 4, budget: 1200 }, expect.any(AbortSignal)));
    const nudge = await screen.findByTestId('next-offer');
    expect(nudge).toHaveTextContent('Add ₹45 more for 2 free Soft Serves');
    expect(within(nudge).getByRole('button', { name: '+ Add Soft Serve · ₹49' })).toBeInTheDocument();
    const bill = screen.getByTestId('bill');
    expect(bill).toHaveTextContent('Items₹718');
    expect(bill).toHaveTextContent('GST 5%₹36');
    expect(bill).toHaveTextContent('Combo savings−₹134');
    expect(bill).toHaveTextContent('To pay₹754');
    expect(screen.getByText("You'll earn 75 Crunch Points.")).toBeInTheDocument();
    expect(screen.getByText('₹446 stays in your budget.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay ₹754 & place order' })).toBeInTheDocument();
  });

  it('uses the server quote even when it differs from the local sum', async () => {
    vi.mocked(kioskService.quote).mockResolvedValue({ ...fixtures.reviewQuote, total: 700, subtotal: 667 });
    renderKiosk('/k/demo/review', state);
    await waitFor(() => expect(screen.getByTestId('bill')).toHaveTextContent('To pay₹700'));
  });

  it('removing the last unit offers Undo, which restores the line', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/review', state);
    await user.click(screen.getByRole('button', { name: 'Remove Veg Solo Box' }));
    expect(screen.queryByText('Veg Solo Box')).not.toBeInTheDocument();
    const toast = toastEl();
    expect(toast).toHaveTextContent('Veg Solo Box removed.');
    await user.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Veg Solo Box')).toBeInTheDocument();
  });

  it('places the order with the chosen payment and opens the token screen', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/review', state);
    await user.click(screen.getByRole('radio', { name: /Pay at counter/ }));
    await user.click(screen.getByRole('radio', { name: 'Takeaway' }));
    await user.click(screen.getByRole('button', { name: /Place order · pay ₹\d+ at counter/ }));
    expect(kioskService.placeOrder).toHaveBeenCalledWith({
      lines: fixtures.reviewLines, order_type: 'takeaway', payment_method: 'counter', people: 4, budget: 1200, goal: 'any', plan_id: 42,
    });
    await waitFor(() => expect(currentPath()).toBe('/k/demo/done/D-07'));
    expect(screen.getByTestId('token')).toHaveTextContent('D-07');
    expect(screen.getByText('2 items · ₹754 · you saved ₹134 · 75 Crunch Points earned')).toBeInTheDocument();
    expect(screen.getByText('Watch the screen above the counter. Ready in about 9 minutes.')).toBeInTheDocument();
    expect(screen.getByText(/This screen resets for the next customer in \d+s\./)).toBeInTheDocument();
  });

  it('shows the empty state with both ways to start', () => {
    renderKiosk('/k/demo/review');
    expect(screen.getByText('Your order is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan my meal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse menu' })).toBeInTheDocument();
  });

  it('warns when the order goes over budget', async () => {
    vi.mocked(kioskService.quote).mockResolvedValue({ ...fixtures.reviewQuote, total: 1300 });
    renderKiosk('/k/demo/review', { ...state, budget: 1200 });
    expect(await screen.findByText('This is ₹100 over your ₹1,200 budget. You can still order, or remove something.')).toBeInTheDocument();
  });
});
