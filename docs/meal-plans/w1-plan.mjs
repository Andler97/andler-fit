// W1 resolved to mapped foods: examples/W1-weight-loss-1500.json with veg_mixed split and overrides applied
// (food-map.json). Shared by build-w1-seed.mjs and scale-w1.mts.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(here, name), 'utf8'));

export const w1 = read('examples/W1-weight-loss-1500.json');
export const map = read('food-map.json');
export const fv = read('food-values.json').foods;

const roleOf = (key) => fv[key]?.role ?? (key === 'basmati_cooked' ? 'carb' : 'veg');

/** W1's days with every item as { key, grams, role, label } pointing at a food-map.json key. */
export function resolveW1() {
  return w1.days.map((d) => ({
    day: d.day,
    tip: d.tip,
    meals: d.meals.map((m) => {
      const items = [];
      for (const it of m.items) {
        if (it.food === 'veg_mixed') {
          const split = map.vegSplit[`${d.day}.${m.meal}`];
          if (!split) throw new Error(`no veg split for day ${d.day} ${m.meal}`);
          for (const [key, grams, label] of split) items.push({ key, grams, role: 'veg', label: label ?? null });
          continue;
        }
        const key = map.overrides[`${d.day}.${m.meal}.${it.food}`] ?? it.food;
        if (!map.foods[key]) throw new Error(`unmapped food "${key}"`);
        items.push({ key, grams: it.grams, role: roleOf(it.food), label: it.label ?? null });
      }
      return { meal: m.meal, ref: m.ref, name: m.name, display: m.display ?? null, items };
    }),
  }));
}
