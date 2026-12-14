import { fromBase, normalizeName, tidyAmount, toBase } from './ingredients';
import type { Ingredient } from './recipe';

export interface PlannedIngredient {
  ingredient: Ingredient;
  factor: number; // servings scaling for this plan entry
  recipeTitle: string;
}

export interface ShoppingLine {
  name: string;
  quantity: number | null;
  unit: string | null;
  aisle: string;
  sources: string[];
}

const AISLES: [string, RegExp][] = [
  ['Produce', /\b(onion|garlic|shallot|scallion|leek|carrot|celery|potato|tomato|pepper|chil[ei]|lettuce|spinach|kale|cabbage|broccoli|cauliflower|zucchini|courgette|cucumber|mushroom|lemon|lime|orange|apple|banana|berr|avocado|ginger|herb|parsley|cilantro|coriander|basil|mint|thyme|rosemary|dill|sage|chive|squash|pumpkin|aubergine|eggplant|corn|pea|bean sprout|lemongrass|fruit|vegetable|salad|arugula|rocket)/],
  ['Meat & fish', /\b(chicken|beef|pork|lamb|turkey|bacon|sausage|mince|steak|prosciutto|ham|chorizo|fish|salmon|tuna|cod|prawn|shrimp|anchov|crab|mussel|clam|scallop)/],
  ['Dairy & eggs', /\b(milk|butter|cream|cheese|yogurt|yoghurt|egg|parmesan|mozzarella|cheddar|feta|ricotta|creme fraiche|sour cream|ghee)/],
  ['Bakery', /\b(bread|bun|roll|tortilla|pita|naan|baguette|brioche|bagel|wrap)\b/],
  ['Pantry', /\b(flour|sugar|salt|pepper|oil|vinegar|rice|pasta|noodle|spaghetti|oat|stock|broth|bouillon|honey|syrup|baking|yeast|cocoa|chocolate|vanilla|soy|sauce|paste|mustard|ketchup|mayo|lentil|chickpea|bean|tin|can|nut|almond|peanut|cashew|seed|raisin|coconut|cornstarch|cornflour|breadcrumb|panko|spice|cumin|paprika|gochugaru|gochujang|doenjang|cinnamon|nutmeg|turmeric|oregano|chilli flake|curry|stock cube|tahini|miso|sesame)/],
  ['Frozen', /\b(frozen|ice cream)/],
  ['Drinks', /\b(wine|beer|juice|soda|coffee|tea)\b/],
];

export function guessAisle(name: string): string {
  const n = name.toLowerCase();
  // Check "black pepper"/"salt" before produce's "pepper"
  if (/\b(black pepper|white pepper|peppercorn|salt|stock|broth|oil|vinegar|tinned|canned|dried)\b/.test(n)) return 'Pantry';
  for (const [aisle, re] of AISLES) if (re.test(n)) return aisle;
  return 'Other';
}

export const AISLE_ORDER = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Frozen', 'Drinks', 'Other'];

/**
 * Words that don't change what you buy, for one ingredient only. "Flakes" is
 * redundant for gochugaru (it is flakes) but not in general: chili flakes are not chilies.
 * Add pairs here as they turn up. Real differences (kosher salt vs salt) stay out.
 */
const REDUNDANT: Record<string, string[]> = {
  gochugaru: ['flakes', 'flake', 'pepper flakes', 'chili flakes', 'chile flakes'],
};

/**
 * The name as it should read on a shopping list: no notes in brackets, no stray
 * leading "each" (from "1 tbsp each soy sauce and ..."), no redundant words.
 */
export function shoppingName(name: string): string {
  let n = name.replace(/\([^)]*\)/g, ' ').replace(/^\s*each\s+/i, '').replace(/\s+/g, ' ').trim();
  for (const [base, words] of Object.entries(REDUNDANT)) {
    if (!new RegExp(`\\b${base}\\b`, 'i').test(n)) continue;
    for (const w of [...words].sort((a, b) => b.length - a.length)) n = n.replace(new RegExp(`\\s*\\b${w}\\b`, 'ig'), '');
  }
  n = n.replace(/\s+/g, ' ').replace(/[\s,]+$/, '').trim();
  return n || name.trim();
}

/** "3 garlic cloves" (no unit) reads the same as "3 cloves garlic". */
function liftClove(name: string, unit: string | null): { name: string; unit: string | null } {
  if (unit) return { name, unit };
  const m = name.match(/^(.*?)\s*\bcloves?\b\s*(?:of\s+)?(.*)$/i);
  if (!m) return { name, unit };
  const rest = `${m[1]} ${m[2]}`.trim();
  return rest ? { name: rest, unit: 'cloves' } : { name, unit };
}

function unitKey(unit: string | null): string {
  if (!unit) return '';
  const u = unit.toLowerCase();
  return u.endsWith('s') && u.length > 3 ? u.slice(0, -1) : u;
}

/** Key that identifies one shopping line: same name and compatible unit. */
export function lineKey(name: string, unit: string | null, hasQuantity: boolean): string {
  const lifted = liftClove(shoppingName(name), unit);
  const n = normalizeName(lifted.name);
  if (!hasQuantity) return `${n}|none`;
  return `${n}|${unitKey(toBase(1, lifted.unit).unit)}`;
}

/**
 * Combine ingredients across planned recipes. Same normalized name and compatible
 * unit family -> one line. Different/unknown units stay separate lines.
 */
export function buildShoppingList(items: PlannedIngredient[]): ShoppingLine[] {
  const map = new Map<string, ShoppingLine & { preferred: string | null; base: number | null }>();
  for (const { ingredient: raw, factor, recipeTitle } of items) {
    const named = { ...raw, name: shoppingName(raw.name) };
    const ing = named.quantity !== null ? { ...named, ...liftClove(named.name, named.unit) } : named;
    if (!normalizeName(ing.name)) continue;
    const scaled = ing.quantity !== null ? ing.quantity * factor : null;
    const base = scaled !== null ? toBase(scaled, ing.unit) : null;
    const key = lineKey(ing.name, ing.unit, !!base);
    const existing = map.get(key);
    if (existing) {
      if (base && existing.base !== null) existing.base += base.q;
      if (!existing.sources.includes(recipeTitle)) existing.sources.push(recipeTitle);
    } else {
      map.set(key, {
        name: ing.name,
        quantity: null,
        unit: base?.unit ?? null,
        aisle: guessAisle(ing.name),
        sources: [recipeTitle],
        preferred: ing.unit,
        base: base ? base.q : null,
      });
    }
  }
  // A recipe that gives no amount joins a line for the same thing that has one,
  // labelled so it's clear that recipe's amount isn't counted.
  for (const [key, line] of map) {
    if (!key.endsWith('|none')) continue;
    const name = key.slice(0, -'|none'.length);
    const target = [...map.entries()].find(([k]) => k !== key && k.slice(0, k.lastIndexOf('|')) === name)?.[1];
    if (!target) continue;
    for (const src of line.sources) {
      if (!target.sources.includes(src)) target.sources.push(`${src} (no amount)`);
    }
    map.delete(key);
  }
  const out: ShoppingLine[] = [];
  for (const line of map.values()) {
    let quantity: number | null = null;
    let unit: string | null = line.unit;
    if (line.base !== null) {
      const base = fromBase(line.base, line.unit, line.preferred);
      const disp = tidyAmount(base.q, base.unit);
      quantity = Math.round(disp.q * 100) / 100;
      unit = disp.unit;
      if (unit && unitKey(unit) === 'clove') unit = quantity === 1 ? 'clove' : 'cloves';
    }
    out.push({ name: line.name, quantity, unit, aisle: line.aisle, sources: line.sources });
  }
  out.sort((a, b) => AISLE_ORDER.indexOf(a.aisle) - AISLE_ORDER.indexOf(b.aisle) || a.name.localeCompare(b.name));
  return out;
}
