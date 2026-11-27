import type { Gift, KioskConfig, MenuItemOut, NextOffer, OfferOut } from '../types';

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
