import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { kioskService } from '../services/kiosk';
import { currentPath, renderKiosk } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

describe('Start screen search bar', () => {
  it('shows the new description', () => {
    renderKiosk('/k/demo');
    expect(screen.getByText(/We'll build trays everyone will love, veg or non-veg, light or filling\./)).toBeInTheDocument();
  });

  it('looks like a search box but is a button: one tap opens the planner with the text box ready', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo');
    const bar = screen.getByRole('button', { name: 'Describe your meal. Opens the planner to type it.' });
    expect(bar).toHaveTextContent('e.g. ₹1200, 4 of us, one is veg');
    await user.click(bar);
    await waitFor(() => expect(currentPath()).toBe('/k/demo/plan'));
    await waitFor(() => expect(screen.getByLabelText("Type it the way you'd say it at the counter")).toHaveFocus());
    expect(kioskService.plan).not.toHaveBeenCalled();
  });

  it('"Or answer 3 quick questions" opens step 1 without focusing the text box', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo');
    await user.click(screen.getByRole('button', { name: 'Or answer 3 quick questions' }));
    await waitFor(() => expect(currentPath()).toBe('/k/demo/plan'));
    expect(screen.getByLabelText("Type it the way you'd say it at the counter")).not.toHaveFocus();
  });
});
