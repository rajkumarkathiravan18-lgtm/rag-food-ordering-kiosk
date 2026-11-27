import type { Allergen, Gift, GuardrailFlag, Guardrails, KbKind, KioskConfig, MenuItemOut, NextOffer, OfferOut, SearchFilters } from '../types';

/** Tag shown on menu art: the item's own tag, else the prototype's auto "High protein" rule. */
export function displayTag(m: MenuItemOut): string | null {
  if (m.tag) return m.tag;
  if (m.protein_g >= 25 && (m.protein_g * 100) / Math.max(m.kcal, 1) >= 6) return 'High protein';
  return null;
}

/** Big word on the placeholder art: first word of the name, as in the prototype. */
export const artLabel = (name: string): string => name.split(/[ ·]/)[0] ?? name;

const pluralName = (name: string, qty: number): string => (qty > 1 && !/s$/i.test(name) ? `${name}s` : name);

function findOffer(config: KioskConfig, offerId: number): OfferOut | undefined {
  return config.offers.find((o) => o.id === offerId);
}

/** "2 free Soft Serves" / "a free Cola · Large" / "free Soft Serve × 4" (per member) — prototype wording. */
export function giftLabel(gift: Gift, config: KioskConfig, itemsById: Map<number, MenuItemOut>): string {
  const item = gift.item_id != null ? itemsById.get(gift.item_id) : undefined;
  if (!item) return gift.title;
  const offer = findOffer(config, gift.offer_id);
  if (offer?.per_member) return `free ${item.name} × ${gift.qty}`;
  return gift.qty > 1 ? `${gift.qty} free ${pluralName(item.name, gift.qty)}` : `a free ${item.name}`;
}

/** Text after "Add ₹X more for …" on the review screen. */
export function nextOfferGift(next: NextOffer, config: KioskConfig, itemsById: Map<number, MenuItemOut>, people: number): string {
  const offer = findOffer(config, next.offer_id);
  const item = offer?.gift_item_id != null ? itemsById.get(offer.gift_item_id) : undefined;
  if (!offer || !item) return next.title;
  if (offer.per_member) return `a free ${item.name} for all ${people}`;
  return offer.gift_qty > 1 ? `${offer.gift_qty} free ${pluralName(item.name, offer.gift_qty)}` : `a free ${item.name}`;
}

export function goalText(goal: string, kcalCap: number): string {
  return goal === 'protein' ? 'High protein' : goal === 'calorie' ? `Under ${kcalCap} kcal each` : 'No food goal';
}

export const EXAMPLES: { who: string; text: string }[] = [
  { who: 'Family dinner', text: '₹1200, we are 4 people, one of us is veg' },
  { who: 'Office team lunch', text: 'Team of 15, budget ₹25000, 4 people are veg' },
  { who: 'Gym buddies', text: '₹1000 for 2 of us, high protein please' },
  { who: 'Light lunch', text: '₹1500, 3 people, 1 veg, under 700 calories each' },
  { who: 'Just me', text: '₹500, just me, something filling' },
  { who: 'Veg friends', text: '₹2500, 6 friends, all veg, love spicy' },
];

export const BUDGET_CHIPS = [500, 1200, 2500, 5000, 10000, 25000];

/* ---------- Module 8: menu search ---------- */

export const QUICK_ASKS = ['Spicy veg under ₹200', 'Something light', 'High-protein drink', 'Jain options', 'What time do you close?'];

/* ---------- Module 9: allergens + knowledge ---------- */
export const ALLERGENS: Allergen[] = ['milk', 'egg', 'gluten', 'nuts', 'peanuts', 'soy', 'sesame', 'mustard', 'onion_garlic'];
export const ALLERGEN_LABEL: Record<Allergen, string> = {
  milk: 'Milk', egg: 'Egg', gluten: 'Gluten', nuts: 'Nuts', peanuts: 'Peanuts', soy: 'Soy', sesame: 'Sesame', mustard: 'Mustard', onion_garlic: 'Onion & garlic',
};
/** Chip wording for an excluded allergen ("No nuts", "Egg-free", …). */
export const ALLERGEN_FREE_LABEL: Record<Allergen, string> = {
  nuts: 'No nuts', egg: 'Egg-free', milk: 'Dairy-free', gluten: 'Gluten-free', peanuts: 'No peanuts', soy: 'Soy-free',
  sesame: 'No sesame', mustard: 'No mustard', onion_garlic: 'No onion & garlic',
};
export const KB_KIND_LABEL: Record<KbKind, string> = {
  faq: 'FAQ', allergen: 'Allergen guide', policy: 'Policy', offer: 'Offer terms', ingredients: 'Ingredients', other: 'Info',
};
export const KB_KINDS: KbKind[] = ['faq', 'allergen', 'policy', 'offer', 'ingredients', 'other'];

const KIND_LABEL: Record<string, string> = { main: 'Mains', combo: 'Combos', drink: 'Drinks', side: 'Sides', dessert: 'Desserts' };

export interface FilterChip { label: string; relaxed: boolean; }

/** Applied filters as short chips; relaxed ones say what changed ("Price raised to ₹250"). */
export function filterChips(f: SearchFilters): FilterChip[] {
  const relaxed = new Set(f.relaxed);
  const chips: FilterChip[] = [];
  if (f.is_veg === true) chips.push({ label: 'Veg', relaxed: false });
  if (f.is_veg === false) chips.push({ label: 'Non-veg', relaxed: false });
  // Allergen and Jain filters are hard filters: never relaxed, never shown as relaxed.
  if (f.jain) chips.push({ label: 'Jain', relaxed: false });
  for (const a of f.exclude_allergens ?? []) {
    if (f.jain && (a === 'egg' || a === 'onion_garlic')) continue;
    chips.push({ label: ALLERGEN_FREE_LABEL[a] ?? `No ${a}`, relaxed: false });
  }
  if (f.max_price != null) {
    const v = '₹' + Math.round(f.max_price).toLocaleString('en-IN');
    chips.push(relaxed.has('max_price') ? { label: `Price raised to ${v}`, relaxed: true } : { label: `Under ${v}`, relaxed: false });
  }
  if (f.max_kcal != null) {
    const n = Math.round(f.max_kcal);
    chips.push(relaxed.has('max_kcal') ? { label: `Calories raised to ${n} kcal`, relaxed: true } : { label: n === 450 ? 'Light' : `Under ${n} kcal`, relaxed: false });
  }
  if (f.min_protein != null) chips.push({ label: 'High protein', relaxed: false });
  if (relaxed.has('spice')) chips.push({ label: 'Any spice level', relaxed: true });
  else if (f.spice === 'love') chips.push({ label: 'Spicy', relaxed: false });
  else if (f.spice === 'avoid') chips.push({ label: 'Not spicy', relaxed: false });
  const kindsRelaxed = relaxed.has('kinds') || relaxed.has('categories');
  if (!kindsRelaxed) {
    for (const k of f.kinds) chips.push({ label: KIND_LABEL[k] ?? k, relaxed: false });
    for (const c of f.categories) chips.push({ label: c, relaxed: false });
  }
  if (kindsRelaxed) chips.push({ label: 'Other kinds included', relaxed: true });
  return chips;
}

/* ---------- Guardrails ---------- */
export const NO_GUARDRAILS: Guardrails = { input: [], output: [], blocked: false };
/** Older backends may not send `guardrails`; treat missing as "nothing fired". */
export function guardrailsOf(x: { guardrails?: Guardrails | null } | null | undefined): Guardrails {
  const g = x?.guardrails;
  return { input: g?.input ?? [], output: g?.output ?? [], blocked: g?.blocked ?? false };
}
export const piiRedacted = (g: Guardrails): boolean => g.input.includes('pii_redacted');
export const PII_LINE = 'We removed personal details (like phone numbers) from your question.';

export type GuardrailTone = 'bad' | 'warn' | 'neutral';
export const GUARDRAIL_LABEL: Record<GuardrailFlag | 'none', string> = {
  pii_redacted: 'Personal details removed',
  injection_pattern: 'Blocked: prompt injection',
  abusive: 'Blocked: abusive language',
  ungrounded_price: 'Fixed: price not on menu',
  false_allergen_claim: 'Fixed: wrong allergen claim',
  ungrounded_item: 'Fixed: item not retrieved',
  output_sanitised: 'Cleaned up answer',
  none: 'All checks passed',
};
export const GUARDRAIL_TONE: Record<GuardrailFlag | 'none', GuardrailTone> = {
  pii_redacted: 'neutral', injection_pattern: 'bad', abusive: 'bad',
  ungrounded_price: 'warn', false_allergen_claim: 'warn', ungrounded_item: 'warn',
  output_sanitised: 'neutral', none: 'neutral',
};
