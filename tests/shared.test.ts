import { describe, expect, it } from 'vitest';
import { parseIngredient, scaleIngredient, formatQuantity, splitAndOr } from '../shared/ingredients';
import { importFromHtml, parseDuration, roughSplitText } from '../shared/importer';
import { buildShoppingList, guessAisle } from '../shared/shopping';
import { ingredientsToText, stepsToText, textToIngredients, textToSteps } from '../shared/editorText';
import { flatIngredients } from '../shared/recipe';

describe('parseIngredient', () => {
  it('handles mixed fractions and units', () => {
    const i = parseIngredient('2 1/2 cups plain flour, sifted');
    expect(i).toMatchObject({ quantity: 2.5, unit: 'cup', name: 'plain flour', note: 'sifted' });
  });
  it('handles unicode fractions, ranges and notes', () => {
    expect(parseIngredient('½ tsp salt')).toMatchObject({ quantity: 0.5, unit: 'tsp', name: 'salt' });
    expect(parseIngredient('2-3 cloves garlic (minced)')).toMatchObject({ quantity: 2, quantityMax: 3, unit: 'clove', name: 'garlic', note: 'minced' });
    expect(parseIngredient('200g butter')).toMatchObject({ quantity: 200, unit: 'g', name: 'butter' });
  });
  it('leaves unquantified lines alone', () => {
    expect(parseIngredient('Salt and pepper to taste')).toMatchObject({ quantity: null, unit: null });
  });
});

describe('scaling', () => {
  it('scales with nice fractions', () => {
    expect(scaleIngredient(parseIngredient('1 cup milk'), 1.5)).toBe('1½ cups milk');
    expect(scaleIngredient(parseIngredient('500ml stock'), 2)).toBe('1 l stock');
    expect(scaleIngredient(parseIngredient('3 eggs'), 1 / 3)).toBe('1 eggs');
    expect(formatQuantity(0.333)).toBe('⅓');
  });
});

describe('importer', () => {
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Best Pancakes &amp; Syrup","recipeYield":["4","4 pancakes"],"prepTime":"PT10M","cookTime":"PT1H5M","recipeIngredient":["1 cup flour","2 eggs"],"recipeInstructions":[{"@type":"HowToSection","name":"Batter","itemListElement":[{"@type":"HowToStep","text":"Mix."}]},{"@type":"HowToStep","text":"Fry."}],"image":{"url":"https://x/img.jpg"},"recipeCategory":"Breakfast","recipeCuisine":["Sichuan Cuisine"]}]}</script></head></html>`;
  it('extracts schema.org recipes from @graph', () => {
    const r = importFromHtml(html, 'https://example.com/pancakes');
    expect(r.structured).toBe(true);
    expect(r.draft.title).toBe('Best Pancakes & Syrup');
    expect(r.draft.body.servings).toBe(4);
    expect(r.draft.body.cookMinutes).toBe(65);
    expect(r.draft.body.steps).toEqual([{ title: null, steps: ['Mix.', 'Fry.'] }]);
    expect(r.draft.imageUrl).toBe('https://x/img.jpg');
    expect(r.draft.tags).toEqual(['chinese']);
  });
  it('falls back to og tags and keeps pasted caption for social', () => {
    const r = importFromHtml('<meta property="og:title" content="Pasta reel"><meta property="og:description" content="caption here">', 'https://www.instagram.com/reel/abc', 'my notes');
    expect(r.structured).toBe(false);
    expect(r.draft.sourceKind).toBe('instagram');
    expect(r.draft.body.rawText).toBe('my notes\n\ncaption here');
  });
  it('parses durations', () => {
    expect(parseDuration('PT1H30M')).toBe(90);
    expect(parseDuration('P0DT0H20M')).toBe(20);
  });
  it('roughly splits captions', () => {
    const s = roughSplitText('Ingredients:\n2 cups rice\n1 onion\nMethod:\nCook the rice until fluffy.\nAdd onion.');
    expect(s.ingredients).toEqual(['2 cups rice', '1 onion']);
    expect(s.steps).toHaveLength(2);
  });
});

describe('shopping list', () => {
  it('combines same items across units in a family', () => {
    const lines = buildShoppingList([
      { ingredient: parseIngredient('1 onion, diced'), factor: 1, recipeTitle: 'A' },
      { ingredient: parseIngredient('2 onions'), factor: 1, recipeTitle: 'B' },
      { ingredient: parseIngredient('1 tbsp olive oil'), factor: 2, recipeTitle: 'A' },
      { ingredient: parseIngredient('1 tbsp olive oil'), factor: 1, recipeTitle: 'B' },
    ]);
    const onion = lines.find((l) => l.name.startsWith('onion'))!;
    expect(onion.quantity).toBe(3);
    expect(onion.aisle).toBe('Produce');
    expect(onion.sources).toEqual(['A', 'B']);
    expect(lines.find((l) => l.name === 'olive oil')).toMatchObject({ quantity: 3, unit: 'tbsp', aisle: 'Pantry' });
  });
  it('merges "2 cloves garlic" with "3 garlic cloves"', () => {
    const lines = buildShoppingList([
      { ingredient: parseIngredient('2 cloves garlic'), factor: 1, recipeTitle: 'A' },
      { ingredient: parseIngredient('3 garlic cloves, minced'), factor: 1, recipeTitle: 'B' },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ name: 'garlic', quantity: 5, unit: 'cloves', sources: ['A', 'B'] });
  });
  it('merges near-duplicates only when the extra words are redundant', () => {
    const lines = buildShoppingList([
      { ingredient: parseIngredient('2 tbsp Gochugaru'), factor: 2, recipeTitle: 'Soondubu' },
      { ingredient: parseIngredient('gochugaru flakes'), factor: 1, recipeTitle: 'Banchan' },
      { ingredient: parseIngredient('1 tbsp each soy sauce'), factor: 1, recipeTitle: 'Soondubu' },
      { ingredient: parseIngredient('soy sauce'), factor: 1, recipeTitle: 'Banchan' },
      { ingredient: parseIngredient('1 package soft tofu (or regular soft tofu)'), factor: 1, recipeTitle: 'Soondubu' },
      { ingredient: parseIngredient('1 tsp kosher salt'), factor: 1, recipeTitle: 'Banchan' },
      { ingredient: parseIngredient('salt'), factor: 1, recipeTitle: 'Soondubu' },
      { ingredient: parseIngredient('1 tsp chili flakes'), factor: 1, recipeTitle: 'A' },
      { ingredient: parseIngredient('2 red chilies'), factor: 1, recipeTitle: 'B' },
    ]);
    const g = lines.filter((l) => /gochugaru/i.test(l.name));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ name: 'Gochugaru', quantity: 4, unit: 'tbsp', aisle: 'Pantry', sources: ['Soondubu', 'Banchan (no amount)'] });
    const soy = lines.filter((l) => /soy sauce/.test(l.name));
    expect(soy).toHaveLength(1);
    expect(soy[0]).toMatchObject({ name: 'soy sauce', quantity: 1, unit: 'tbsp', sources: ['Soondubu', 'Banchan (no amount)'] });
    expect(lines.find((l) => /tofu/.test(l.name))!.name).toBe('soft tofu');
    expect(lines.filter((l) => /salt/.test(l.name)).map((l) => l.name).sort()).toEqual(['kosher salt', 'salt']);
    expect(lines.filter((l) => /chil/.test(l.name))).toHaveLength(2);
  });
  it('knows black pepper is pantry', () => {
    expect(guessAisle('black pepper')).toBe('Pantry');
    expect(guessAisle('red bell pepper')).toBe('Produce');
  });
});

describe('fixes', () => {
  it('puts stock in pantry and titles social posts', () => {
    expect(guessAisle('vegetable stock')).toBe('Pantry');
    expect(importFromHtml('', 'https://www.tiktok.com/@x/video/1').draft.title).toBe('Recipe from Tiktok');
    expect(importFromHtml('', 'https://www.tiktok.com/@x/video/1', 'Crispy gnocchi\n1 bag gnocchi').draft.title).toBe('Crispy gnocchi');
  });
});

describe('flat recipe lists', () => {
  const grouped = [
    { title: null, items: [parseIngredient('3 large leeks')] },
    { title: 'From the pantry', items: [parseIngredient('2 onions'), parseIngredient('Olive oil')] },
  ];
  it('merges older ingredient groups in order and drops headings', () => {
    expect(ingredientsToText(grouped)).toBe('3 large leeks\n2 onions\nOlive oil');
    expect(flatIngredients(grouped)).toEqual([{ title: null, items: grouped.flatMap((g) => g.items) }]);
  });
  it('reads the editor text as one list, skipping heading lines and bullets', () => {
    const g = textToIngredients('- 3 large leeks\n# From the pantry\n2 onions\nOlive oil');
    expect(g).toHaveLength(1);
    expect(g[0].items.map((i) => i.text)).toEqual(['3 large leeks', '2 onions', 'Olive oil']);
    expect(textToSteps('# Sauce\n1. Fry.\n\nStep 2: Serve.')).toEqual([{ title: null, steps: ['Fry.', 'Serve.'] }]);
    expect(stepsToText([{ title: 'A', steps: ['One'] }, { title: 'B', steps: ['Two'] }])).toBe('One\nTwo');
  });
});

describe('splitAndOr', () => {
  it('splits "and/or" into one line per ingredient, keeping the note', () => {
    expect(splitAndOr('soy sauce and/or gochugaru flakes (optional )')).toEqual(['soy sauce (optional)', 'gochugaru flakes (optional)']);
    expect(splitAndOr('1 tsp chili flakes and/or black pepper, to taste')).toEqual(['1 tsp chili flakes, to taste', '1 tsp black pepper, to taste']);
    expect(splitAndOr('salt, pepper and/or paprika')).toEqual(['salt', 'pepper', 'paprika']);
  });
  it('splits "each" lists, keeping the shared amount and each item\'s own note', () => {
    expect(splitAndOr('1 tbsp each soy sauce, hoisin sauce (or oyster sauce)')).toEqual(['1 tbsp soy sauce', '1 tbsp hoisin sauce (or oyster sauce)']);
    expect(splitAndOr('1/2 tsp each salt and pepper')).toEqual(['1/2 tsp salt', '1/2 tsp pepper']);
    expect(splitAndOr('2 tbsp each of mirin, sake (or dry sherry), and sugar')).toEqual(['2 tbsp mirin', '2 tbsp sake (or dry sherry)', '2 tbsp sugar']);
    expect(parseIngredient(splitAndOr('1 tbsp each soy sauce, hoisin sauce (or oyster sauce)')[1])).toMatchObject({ quantity: 1, unit: 'tbsp', name: 'hoisin sauce' });
  });
  it('leaves swaps, prep notes and bracketed and/or alone', () => {
    expect(splitAndOr('200ml lamb or chicken stock')).toEqual(['200ml lamb or chicken stock']);
    expect(splitAndOr('3 garlic cloves, peeled and chopped')).toEqual(['3 garlic cloves, peeled and chopped']);
    expect(splitAndOr('2 cups stock (chicken and/or veg)')).toEqual(['2 cups stock (chicken and/or veg)']);
  });
  it('is applied to schema.org imports', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', name: 'Banchan', recipeIngredient: ['1 lb broccoli', 'soy sauce and/or gochugaru flakes (optional )'] })}</script>`;
    const items = importFromHtml(html, 'https://example.com/r').draft.body.ingredients[0].items;
    expect(items.map((i) => i.text)).toEqual(['1 lb broccoli', 'soy sauce (optional)', 'gochugaru flakes (optional)']);
    expect(items[1]).toMatchObject({ name: 'soy sauce', note: 'optional' });
  });
});

describe('cuisines', () => {
  it('maps names to the cuisine list and drops non-cuisines', async () => {
    const { toCuisine } = await import('../shared/cuisines');
    expect(toCuisine('Korean')).toBe('korean');
    expect(toCuisine('Southern Thai')).toBe('thai');
    expect(toCuisine('Mexican Cuisine')).toBe('mexican');
    expect(toCuisine('Dinner')).toBeNull();
    expect(toCuisine('comfort food')).toBeNull();
  });
});
