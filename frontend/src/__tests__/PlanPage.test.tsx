import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { currentPath, renderKiosk, toastEl } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

describe('PlanPage', () => {
  beforeEach(() => {
    vi.mocked(kioskService.plan).mockResolvedValue(fixtures.plan);
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
  });

  it('walks the 3 steps forwards and back', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan');
    expect(screen.getByTestId('step-label')).toHaveTextContent('Step 1 of 3 · Spend');
    expect(screen.getByRole('heading', { name: 'How much would you like to spend?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '← Start' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next →' }));
    expect(screen.getByTestId('step-label')).toHaveTextContent('Step 2 of 3 · People');
    expect(screen.getByRole('heading', { name: "Who's eating?" })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'One more person' }));
    expect(screen.getByText('₹240 per person. A comfortable meal each.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next →' }));
    expect(screen.getByRole('heading', { name: 'Any food goal?' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Lighter meal/ }));
    expect(screen.getByText('Max calories per person')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show my trays' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTestId('step-label')).toHaveTextContent('Step 2 of 3');
  });

  it('blocks Next below ₹200 and shows the hint', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan');
    const input = screen.getByLabelText('Budget in rupees');
    await user.clear(input);
    await user.type(input, '150');
    expect(screen.getByText('Please enter at least ₹200.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next →' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '₹2,500' }));
    expect(screen.getByRole('button', { name: '₹2,500' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText("Includes 5% GST. That's about ₹2,381 worth of food.")).toBeInTheDocument();
  });

  it('shows the six example cards and tapping one fills the text box', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan');
    for (const who of ['Family dinner', 'Office team lunch', 'Gym buddies', 'Light lunch', 'Just me', 'Veg friends']) {
      expect(screen.getByText(who)).toBeInTheDocument();
    }
    const card = screen.getByRole('button', { name: /Office team lunch/ });
    await user.click(card);
    const box = screen.getByLabelText("Type it the way you'd say it at the counter");
    expect(box).toHaveValue('Team of 15, budget ₹25000, 4 people are veg');
    expect(box).toHaveFocus();
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(card).toHaveTextContent('✓ Added above. Edit it or tap Plan it for me');
  });

  it('sends the typed sentence to the planner and opens the trays', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan');
    await user.click(screen.getByRole('button', { name: /Gym buddies/ }));
    await user.click(screen.getByRole('button', { name: 'Plan it for me' }));
    expect(kioskService.plan).toHaveBeenCalledWith({ text: '₹1000 for 2 of us, high protein please', order_type: 'dine_in' }, expect.any(AbortSignal));
    await waitFor(() => expect(currentPath()).toBe('/k/demo/trays'));
    expect(await screen.findByRole('article', { name: 'Best value' })).toBeInTheDocument();
  });

  it('asks for text when Plan it for me is pressed with an empty box', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan');
    await user.click(screen.getByRole('button', { name: 'Plan it for me' }));
    expect(kioskService.plan).not.toHaveBeenCalled();
    expect(toastEl()).toHaveTextContent('Type your budget and group, or tap an example.');
  });

  it('sends the step answers from step 3', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/plan', { step: 3, goal: 'calorie', kcalCap: 650, spice: 'avoid' });
    await user.click(screen.getByRole('button', { name: 'Show my trays' }));
    expect(kioskService.plan).toHaveBeenCalledWith(
      { budget: 1200, people: 4, vegetarians: 1, goal: 'calorie', kcal_cap: 650, spice: 'avoid', order_type: 'dine_in' },
      expect.any(AbortSignal),
    );
  });
});
