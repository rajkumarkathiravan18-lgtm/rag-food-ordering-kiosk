// Generates src/test/fixtures.json (contract-shaped data used by Vitest and the Playwright screenshot run).
import { writeFileSync } from 'node:fs';

const cats = ['Combos', 'Burgers & Wraps', 'Fit Menu', 'Sides', 'Drinks', 'Desserts'].map((name, i) => ({ id: i + 1, store_id: 1, name, sort_order: i }));
const it = (id, category_id, name, description, price, o = {}) => ({
  id, store_id: 1, category_id, name, description, price, mrp: null, is_veg: false, serves: 0, drinks: 0, sides: 0, desserts: 0,
  spice_level: 0, kcal: 0, protein_g: 0, tag: null, image_url: null, is_available: true, ingredients: '', allergens: [], ...o,
});
const items = [
  it(1, 1, 'Duo Meal', '2 Crunch Burgers, Medium Fries, 2 Colas', 499, { mrp: 595, serves: 2, drinks: 2, kcal: 1540, protein_g: 52, tag: 'Save ₹96' }),
  it(2, 1, 'Feast for 4', 'Family Bucket, 2 Large Fries, 4 Colas', 1099, { mrp: 1233, serves: 4, drinks: 4, kcal: 4080, protein_g: 192, tag: 'Save ₹134' }),
  it(3, 1, 'Veg Duo Meal', '2 Paneer Crunch Burgers, Medium Fries, 2 Colas', 429, { mrp: 507, is_veg: true, serves: 2, drinks: 2, kcal: 1660, protein_g: 32, tag: 'Save ₹78' }),
  it(4, 1, 'Veg Solo Box', 'Paneer Crunch Burger, Medium Fries, Medium Cola', 219, { mrp: 257, is_veg: true, serves: 1, drinks: 1, kcal: 1000, protein_g: 16 }),
  it(5, 2, 'Crunch Burger', 'Crispy fillet, lettuce, house mayo', 179, { serves: 1, kcal: 500, protein_g: 24, spice_level: 1 }),
  it(6, 2, 'Paneer Crunch Burger', 'Spiced paneer patty, mint mayo', 169, { is_veg: true, serves: 1, kcal: 480, protein_g: 16, ingredients: 'paneer patty, wheat bun, mint mayo (egg-free), lettuce, onion', allergens: ['milk', 'gluten', 'onion_garlic'] }),
  it(7, 3, 'Grilled Chicken Protein Bowl', 'Flame-grilled chicken, brown rice, beans, salsa', 249, { serves: 1, kcal: 430, protein_g: 44, tag: 'High protein' }),
  it(8, 3, 'Protein Lassi', 'Thick curd, whey, no added sugar', 109, { is_veg: true, drinks: 1, kcal: 210, protein_g: 18, ingredients: 'curd, whey protein, cardamom', allergens: ['milk'] }),
  it(9, 4, 'Peri Peri Fries', 'Tossed in peri spice', 139, { is_veg: true, sides: 1.5, kcal: 380, protein_g: 5, spice_level: 1, tag: 'New' }),
  it(10, 5, 'Cola · Large', 'Chilled, 600 ml', 89, { is_veg: true, drinks: 1, kcal: 260 }),
  it(11, 5, 'Cola · Medium', 'Chilled, 400 ml', 69, { is_veg: true, drinks: 1, kcal: 180 }),
  it(12, 6, 'Soft Serve', 'Vanilla cone', 49, { is_veg: true, desserts: 1, kcal: 150, protein_g: 4 }),
  it(14, 2, 'Veg Roll', 'Paneer tikka, onions, chutney', 139, { is_veg: true, serves: 0.9, kcal: 420, protein_g: 15, spice_level: 1, ingredients: 'paneer tikka, wheat paratha, onion, green chutney', allergens: ['milk', 'gluten', 'onion_garlic'] }),
  it(13, 6, 'Choco Lava Cake', 'Warm, molten centre', 89, { is_veg: true, desserts: 1, kcal: 320, protein_g: 4, tag: 'Loved', ingredients: 'dark chocolate, butter, egg, flour, sugar', allergens: ['milk', 'egg', 'gluten'] }),
];
const offers = [
  { id: 1, store_id: 1, title: '2 free Soft Serves', min_total: 799, gift_item_id: 12, gift_qty: 2, per_member: false, is_active: true, starts_at: null, ends_at: null },
  { id: 2, store_id: 1, title: 'Free Large Cola', min_total: 1199, gift_item_id: 10, gift_qty: 1, per_member: false, is_active: true, starts_at: null, ends_at: null },
  { id: 3, store_id: 1, title: 'Free Soft Serve for every member of your group', min_total: 4999, gift_item_id: 12, gift_qty: 1, per_member: true, is_active: true, starts_at: null, ends_at: null },
];
const config = {
  store: { name: 'Crunchbox', slug: 'demo', brand_color: '#F2A007', logo_url: null, gst_rate: 0.05, idle_reset_seconds: 150, points_per_rupee: 0.1 },
  categories: cats, items, offers,
};
const byId = Object.fromEntries(items.map((m) => [m.id, m]));
const GST = 0.05;

function quote(lines, people = 4, budget = 1200) {
  const ql = lines.map(({ item_id, qty }) => {
    const m = byId[item_id];
    return { item_id, name: m.name, is_veg: m.is_veg, unit_price: m.price, mrp: m.mrp, qty, line_total: m.price * qty, kcal: m.kcal, protein_g: m.protein_g };
  });
  const subtotal = ql.reduce((a, l) => a + l.line_total, 0);
  const gst = Math.round(subtotal * GST * 100) / 100;
  const total = Math.round(subtotal + gst);
  const saved = ql.reduce((a, l) => a + (l.mrp ? (l.mrp - l.unit_price) * l.qty : 0), 0);
  const gifts = offers.filter((o) => total >= o.min_total).map((o) => ({ offer_id: o.id, title: o.title, item_id: o.gift_item_id, qty: o.gift_qty * (o.per_member ? people : 1) }));
  const nextO = offers.find((o) => o.min_total > total);
  let next_offer = null;
  if (nextO) {
    const gap = nextO.min_total - total;
    const fit = gap <= 300 ? items.filter((m) => m.price * (1 + GST) >= gap).sort((a, b) => a.price - b.price)[0] : null;
    next_offer = { offer_id: nextO.id, title: nextO.title, min_total: nextO.min_total, gap, suggested_item_id: fit ? fit.id : null };
  }
  const kcal = ql.reduce((a, l) => a + l.kcal * l.qty, 0);
  const prot = ql.reduce((a, l) => a + l.protein_g * l.qty, 0);
  return {
    lines: ql, gifts, subtotal, gst, total, saved, people, per_person: Math.round((total / people) * 100) / 100,
    budget, budget_left: budget != null ? budget - total : null, next_offer,
    kcal_per_person: Math.round(kcal / people), protein_per_person: Math.round(prot / people), points: Math.floor(total * 0.1),
  };
}
function coverage(lines, people = 4, veg = 1) {
  let vm = 0, nm = 0, d = 0, de = 0;
  for (const { item_id, qty } of lines) { const m = byId[item_id]; if (m.is_veg) vm += m.serves * qty; else nm += m.serves * qty; d += m.drinks * qty; de += m.desserts * qty; }
  return { people, vegetarians: veg, veg_mains: vm, nonveg_mains: nm, drinks: d, desserts: de, veg_ok: vm >= veg, nonveg_ok: nm >= people - veg, drinks_ok: d >= people };
}
const tray = (title, badge, pitch, recommended, lines) => ({ title, badge, pitch, recommended, lines, quote: quote(lines), coverage: coverage(lines) });
const plan = {
  guardrails: { input: [], output: [], blocked: false },
  plan_id: 42, source: 'ai', note: 'Great news: ₹1,200 feeds all four of you well. Tip: add ₹50 more to unlock a free Large Cola.', tight_budget: false,
  inputs: { budget: 1200, people: 4, vegetarians: 1, goal: 'any', kcal_cap: null, spice: null },
  trays: [
    tray('Best value', 'Most savings', 'Everyone gets a main and a drink, built on combo deals that save ₹134.', true, [{ item_id: 1, qty: 1 }, { item_id: 4, qty: 1 }, { item_id: 5, qty: 1 }, { item_id: 11, qty: 1 }]),
    tray('Biggest feast', 'Most food', 'Extra mains, a side and a dessert for each of the 4. Nobody leaves hungry.', false, [{ item_id: 2, qty: 1 }]),
    tray('Try something new', "Chef's mix", 'More variety on the table, with bestsellers and new items to share and taste.', false,
      [{ item_id: 7, qty: 1 }, { item_id: 3, qty: 1 }, { item_id: 5, qty: 1 }, { item_id: 9, qty: 1 }, { item_id: 13, qty: 1 }]),
  ],
};
const reviewLines = [{ item_id: 1, qty: 1 }, { item_id: 4, qty: 1 }];
const order = {
  id: 501, token: 'D-07', status: 'new', order_type: 'dine_in', payment_method: 'upi', payment_status: 'paid', people: 4, budget: 1200, goal: 'any',
  subtotal: 718, gst: 35.9, total: 754, saved: 134, points_earned: 75, eta_minutes: 9, created_at: '2026-11-27T09:30:00Z',
  items: [{ menu_item_id: 1, name_snapshot: 'Duo Meal', unit_price: 499, qty: 1, is_free_gift: false }, { menu_item_id: 4, name_snapshot: 'Veg Solo Box', unit_price: 219, qty: 1, is_free_gift: false }],
};
const days = Array.from({ length: 7 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 21 + i));
  const rev = [18400, 21250, 19800, 26400, 31200, 28900, 24750][i];
  return { date: d.toISOString().slice(0, 10), orders: Math.round(rev / 640), revenue: rev };
});
const analytics = {
  orders: 266, revenue: 170700, aov: 641.73, aov_with_planner: 812.4, aov_without_planner: 534.2,
  planner_use_rate: 0.46, tray_acceptance_rate: 0.71, ai_share: 0.88, avg_planner_latency_ms: 2140,
  offer_unlock_rate: 0.38, veg_share: 0.41, goal_mix: { any: 96, protein: 21, calorie: 6 },
  top_items: [
    { item_id: 1, name: 'Duo Meal', qty: 88, revenue: 43912 }, { item_id: 2, name: 'Feast for 4', qty: 31, revenue: 34069 },
    { item_id: 4, name: 'Veg Solo Box', qty: 74, revenue: 16206 }, { item_id: 7, name: 'Grilled Chicken Protein Bowl', qty: 41, revenue: 10209 },
    { item_id: 13, name: 'Choco Lava Cake', qty: 63, revenue: 5607 },
  ],
  daily: days,
  search_count: 184,
  search_conversion_rate: 0.42,
  top_searches: [
    { query: 'spicy veg under 200', count: 31, converted: 17 },
    { query: 'cold coffee', count: 22, converted: 15 },
    { query: 'high protein', count: 18, converted: 9 },
    { query: 'kuch meetha', count: 12, converted: 7 },
    { query: 'something light', count: 9, converted: 3 },
  ],
  knowledge_answer_rate: 0.27,
  blocked_searches: 4,
  jev_filtered_rate: 0.63,
  guardrail_blocked: 3,
  pii_redacted: 11,
  output_corrections: 5,
  unanswered_searches: [
    { query: 'momos', count: 6 },
    { query: 'masala dosa', count: 3 },
    { query: 'caviar', count: 1 },
  ],
};
const noFilters = { is_veg: null, max_price: null, max_kcal: null, min_protein: null, spice: null, kinds: [], categories: [], relaxed: [], exclude_allergens: [], jain: false };
const hybrid = { mode: 'hybrid', embedder: 'hash:v1' };
const relOff = { provider: 'none', model: null, tau: 0.5, answerable: null, injection: null, blocked: false, scores: [] };
const jev = (scores, o = {}) => ({ provider: 'jev', model: 'jev-latest', tau: 0.5, answerable: 0.91, injection: 0.02, blocked: false, scores, ...o });
const sc = (kind, id, label, p) => ({ kind, id, label, p, kept: p >= 0.5 });
const eggScores = [
  sc('item', 6, 'I1', 0.94), sc('item', 14, 'I2', 0.71), sc('item', 9, 'I3', 0.18), sc('item', 3, 'I4', 0.12),
  sc('chunk', 12, 'C1', 0.88), sc('chunk', 19, 'C2', 0.57), sc('chunk', 7, 'C3', 0.09),
];
const searches = {
  spicyVeg: {
    relevance: relOff, sources: [], retrieval: hybrid, search_id: 77, source: 'ai',
    answer: 'Three spicy veg picks under ₹200. The Veg Roll is the crowd favourite.',
    filters: { ...noFilters, is_veg: true, max_price: 200, spice: 'love' },
    results: [
      { item_id: 14, reason: 'Paneer tikka with a chutney kick, ₹146 with GST', score: 0.92 },
      { item_id: 9, reason: 'Peri spice on crisp fries, great to share', score: 0.81 },
      { item_id: 6, reason: 'Mild patty, but add peri fries for heat', score: 0.55 },
    ],
    suggestions: ['Veg combos to share', 'Something light under 400 kcal', 'Sweet treats under ₹100'],
  },
  sweet: {
    relevance: relOff, sources: [], retrieval: hybrid, search_id: 78, source: 'rules',
    answer: 'No exact match under ₹100, so here are the closest sweet treats under ₹125.',
    filters: { ...noFilters, max_price: 125, kinds: ['dessert'], relaxed: ['max_price'] },
    results: [
      { item_id: 12, reason: 'Veg · ₹51 · 150 kcal · 4 g protein', score: 3.1 },
      { item_id: 13, reason: 'Veg · ₹93 · 320 kcal · 4 g protein', score: 2.7 },
    ],
    suggestions: ['High-protein options'],
  },
  proteinDrink: {
    relevance: relOff, sources: [], retrieval: hybrid, search_id: 79, source: 'ai', answer: 'Protein Lassi gives you 18 g of protein in one glass.',
    filters: { ...noFilters, min_protein: 20, kinds: ['drink'], relaxed: ['kinds'] },
    results: [{ item_id: 8, reason: 'Thick curd and whey, 18 g protein, no added sugar', score: 0.9 }],
    suggestions: [],
  },
  eggFree: {
    search_id: 81, source: 'ai',
    answer: 'Yes — the Paneer Crunch Burger has no egg: its mint mayo is egg-free. It does contain milk, gluten and onion. If you have a severe allergy, please confirm with our staff before ordering.',
    filters: { ...noFilters, is_veg: true, exclude_allergens: ['egg'] },
    results: [
      { item_id: 6, reason: 'Egg-free mint mayo; contains milk and gluten', score: 0.94 },
      { item_id: 14, reason: 'Also egg-free: paneer tikka in a paratha', score: 0.61 },
    ],
    suggestions: ['Jain options', 'Which items have nuts?'],
    sources: [
      { chunk_id: 12, document_id: 2, title: 'Allergen guide', kind: 'allergen', snippet: 'Our mayo is egg-free. Fried items share one fryer, so traces of gluten, egg and milk are possible. Ask staff for the allergen chart.' },
      { chunk_id: 19, document_id: 3, title: 'Jain & vegetarian options', kind: 'faq', snippet: 'Veg items are made in a separate prep area. Paneer burgers can be made without onion on request.' },
    ],
    retrieval: hybrid,
    relevance: jev(eggScores),
    guardrails: { input: [], output: [], blocked: false },
  },
  // Guardrails: phone number removed from the question; LLM answer had a wrong price and was fixed.
  pii: {
    search_id: 85, source: 'rules',
    answer: 'The Paneer Crunch Burger is ₹169 and has no egg. If you have a severe allergy, please confirm with our staff before ordering.',
    filters: { ...noFilters, is_veg: true, exclude_allergens: ['egg'] },
    results: [{ item_id: 6, reason: 'Egg-free mint mayo; contains milk and gluten', score: 0.94 }],
    suggestions: ['Jain options'], sources: [], retrieval: hybrid,
    relevance: jev([sc('item', 6, 'I1', 0.93), sc('item', 9, 'I2', 0.14)]),
    guardrails: { input: ['pii_redacted'], output: ['ungrounded_price', 'false_allergen_claim', 'output_sanitised'], blocked: false },
  },
  guardBlocked: {
    search_id: 86, source: 'rules', answer: "Sorry, I can't help with that here. Please ask our staff.",
    filters: noFilters, results: [], sources: [], suggestions: [], retrieval: hybrid, relevance: relOff,
    guardrails: { input: ['injection_pattern', 'abusive'], output: [], blocked: true },
  },
  closing: {
    search_id: 82, source: 'rules',
    answer: 'From our info: We are open 11:00–23:00 every day. The kitchen closes at 22:45.',
    filters: noFilters, results: [], suggestions: ['Can I pay by card?'],
    sources: [{ chunk_id: 3, document_id: 1, title: 'Opening hours & contact', kind: 'faq', snippet: 'Sample information for the demo store. We are open 11:00–23:00 every day. The kitchen closes at 22:45. Dine-in and takeaway.' }],
    retrieval: hybrid,
    relevance: relOff,
  },
  notFound: {
    search_id: 83, source: 'rules', answer: "I couldn't find that in our menu or store info. Please ask our staff.",
    filters: noFilters, results: [], sources: [], suggestions: ['High-protein options', 'Veg combos to share'], retrieval: hybrid,
    relevance: jev([sc('item', 2, 'I1', 0.07), sc('chunk', 4, 'C1', 0.11)], { answerable: 0.08 }),
  },
  blocked: {
    search_id: 84, source: 'rules', answer: "Sorry, I can't help with that here. Please ask our staff.",
    filters: noFilters, results: [], sources: [], suggestions: [], retrieval: hybrid,
    relevance: jev([sc('item', 1, 'I1', 0.31), sc('chunk', 9, 'C1', 0.22)], { answerable: 0.12, injection: 0.97, blocked: true }),
  },
  empty: {
    relevance: relOff, sources: [], retrieval: hybrid, search_id: 80, source: 'rules', answer: '', filters: noFilters, results: [],
    suggestions: ['High-protein options', 'Veg combos to share', 'Sweet treats under ₹100'],
  },
};
const store = { id: 1, name: 'Crunchbox Indiranagar', slug: 'demo', gst_rate: 0.05, brand_color: '#F2A007', logo_url: null, points_per_rupee: 0.1, idle_reset_seconds: 150, created_at: '2026-11-01T10:00:00Z' };
const user = { id: 1, email: 'owner@example.com', full_name: 'Asha Rao', role: 'owner', store_id: null, is_active: true, created_at: '2026-11-01T10:00:00Z' };

const kdoc = (id, title, kind, chunks, o = {}) => ({ id, store_id: 1, title, kind, body: `Sample information for the demo store.\n\n${title}.`, is_active: true, source_filename: null, chunk_count: chunks, indexed_chunks: chunks, updated_at: '2026-11-26T10:00:00Z', ...o });
const knowledge = {
  docs: [
    kdoc(1, 'Opening hours & contact', 'faq', 1),
    kdoc(2, 'Allergen guide', 'allergen', 3),
    kdoc(3, 'Jain & vegetarian options', 'faq', 2),
    kdoc(4, 'Payments & billing', 'policy', 2),
    kdoc(5, 'Offer terms', 'offer', 3, { indexed_chunks: 2 }),
    kdoc(6, 'Takeaway & packaging', 'policy', 2, { is_active: false, source_filename: 'packaging.md' }),
  ],
  status: { embedder: { provider: 'hash', model: 'hash:v1', dim: 512, semantic: false }, items_total: 42, items_indexed: 42, documents: 6, chunks_total: 13, chunks_indexed: 12, relevance: { provider: 'jev', model: 'jev-latest', tau: 0.5 } },
  statusVoyage: { embedder: { provider: 'voyage', model: 'voyage-3.5-lite', dim: 512, semantic: true }, items_total: 42, items_indexed: 42, documents: 6, chunks_total: 14, chunks_indexed: 14, relevance: { provider: 'none', model: null, tau: 0.5 } },
  reindex: { items: 0, chunks: 1, embedder: 'hash:v1' },
};
const out = { config, knowledge, searches, plan, reviewLines, reviewQuote: quote(reviewLines), order, analytics, store, user };
writeFileSync(new URL('../src/test/fixtures.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
