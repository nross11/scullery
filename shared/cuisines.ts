// Recipes are tagged with one cuisine, from this list, or none.
// Tags are stored lowercase (see normTag), so these are lowercase too.

export const CUISINES = [
  'american', 'southern (us)', 'cajun & creole', 'tex-mex', 'mexican', 'caribbean', 'cuban',
  'brazilian', 'peruvian', 'argentinian', 'british', 'irish', 'french', 'italian', 'spanish',
  'portuguese', 'greek', 'german', 'eastern european', 'scandinavian', 'mediterranean',
  'middle eastern', 'lebanese', 'turkish', 'persian', 'israeli', 'moroccan', 'ethiopian',
  'west african', 'indian', 'pakistani', 'sri lankan', 'chinese', 'taiwanese', 'japanese',
  'korean', 'thai', 'vietnamese', 'filipino', 'indonesian', 'malaysian', 'hawaiian',
] as const;

// Common ways a site or Claude might name a cuisine that isn't spelled as in the list.
// Regional styles fold into their country (Sichuan is Chinese, Southern Thai is Thai).
const ALIASES: Record<string, string> = {
  'usa': 'american', 'us': 'american', 'southern': 'southern (us)', 'soul food': 'southern (us)',
  'cajun': 'cajun & creole', 'creole': 'cajun & creole', 'tex mex': 'tex-mex',
  'english': 'british', 'scottish': 'british', 'welsh': 'british',
  'polish': 'eastern european', 'russian': 'eastern european', 'ukrainian': 'eastern european', 'hungarian': 'eastern european',
  'swedish': 'scandinavian', 'danish': 'scandinavian', 'norwegian': 'scandinavian', 'nordic': 'scandinavian',
  'iranian': 'persian', 'egyptian': 'middle eastern', 'levantine': 'middle eastern', 'syrian': 'middle eastern',
  'nigerian': 'west african', 'ghanaian': 'west african', 'senegalese': 'west african',
  'jamaican': 'caribbean', 'trinidadian': 'caribbean', 'puerto rican': 'caribbean',
  'sichuan': 'chinese', 'szechuan': 'chinese', 'cantonese': 'chinese', 'hunan': 'chinese',
  'punjabi': 'indian', 'south indian': 'indian', 'goan': 'indian', 'bengali': 'indian',
  'isan': 'thai', 'southern thai': 'thai', 'northern thai': 'thai', 'malay': 'malaysian',
  'neapolitan': 'italian', 'sicilian': 'italian', 'tuscan': 'italian', 'provencal': 'french',
};

const SET = new Set<string>(CUISINES);

/** The list cuisine a free-text name matches, or null. "Korean" → "korean", "Sichuan" → "chinese", "Dinner" → null. */
export function toCuisine(name: string | null | undefined): string | null {
  const t = (name ?? '').toLowerCase().replace(/\s+cuisine$/, '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (SET.has(t)) return t;
  return ALIASES[t] ?? null;
}
