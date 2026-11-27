import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchInsights } from '../components/admin/SearchInsights';
import { AuthProvider } from '../context/AuthContext';
import { filterChips } from '../lib/kiosk';
import { KnowledgePage, statusLine } from '../pages/admin/KnowledgePage';
import { MenuItemFormPage } from '../pages/admin/MenuItemFormPage';
import { tokenStore } from '../services/api';
import { authService } from '../services/auth';
import { kioskService } from '../services/kiosk';
import { knowledgeService } from '../services/knowledge';
import { menuService } from '../services/menu';
import { fixtures } from '../test/fixtures';
import { LocationProbe, renderKiosk, withProviders } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));
vi.mock('../services/auth', () => ({ authService: { login: vi.fn(), me: vi.fn(), register: vi.fn(), logout: vi.fn(), googleUrl: '' } }));
vi.mock('../services/knowledge', () => ({
  knowledgeService: { list: vi.fn(), create: vi.fn(), get: vi.fn(), update: vi.fn(), remove: vi.fn(), upload: vi.fn(), status: vi.fn(), reindex: vi.fn(), preview: vi.fn() },
}));
vi.mock('../services/menu', () => ({
  menuService: { categories: vi.fn(), items: vi.fn(), item: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn() },
}));

const S = fixtures.searches;
const K = fixtures.knowledge;
const apiError = (status: number, code: string) =>
  Object.assign(new Error(code), { isAxiosError: true, response: { status, data: { detail: `server says ${code}`, code } } });

describe('kiosk answer panel with knowledge (Module 9)', () => {
  beforeEach(() => {
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
    vi.mocked(kioskService.search).mockImplementation(async ({ query }) => (/close/i.test(query) ? S.closing : S.eggFree));
  });

  it('shows items, allergen chips and "From our info" sources with kind labels', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.type(screen.getByLabelText('Ask for anything'), 'is the paneer burger egg-free?{Enter}');
    await screen.findByRole('heading', { name: 'Picks without egg' });
    expect(screen.getByText(/If you have a severe allergy, please confirm with our staff before ordering\./)).toBeInTheDocument();
    const chips = screen.getByRole('list', { name: 'What we looked for' });
    expect(within(chips).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Veg', 'Egg-free']);
    expect(within(chips).getByText('Egg-free')).not.toHaveClass('relaxed');
    const sources = screen.getByRole('region', { name: 'From our info' });
    expect(within(sources).getByText('Allergen guide', { selector: '.kind' })).toBeInTheDocument();
    expect(within(sources).getByText('FAQ')).toBeInTheDocument();
    expect(within(sources).getByText(/Our mayo is egg-free/)).toBeInTheDocument();
    expect(screen.getByText('Egg-free mint mayo; contains milk and gluten')).toBeInTheDocument();
  });

  it('answer-only mode: sources but no items, no "couldn\'t find" state', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.click(screen.getByRole('button', { name: 'What time do you close?' }));
    expect(await screen.findByRole('heading', { name: 'About “What time do you close?”' })).toBeInTheDocument();
    expect(screen.getByText(/We are open 11:00–23:00 every day/, { selector: '.note span' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'From our info' })).toHaveTextContent('Opening hours & contact');
    expect(screen.queryByText("We couldn't find that on today's menu.")).not.toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Back to full menu' })).toBeInTheDocument();
  });

  it('item sheet shows ingredients and Contains / No listed allergens', async () => {
    const user = userEvent.setup();
    renderKiosk('/k/demo/menu');
    await user.click(screen.getByRole('tab', { name: 'Burgers & Wraps' }));
    await user.click(screen.getByRole('button', { name: 'Paneer Crunch Burger, ₹169. Details' }));
    const sheet = screen.getByRole('dialog', { name: 'Paneer Crunch Burger' });
    expect(within(sheet).getByTestId('ingredients')).toHaveTextContent('Ingredients paneer patty, wheat bun, mint mayo (egg-free), lettuce, onion');
    expect(within(sheet).getByTestId('ingredients')).toHaveTextContent('Contains: Milk, Gluten, Onion & garlic');
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Crunch Burger, ₹179. Details' }));
    expect(within(screen.getByRole('dialog', { name: 'Crunch Burger' })).queryByTestId('ingredients')).not.toBeInTheDocument();
  });

  it('allergen and Jain chips are never relaxed', () => {
    const f = { ...S.empty.filters, jain: true, exclude_allergens: ['egg', 'onion_garlic', 'nuts', 'milk', 'gluten'] as const, relaxed: ['max_price'] };
    const chips = filterChips({ ...f, exclude_allergens: [...f.exclude_allergens] });
    expect(chips.map((c) => c.label)).toEqual(['Jain', 'No nuts', 'Dairy-free', 'Gluten-free']);
    expect(chips.every((c) => !c.relaxed)).toBe(true);
  });
});

const owner = () => { tokenStore.set({ access_token: 'a', refresh_token: 'r' }); vi.mocked(authService.me).mockResolvedValue(fixtures.user); };
const at = (path: string, route: string, el: JSX.Element) =>
  render(withProviders(<AuthProvider><Routes><Route path={path} element={el} /><Route path="*" element={<LocationProbe />} /></Routes></AuthProvider>, { route }));

describe('admin Knowledge page', () => {
  beforeEach(() => {
    owner();
    vi.mocked(knowledgeService.list).mockResolvedValue(K.docs);
    vi.mocked(knowledgeService.status).mockResolvedValue(K.status);
    vi.mocked(menuService.items).mockResolvedValue(fixtures.config.items);
  });

  it('status bar copy for both embedders', () => {
    expect(statusLine(K.status)).toBe('Search: hybrid — built-in offline embeddings. Add a VOYAGE_API_KEY for better meaning-based search.');
    expect(statusLine(K.statusVoyage)).toBe('Search: hybrid — Voyage voyage-3.5-lite');
  });

  it('lists documents with status, toggles active and deletes after an in-page confirmation', async () => {
    vi.mocked(knowledgeService.update).mockResolvedValue({ ...K.docs[5], is_active: true });
    vi.mocked(knowledgeService.remove).mockResolvedValue();
    const user = userEvent.setup();
    at('/stores/:id/knowledge', '/stores/1/knowledge', <KnowledgePage />);
    expect(await screen.findByText('items indexed 42/42 · chunks 12/13')).toBeInTheDocument();
    expect(screen.getByText(/built-in offline embeddings/)).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(7);
    expect(screen.getByText('packaging.md')).toBeInTheDocument();
    expect(screen.getByText('2/3')).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Takeaway & packaging active' }));
    expect(knowledgeService.update).toHaveBeenCalledWith(6, expect.objectContaining({ title: 'Takeaway & packaging', kind: 'policy', is_active: true }));

    const confirmSpy = vi.spyOn(window, 'confirm');
    await user.click(screen.getByRole('button', { name: 'Delete Offer terms' }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Delete “Offer terms”?');
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(knowledgeService.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete Offer terms' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(knowledgeService.remove).toHaveBeenCalledWith(5);
  });

  it('creates a document with a live character count', async () => {
    vi.mocked(knowledgeService.create).mockResolvedValue({ ...K.docs[0], id: 9, title: 'Parking' });
    const user = userEvent.setup();
    at('/stores/:id/knowledge', '/stores/1/knowledge', <KnowledgePage />);
    await user.click(await screen.findByRole('button', { name: '+ New document' }));
    await user.click(screen.getByRole('button', { name: 'Save document' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give the document a title');
    await user.type(screen.getByLabelText('Title'), 'Parking');
    await user.selectOptions(screen.getByLabelText('Kind'), 'policy');
    await user.type(screen.getByLabelText('Text'), 'Free parking behind the store.');
    expect(screen.getByTestId('kb-count')).toHaveTextContent('30 / 50,000 characters');
    await user.click(screen.getByRole('button', { name: 'Save document' }));
    expect(knowledgeService.create).toHaveBeenCalledWith(1, { title: 'Parking', kind: 'policy', body: 'Free parking behind the store.', is_active: true });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save document' })).not.toBeInTheDocument());
  });

  it('upload shows friendly messages for server and client errors', async () => {
    vi.mocked(knowledgeService.upload).mockRejectedValueOnce(apiError(400, 'FILE_EMPTY')).mockResolvedValueOnce({ ...K.docs[0], id: 10, title: 'menu-notes', chunk_count: 2 });
    const user = userEvent.setup({ applyAccept: false });
    at('/stores/:id/knowledge', '/stores/1/knowledge', <KnowledgePage />);
    const input = await screen.findByLabelText('File');
    await user.upload(input, new File(['x'], 'photo.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Only .txt, .md or .pdf files can be uploaded.');
    expect(knowledgeService.upload).not.toHaveBeenCalled();

    await user.upload(input, new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t find any text in that file.');

    await user.upload(input, new File(['Hello'], 'menu-notes.md', { type: 'text/markdown' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByText('Added “menu-notes” (2 chunks).')).toBeInTheDocument();
    expect(knowledgeService.upload).toHaveBeenLastCalledWith(1, expect.any(File), { kind: 'faq', title: undefined });
  });

  it('maps FILE_TYPE and FILE_TOO_LARGE from the server', async () => {
    vi.mocked(knowledgeService.upload).mockRejectedValueOnce(apiError(400, 'FILE_TOO_LARGE')).mockRejectedValueOnce(apiError(400, 'FILE_TYPE'));
    const user = userEvent.setup();
    at('/stores/:id/knowledge', '/stores/1/knowledge', <KnowledgePage />);
    const input = await screen.findByLabelText('File');
    await user.upload(input, new File(['a'], 'a.txt', { type: 'text/plain' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('larger than 2 MB');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only .txt, .md or .pdf files can be uploaded.');
  });

  it('reindex and Try the assistant', async () => {
    vi.mocked(knowledgeService.reindex).mockResolvedValue(K.reindex);
    vi.mocked(knowledgeService.preview).mockResolvedValue({ ...S.eggFree, search_id: 0 });
    const user = userEvent.setup();
    at('/stores/:id/knowledge', '/stores/1/knowledge', <KnowledgePage />);
    await user.click(await screen.findByRole('button', { name: 'Reindex' }));
    expect(await screen.findByText('Reindexed 0 items and 1 chunk with hash:v1.')).toBeInTheDocument();

    const box = screen.getByTestId('assistant-preview');
    await user.type(within(box).getByLabelText('Question'), 'is the paneer burger egg-free?');
    await user.click(within(box).getByRole('button', { name: 'Ask' }));
    expect(knowledgeService.preview).toHaveBeenCalledWith(1, 'is the paneer burger egg-free?');
    expect(await within(box).findByTestId('retrieval')).toHaveTextContent('Retrieval: hybrid · hash:v1');
    expect(within(box).getByText(/Paneer Crunch Burger has no egg/)).toBeInTheDocument();
    expect(within(box).getAllByRole('listitem').some((li) => li.textContent?.startsWith('Paneer Crunch Burger — Egg-free mint mayo'))).toBe(true);
    expect(within(box).getByRole('region', { name: 'Sources' })).toHaveTextContent('Allergen guide');
  });
});

describe('menu item form allergens', () => {
  it('sends ingredients and allergens in contract order', async () => {
    owner();
    vi.mocked(menuService.categories).mockResolvedValue(fixtures.config.categories);
    vi.mocked(menuService.createItem).mockResolvedValue(fixtures.config.items[0]);
    const user = userEvent.setup();
    at('/stores/:id/menu/new', '/stores/1/menu/new', <MenuItemFormPage />);
    await user.type(await screen.findByLabelText('Name'), 'Jain Paneer Wrap');
    await user.type(screen.getByLabelText('Price (₹, before GST)'), '159');
    await user.type(screen.getByLabelText('Ingredients'), 'paneer, wheat wrap, mint chutney');
    const group = screen.getByRole('group', { name: 'Allergens' });
    expect(within(group).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(
      ['Milk', 'Egg', 'Gluten', 'Nuts', 'Peanuts', 'Soy', 'Sesame', 'Mustard', 'Onion & garlic'],
    );
    await user.click(within(group).getByLabelText('Gluten'));
    await user.click(within(group).getByLabelText('Milk'));
    await user.click(within(group).getByLabelText('Nuts'));
    await user.click(within(group).getByLabelText('Nuts'));
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(menuService.createItem).toHaveBeenCalledWith(1, expect.objectContaining({
      name: 'Jain Paneer Wrap', price: 159, ingredients: 'paneer, wheat wrap, mint chutney', allergens: ['milk', 'gluten'],
    }));
  });
});

describe('dashboard knowledge rate', () => {
  it('shows "Answered from knowledge"', () => {
    render(<SearchInsights a={fixtures.analytics} />);
    expect(screen.getByTestId('search-insights')).toHaveTextContent('Answered from knowledge27%');
  });
  it('shows a dash with no searches', () => {
    render(<SearchInsights a={{ ...fixtures.analytics, search_count: 0, knowledge_answer_rate: 0, top_searches: [], unanswered_searches: [] }} />);
    expect(screen.getByTestId('search-insights')).toHaveTextContent('Answered from knowledge—');
  });
});
