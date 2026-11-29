// Checks the two "change a recipe" Claude features on sample recipes, using the app's exact code:
//   - "What would you change?" from a cook log (Haiku)
//   - "Make it healthier" (Opus)
// It only calls the Claude API. It never touches the app, the database or the live site.
// Your API key is read from ANTHROPIC_API_KEY or typed in (hidden), and is never saved.
// Run: npx tsx scripts/ai-check.ts   → writes ai-check-results.md (and a copy in ~/Claude if that folder exists)

import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';
import { aiApplyChange, aiHealthier } from '../worker/ai';
import { ingredientsToText, lineDiff, stepsToText } from '../shared/editorText';
import { parseIngredient } from '../shared/ingredients';
import { emptyBody, type RecipeBody } from '../shared/recipe';
import type { Env } from '../worker/types';

function recipe(p: Partial<RecipeBody> & { ingredients: string[]; steps: string[] }): RecipeBody {
  return {
    ...emptyBody(),
    ...p,
    ingredients: [{ title: null, items: p.ingredients.map(parseIngredient) }],
    steps: [{ title: null, steps: p.steps }],
  } as RecipeBody;
}

const RECIPES: Record<string, { title: string; body: RecipeBody }> = {
  gratin: {
    title: 'Caramelised leek and butter bean gratin',
    body: recipe({
      servings: 2, prepMinutes: 10, cookMinutes: 40,
      ingredients: ['3 large leeks, thinly sliced', '2 onions, thinly sliced', '3 garlic cloves, chopped', '40g butter', '1 tsp salt', '2 × 400g tins butter beans, drained', '150ml double cream', '120g Gruyère, grated', 'Black pepper'],
      steps: [
        'Melt the butter in an ovenproof frying pan over a medium-low heat.',
        'Add the leeks and onions with the salt and cook for 20–25 minutes until soft and golden.',
        'Add the garlic and cook for 2 minutes.',
        'Stir in the butter beans and cream and simmer for 5 minutes.',
        'Scatter over the Gruyère and grill for 5–7 minutes until bubbling.',
      ],
    }),
  },
  cookies: {
    title: 'Brown butter chocolate chip cookies',
    body: recipe({
      servings: 12, servingsLabel: '12 cookies', prepMinutes: 20, cookMinutes: 11,
      ingredients: ['115g butter', '100g light brown sugar', '50g caster sugar', '1 egg', '1 tsp vanilla extract', '160g plain flour', '½ tsp bicarbonate of soda', '¼ tsp salt', '150g dark chocolate, chopped'],
      steps: [
        'Melt the butter in a pan and cook until nutty and brown. Cool for 10 minutes.',
        'Whisk the butter with both sugars, then beat in the egg and vanilla.',
        'Fold in the flour, bicarbonate of soda and salt, then the chocolate.',
        'Scoop 12 balls onto a lined tray and bake at 180°C for 10–11 minutes.',
      ],
    }),
  },
  chicken: {
    title: 'Lemon garlic roast chicken thighs',
    body: recipe({
      servings: 4, prepMinutes: 10, cookMinutes: 35,
      ingredients: ['8 bone-in chicken thighs', '2 tbsp olive oil', '4 garlic cloves, crushed', '1 lemon, zested and juiced', '1 tsp dried oregano', '600g baby potatoes, halved', 'Salt and pepper'],
      steps: [
        'Heat the oven to 200°C.',
        'Toss the chicken and potatoes with the oil, garlic, lemon and oregano, and season.',
        'Roast for 35 minutes until the chicken skin is crisp.',
      ],
    }),
  },
};

// Each case says what a correct answer looks like, so the result can be judged at a glance.
const APPLY_CASES: { recipe: string; note: string; expect: string }[] = [
  { recipe: 'cookies', note: 'next time i would use 1.5x more butter', expect: 'Butter 115g → about 172g (or 170–175g). Nothing else changes.' },
  { recipe: 'gratin', note: 'too much salt, and add a chilli', expect: 'Less salt (e.g. ½ tsp), a chilli added to ingredients and to a step.' },
  { recipe: 'cookies', note: 'half the sugar', expect: 'Both sugars halved: 50g brown, 25g caster.' },
  { recipe: 'chicken', note: 'roast 10 minutes longer, skin wasnt crisp', expect: 'Roast 45 minutes in the step; cook time 45.' },
  { recipe: 'gratin', note: 'double the garlic and swap the cream for creme fraiche', expect: '6 garlic cloves; 150ml crème fraîche instead of double cream, in the list and step 4.' },
  { recipe: 'chicken', note: 'use 6 thighs instead of 8', expect: 'Chicken 8 → 6. Other amounts unchanged unless it says why.' },
  { recipe: 'gratin', note: 'kids loved it', expect: 'Not a change: the app should say so and change nothing.' },
];

const HEALTHIER_CASES: { recipe: string; goal: string | null }[] = [
  { recipe: 'gratin', goal: null },
  { recipe: 'cookies', goal: 'less sugar' },
  { recipe: 'chicken', goal: 'lower fat' },
];

async function askHidden(q: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  (rl as any)._writeToOutput = (s: string) => { if (s.includes(q)) (rl as any).output.write(s); };
  return new Promise((res) => rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a.trim()); }));
}

function diffText(before: RecipeBody, after: RecipeBody): string {
  const out: string[] = [];
  for (const [name, a, b] of [
    ['Ingredients', ingredientsToText(before.ingredients), ingredientsToText(after.ingredients)],
    ['Method', stepsToText(before.steps), stepsToText(after.steps)],
  ] as const) {
    const d = lineDiff(a, b).filter((l) => l.type !== 'same');
    if (d.length) out.push(`${name}:`, ...d.map((l) => `${l.type === 'add' ? '+' : '-'} ${l.text}`));
  }
  const times = (x: RecipeBody) => `servings ${x.servings ?? '-'}, prep ${x.prepMinutes ?? '-'}, cook ${x.cookMinutes ?? '-'}, total ${x.totalMinutes ?? '-'}`;
  if (times(before) !== times(after)) out.push(`Times: ${times(before)}  →  ${times(after)}`);
  return out.length ? out.join('\n') : '(no changes)';
}

const apiKey = process.env.ANTHROPIC_API_KEY || (await askHidden('Paste your Claude API key (hidden), then Enter: '));
delete process.env.ANTHROPIC_BASE_URL;
const env = { ANTHROPIC_API_KEY: apiKey } as unknown as Env;
const md: string[] = ['# Scullery: recipe-change check', '', `Run ${new Date().toISOString()}. Uses the app's own prompts and models.`, ''];

md.push('## "What would you change?" (Haiku)', '');
for (const c of APPLY_CASES) {
  const r = RECIPES[c.recipe];
  process.stdout.write(`apply: ${c.note} ... `);
  try {
    const res = await aiApplyChange(env, r.title, r.body, c.note);
    md.push(`### "${c.note}" (${r.title})`, `Looks right if: ${c.expect}`, '');
    if ('problem' in res) md.push(`App says: ${res.problem}`, '');
    else md.push(...res.changes.map((x) => `- ${x}`), '', '```diff', diffText(r.body, res.body), '```', '');
    console.log('done');
  } catch (e) {
    md.push(`### "${c.note}"`, `FAILED: ${(e as Error).message}`, '');
    console.log('failed', (e as Error).message);
  }
}

md.push('## "Make it healthier" (Opus)', '');
for (const c of HEALTHIER_CASES) {
  const r = RECIPES[c.recipe];
  process.stdout.write(`healthier: ${r.title} ... `);
  try {
    const res = await aiHealthier(env, r.title, r.body, c.goal);
    md.push(`### ${r.title}${c.goal ? ` (asked for: ${c.goal})` : ''}`, '', ...res.changes.map((x) => `- **${x.change}** ${x.why}`), '', '```diff', diffText(r.body, res.body), '```', '');
    console.log('done');
  } catch (e) {
    md.push(`### ${r.title}`, `FAILED: ${(e as Error).message}`, '');
    console.log('failed', (e as Error).message);
  }
}

writeFileSync('ai-check-results.md', md.join('\n'));
const claudeDir = join(homedir(), 'Claude');
if (existsSync(claudeDir)) writeFileSync(join(claudeDir, 'scullery-ai-check.md'), md.join('\n'));
console.log(`\nWrote ai-check-results.md${existsSync(claudeDir) ? ' and ~/Claude/scullery-ai-check.md' : ''}`);
