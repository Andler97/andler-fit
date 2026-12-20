// meal-plan edge function (JWT required; the user comes from the JWT).
//
//   { action: 'generate', quiz }  saves the quiz answers and makes a new plan: the category's baseline (or its
//                                 stand-in, pickBaseline), adapted by Claude (swaps within the approved food list),
//                                 fitted to the user's targets, given foods for the quiz's gaps it still lacks and
//                                 validated in code (fitPlan). Retries once with the errors, then falls back to the
//                                 rules plan (buildRulesPlan, no AI). 3 plans per user per day; runs that end without
//                                 a plan don't count (owner, 2026-12-09).
//   { action: 'rescale' }         refits the active plan to the current goal targets (and the quiz's gaps), without AI.
//
// Answers: { status: 'ok', plan } | { status: 'unsupported', reason: 'baseline' | 'targets', ... }
//        | { status: 'failed', error } | { status: 'category_changed', category } | { status: 'none' }
//        | { error } with 4xx/5xx.
//
// Secrets: ANTHROPIC_API_KEY (function secret; without it every plan is the rules fallback).
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.18.0';
import {
  buildFoodBook,
  buildRulesPlan,
  canUse,
  categoryLabel,
  cleanQuiz,
  FOOD_ROLES,
  foodName,
  fitPlan,
  FREQUENCIES,
  goalCategory,
  pickBaseline,
  planFoodIds,
  QUIZ_FOOD_GROUPS,
  quizGaps,
  swapInMeal,
  type ApprovedRowLike,
  type Diet,
  type FoodBook,
  type FoodRowLike,
  type GoalTypeKey,
  type PlanCategory,
  type PlanDay,
  type PlanTargets,
  type PlanValidation,
  type QuizAnswers,
} from '../_shared/meal-plan-core.ts';
import { ANSWER_SCHEMA, SYSTEM_PROMPT, type AgentAnswer } from './prompt.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');

const MODEL = 'claude-opus-5-5';
const RUNS_PER_DAY = 3;
/** Wall-clock budget for the AI attempts; the platform cuts requests off at 150 s. */
const AI_BUDGET_MS = 120_000;
/** A second attempt starts only with at least this much of the budget left. */
const RETRY_MIN_MS = 45_000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Admin = SupabaseClient;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Please sign in again.' }, 401);
    const userId = auth.user.id;

    const body = (await req.json().catch(() => ({}))) as { action?: string; quiz?: unknown };
    if (body.action === 'generate') return json(await generate(admin, userId, body.quiz));
    if (body.action === 'rescale') return json(await rescale(admin, userId));
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error('meal-plan failed', e);
    return json({ error: 'Something went wrong while making your plan. Please try again.' }, 500);
  }
});

// ---------- data ----------

interface Context {
  category: PlanCategory;
  targets: PlanTargets;
}

async function loadContext(admin: Admin, userId: string): Promise<Context> {
  const [goalRes, profileRes] = await Promise.all([
    admin
      .from('goals')
      .select('goal_type, rate_kg_per_week, daily_calorie_target, protein_g, carbs_g, fat_g')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle(),
    admin.from('profiles').select('sex').eq('id', userId).maybeSingle(),
  ]);
  if (goalRes.error) throw goalRes.error;
  if (profileRes.error) throw profileRes.error;
  const goal = goalRes.data as {
    goal_type: GoalTypeKey;
    rate_kg_per_week: number | string | null;
    daily_calorie_target: number | string | null;
    protein_g: number | string | null;
    carbs_g: number | string | null;
    fat_g: number | string | null;
  } | null;
  if (!goal || goal.daily_calorie_target == null) throw new HttpError(400, 'Set your goal first.');
  return {
    category: goalCategory(goal),
    targets: {
      kcal: Math.round(Number(goal.daily_calorie_target)),
      protein_g: Math.round(Number(goal.protein_g ?? 0)),
      carbs_g: Math.round(Number(goal.carbs_g ?? 0)),
      fat_g: Math.round(Number(goal.fat_g ?? 0)),
      floor_kcal: profileRes.data?.sex === 'male' ? 1500 : 1200,
    },
  };
}

interface Book {
  book: FoodBook;
  approvedIds: Set<string>;
  /** Public generic foods outside the approved list: the agent may use them only with a reason. */
  extraIds: string[];
}

async function loadBook(admin: Admin, alsoIds: string[] = []): Promise<Book> {
  const approvedRes = await admin
    .from('meal_plan_foods')
    .select('food_id, name_en, name_bg, role, vegetarian, is_treat, shopping_group, min_g, max_g, step_g, unit_g, unit_en, shop_by_count, tags');
  if (approvedRes.error) throw approvedRes.error;
  const approved = (approvedRes.data ?? []) as ApprovedRowLike[];
  const approvedIds = new Set(approved.map((a) => a.food_id));

  const cols = 'id, name, energy_kcal_100g, protein_100g, carbs_100g, fat_100g';
  const [foodsRes, extrasRes] = await Promise.all([
    admin.from('foods').select(cols).in('id', [...new Set([...approvedIds, ...alsoIds])]),
    admin.from('foods').select(cols).eq('is_generic', true).eq('is_public', true).order('name'),
  ]);
  if (foodsRes.error) throw foodsRes.error;
  if (extrasRes.error) throw extrasRes.error;
  const rows = new Map<string, FoodRowLike>();
  for (const r of [...(foodsRes.data ?? []), ...(extrasRes.data ?? [])] as FoodRowLike[]) rows.set(r.id, r);
  const extraIds = ((extrasRes.data ?? []) as FoodRowLike[]).map((r) => r.id).filter((id) => !approvedIds.has(id));
  return { book: buildFoodBook([...rows.values()], approved), approvedIds, extraIds };
}

interface Baseline {
  id: string;
  category: PlanCategory;
  diet: Diet;
  days: PlanDay[];
}

/** The newest approved baseline for the category and diet, or its stand-in (pickBaseline, owner 2026-12-09). */
async function loadBaseline(admin: Admin, category: PlanCategory, diet: Diet): Promise<Baseline | null> {
  const { data, error } = await admin
    .from('meal_plan_baselines')
    .select('id, category, diet, days')
    .eq('status', 'approved')
    .order('version', { ascending: false });
  if (error) throw error;
  return pickBaseline((data ?? []) as Baseline[], category, diet);
}

interface StoredPlan {
  id: string;
  user_id: string;
  baseline_id: string;
  category: PlanCategory;
  diet: string;
  targets: PlanTargets;
  plan: { days: PlanDay[]; source_days?: PlanDay[] };
  source: 'agent' | 'fallback';
  validation: PlanValidation;
  notes: string[];
}

/** Retires the active plan and inserts the new one; puts the old one back if the insert fails. */
async function storePlan(admin: Admin, row: Omit<StoredPlan, 'id'>): Promise<StoredPlan> {
  const { data: old, error: oldError } = await admin
    .from('user_meal_plans')
    .select('id')
    .eq('user_id', row.user_id)
    .eq('is_active', true)
    .maybeSingle();
  if (oldError) throw oldError;
  if (old) {
    const { error } = await admin.from('user_meal_plans').update({ is_active: false }).eq('id', old.id);
    if (error) throw error;
  }
  const { data, error } = await admin.from('user_meal_plans').insert({ ...row, is_active: true }).select().single();
  if (error) {
    if (old) await admin.from('user_meal_plans').update({ is_active: true }).eq('id', old.id);
    throw error;
  }
  return data as StoredPlan;
}

// ---------- generate ----------

async function generate(admin: Admin, userId: string, rawQuiz: unknown) {
  const { book, approvedIds, extraIds } = await loadBook(admin);
  const quiz = cleanQuiz(rawQuiz, approvedIds);
  if (!quiz) throw new HttpError(400, 'The quiz answers are incomplete.');
  const { error: quizError } = await admin.from('meal_plan_quiz').upsert({ user_id: userId, ...quiz });
  if (quizError) throw quizError;

  const { category, targets } = await loadContext(admin, userId);
  const baseline = await loadBaseline(admin, category, quiz.diet);
  if (!baseline) return { status: 'unsupported', reason: 'baseline', category, diet: quiz.diet };

  // The baseline (with a vegetarian's meat and fish swapped) must fit these targets before anything is spent on the
  // agent: a heavy user's protein target at the kcal floor can be out of reach.
  const pre = buildRulesPlan({ book, days: baseline.days, targets, disliked: new Set(), goTo: new Set(), diet: quiz.diet, category });
  if (!pre.ok) return unsupportedTargets(category, targets);

  // Runs that ended without a plan don't count (owner, 2026-12-09); one in progress does.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: countError } = await admin
    .from('meal_plan_runs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since)
    .neq('outcome', 'error');
  if (countError) throw countError;
  if ((count ?? 0) >= RUNS_PER_DAY) throw new HttpError(429, `You can make ${RUNS_PER_DAY} plans a day. Try again tomorrow.`);
  const { data: run, error: runError } = await admin.from('meal_plan_runs').insert({ user_id: userId }).select('id').single();
  if (runError) throw runError;
  const endRun = (outcome: 'agent' | 'fallback' | 'error', detail: string) =>
    admin.from('meal_plan_runs').update({ outcome, detail: detail ? detail.slice(0, 1000) : null }).eq('id', run.id);

  try {
    const disliked = new Set(quiz.disliked_foods);
    const goTo = new Set(quiz.go_to_foods);
    const gaps = quizGaps(quiz.food_groups, quiz.diet);
    let result: { source: 'agent' | 'fallback'; days: PlanDay[]; sourceDays: PlanDay[]; validation: PlanValidation; notes: string[] } | null =
      null;
    let detail = '';

    if (ANTHROPIC_API_KEY) {
      try {
        const agent = await runAgent({ book, approvedIds, extraIds, quiz, category, targets, scaledBase: pre.days });
        // The vegetarian swaps were made by rules before the agent saw the week.
        if (agent.ok) result = { source: 'agent', ...agent.plan, notes: [...pre.notes, ...agent.plan.notes].slice(0, 6) };
        else detail = agent.detail;
      } catch (e) {
        detail = e instanceof Error ? e.message : String(e);
        console.error('meal-plan agent failed', detail);
      }
    } else {
      detail = 'ANTHROPIC_API_KEY is not set';
    }

    if (!result) {
      const rules = buildRulesPlan({ book, days: baseline.days, targets, disliked, goTo, gaps, diet: quiz.diet, category });
      if (rules.ok) {
        result = { source: 'fallback', days: rules.days, sourceDays: rules.sourceDays, validation: rules.validation, notes: rules.notes };
      } else {
        detail = `${detail} | fallback: ${rules.validation.errors.slice(0, 3).join(' ')}`;
      }
    }

    if (!result) {
      await endRun('error', detail);
      return { status: 'failed', error: "We couldn't build a plan that fits your answers. Try fewer disliked foods." };
    }

    const plan = await storePlan(admin, {
      user_id: userId,
      baseline_id: baseline.id,
      category,
      diet: quiz.diet,
      targets,
      plan: { days: result.days, source_days: result.sourceDays },
      source: result.source,
      validation: result.validation,
      notes: result.notes,
    });
    await endRun(result.source, detail);
    return { status: 'ok', plan };
  } catch (e) {
    await endRun('error', e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** Targets the baseline can't be fitted to: too high, or too much protein for the kcal. */
function unsupportedTargets(category: PlanCategory, targets: PlanTargets) {
  return { status: 'unsupported', reason: 'targets', category, kcal: targets.kcal, protein_g: targets.protein_g };
}

// ---------- the agent ----------

const ROLE_ORDER = new Map(FOOD_ROLES.map((r, i) => [r, i]));
const CATEGORY_NOTE: Record<PlanCategory, string> = {
  weight_loss: 'calorie deficit; no treats; no olive oil',
  maintenance: 'maintenance calories; no treats; olive oil only measured on salads',
  lean_bulk: 'small surplus (about +275 kcal); no treats; olive oil only measured on salads',
  dirty_bulk: 'surplus (about +550 kcal); treats allowed up to a fifth of the day; olive oil only measured on salads',
};

/** Short codes for foods (A01… approved, X01… extras), in a fixed order so the list text stays cacheable. */
function foodCodes(book: FoodBook, approvedIds: Set<string>, extraIds: string[]) {
  const approved = [...approvedIds]
    .filter((id) => book.has(id))
    .sort((a, b) => {
      const fa = book.get(a)!.approved!;
      const fb = book.get(b)!.approved!;
      return (ROLE_ORDER.get(fa.role)! - ROLE_ORDER.get(fb.role)!) || fa.nameEn.localeCompare(fb.nameEn);
    });
  const pad = (n: number) => String(n).padStart(2, '0');
  const idToCode = new Map<string, string>();
  approved.forEach((id, i) => idToCode.set(id, `A${pad(i + 1)}`));
  extraIds.filter((id) => book.has(id)).forEach((id, i) => idToCode.set(id, `X${pad(i + 1)}`));
  const codeToId = new Map([...idToCode].map(([id, code]) => [code, id]));
  return { idToCode, codeToId, approved };
}

function foodListText(book: FoodBook, approved: string[], extraIds: string[], idToCode: Map<string, string>): string {
  const per100 = (id: string) => {
    const f = book.get(id)!;
    return `${Math.round(f.kcal)} kcal, P ${f.protein}, C ${f.carbs}, F ${f.fat}`;
  };
  const lines = ['Approved foods (code | name | role | per 100 g | tags | diet):'];
  for (const id of approved) {
    const a = book.get(id)!.approved!;
    const tags = a.tags.length ? a.tags.join(', ') : '-';
    lines.push(`${idToCode.get(id)} | ${a.nameEn} | ${a.role} | ${per100(id)} | ${tags} | ${a.vegetarian ? 'vegetarian' : 'meat or fish'}`);
  }
  lines.push('', 'Extra foods, only with reason_not_approved (code | name | per 100 g):');
  const extras = extraIds.filter((id) => idToCode.has(id));
  if (!extras.length) lines.push('(none)');
  for (const id of extras) lines.push(`${idToCode.get(id)} | ${book.get(id)!.name} | ${per100(id)}`);
  return lines.join('\n');
}

function userMessage(input: {
  book: FoodBook;
  idToCode: Map<string, string>;
  quiz: QuizAnswers;
  category: PlanCategory;
  targets: PlanTargets;
  days: PlanDay[];
}): string {
  const { book, idToCode, quiz, category, targets, days } = input;
  const named = (ids: string[]) => (ids.length ? ids.map((id) => `${idToCode.get(id)} ${foodName(book, id)}`).join('; ') : 'none');
  const groups = QUIZ_FOOD_GROUPS.filter((g) => quiz.food_groups[g.key] && !(g.omnivoreOnly && quiz.diet === 'vegetarian')).map(
    (g) => `${g.label}: ${FREQUENCIES.find((f) => f.key === quiz.food_groups[g.key])?.label.toLowerCase()}`,
  );
  const lines = [
    'Person',
    `- Category: ${categoryLabel(category).toLowerCase()} (${CATEGORY_NOTE[category]})`,
    `- Diet: ${quiz.diet}`,
    `- Daily targets (code scales the portions to these): ${targets.kcal} kcal, protein ${targets.protein_g} g, fat ${targets.fat_g} g, carbs ${targets.carbs_g} g`,
    `- Disliked or absent foods: ${named(quiz.disliked_foods)}`,
    `- Go-to foods: ${named(quiz.go_to_foods)}`,
    `- How often they eat these food groups: ${groups.length ? groups.join('; ') : 'not answered'}`,
    '',
    'Baseline week, already scaled to the targets (code name grams [role]):',
  ];
  for (const d of days) {
    lines.push(`Day ${d.day}`);
    for (const m of d.meals) {
      const items = m.items
        .map((it) => `${idToCode.get(it.food_id) ?? '?'} ${foodName(book, it.food_id)} ${it.grams} g [${it.role}]`)
        .join('; ');
      lines.push(`- ${m.meal}: ${m.name.en} = ${items}`);
    }
  }
  lines.push('', 'Answer with the swaps, renamed meals and notes for this person.');
  return lines.join('\n');
}

interface Applied {
  days: PlanDay[];
  errors: string[];
  notes: string[];
}

function applyAnswer(input: {
  book: FoodBook;
  base: PlanDay[];
  answer: AgentAnswer;
  codeToId: Map<string, string>;
  approvedIds: Set<string>;
  quiz: QuizAnswers;
  category: PlanCategory;
}): Applied {
  const { book, answer, codeToId, approvedIds, quiz, category } = input;
  const days: PlanDay[] = structuredClone(input.base);
  const errors: string[] = [];
  answer.swaps.forEach((s, i) => {
    const at = `Swap ${i + 1} (day ${s.day} ${s.meal}, ${s.replace} → ${s.with})`;
    const meal = days.find((d) => d.day === s.day)?.meals.find((m) => m.meal === s.meal);
    if (!meal) return errors.push(`${at}: that day has no ${s.meal}.`);
    const fromId = codeToId.get(s.replace);
    const toId = codeToId.get(s.with);
    if (!fromId || !toId) return errors.push(`${at}: unknown food code.`);
    const idx = meal.items.findIndex((it) => it.food_id === fromId);
    if (idx < 0) return errors.push(`${at}: ${s.replace} is not in that meal.`);
    const item = meal.items[idx];
    if (book.get(fromId)?.approved?.tags.includes('cooking_fat')) return errors.push(`${at}: the cooking fat stays.`);
    const to = book.get(toId)!;
    let reason: string | null = null;
    if (approvedIds.has(toId)) {
      if (to.approved!.role !== item.role) return errors.push(`${at}: ${s.with} is a ${to.approved!.role}, not a ${item.role}.`);
      if (!canUse(to, item.role, quiz.diet, category)) return errors.push(`${at}: ${s.with} isn't allowed in this plan.`);
    } else {
      reason = s.reason_not_approved?.trim() || null;
      if (!reason) return errors.push(`${at}: ${s.with} is not on the approved list, so it needs reason_not_approved.`);
    }
    swapInMeal(book, meal, idx, toId, reason);
  });
  for (const r of answer.renamed_meals) {
    const meal = days.find((d) => d.day === r.day)?.meals.find((m) => m.meal === r.meal);
    const name = r.name.trim().slice(0, 80);
    if (meal && name) meal.name = { en: name, bg: null };
  }
  const notes = answer.notes.map((n) => n.trim()).filter(Boolean).slice(0, 5);
  return { days, errors, notes };
}

async function runAgent(input: {
  book: FoodBook;
  approvedIds: Set<string>;
  extraIds: string[];
  quiz: QuizAnswers;
  category: PlanCategory;
  targets: PlanTargets;
  scaledBase: PlanDay[];
}): Promise<
  | { ok: true; plan: { days: PlanDay[]; sourceDays: PlanDay[]; validation: PlanValidation; notes: string[] } }
  | { ok: false; detail: string }
> {
  const { book, approvedIds, extraIds, quiz, category, targets, scaledBase } = input;
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY, maxRetries: 1 });
  const { idToCode, codeToId, approved } = foodCodes(book, approvedIds, extraIds);
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: 'text', text: SYSTEM_PROMPT },
    { type: 'text', text: foodListText(book, approved, extraIds, idToCode), cache_control: { type: 'ephemeral' } },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: userMessage({ book, idToCode, quiz, category, targets, days: scaledBase }) },
  ];
  const disliked = new Set(quiz.disliked_foods);
  const goTo = new Set(quiz.go_to_foods);
  const gaps = quizGaps(quiz.food_groups, quiz.diet);
  const started = Date.now();
  let detail = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = AI_BUDGET_MS - (Date.now() - started);
    if (attempt > 1 && left < RETRY_MIN_MS) break;
    const response = await client.beta.messages.create(
      {
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
        system,
        messages,
      },
      { timeout: left },
    );
    const u = response.usage;
    console.log(
      `meal-plan attempt ${attempt}: ${response.model} stop=${response.stop_reason} in=${u.input_tokens} cache_read=${u.cache_read_input_tokens ?? 0} out=${u.output_tokens} ${Date.now() - started} ms`,
    );
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
      return { ok: false, detail: `agent stopped: ${response.stop_reason}` };
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    let answer: AgentAnswer;
    try {
      answer = JSON.parse(text) as AgentAnswer;
      if (!Array.isArray(answer.swaps) || !Array.isArray(answer.renamed_meals) || !Array.isArray(answer.notes)) throw new Error('shape');
    } catch {
      return { ok: false, detail: 'agent answer was not valid JSON' };
    }

    const applied = applyAnswer({ book, base: scaledBase, answer, codeToId, approvedIds, quiz, category });
    // Code closes the gaps the agent's week still has after fitting (a dropped snack can take the nuts with it).
    const fitted = fitPlan({ book, days: applied.days, targets, category, diet: quiz.diet, disliked, goTo, gaps });
    const errors = [...applied.errors, ...fitted.validation.errors];
    if (!errors.length) {
      return { ok: true, plan: { days: fitted.days, sourceDays: fitted.sourceDays, validation: fitted.validation, notes: applied.notes } };
    }
    detail = `attempt ${attempt}: ${errors.slice(0, 3).join(' ')}`;
    messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
    messages.push({
      role: 'user',
      content: `Your swaps didn't pass the checks (after code scaled the portions):\n- ${errors
        .slice(0, 20)
        .join('\n- ')}\nAnswer again in full (every swap, rename and note for the whole week), fixing these.`,
    });
  }
  return { ok: false, detail };
}

// ---------- rescale ----------

async function rescale(admin: Admin, userId: string) {
  const { data, error } = await admin.from('user_meal_plans').select('*').eq('user_id', userId).eq('is_active', true).maybeSingle();
  if (error) throw error;
  const current = data as StoredPlan | null;
  if (!current) return { status: 'none' };

  const { category, targets } = await loadContext(admin, userId);
  if (category !== current.category) return { status: 'category_changed', category };
  const same = (['kcal', 'protein_g', 'carbs_g', 'fat_g', 'floor_kcal'] as const).every((k) => current.targets[k] === targets[k]);
  if (same) return { status: 'ok', plan: current };

  const source = current.plan.source_days ?? current.plan.days;
  const { book } = await loadBook(admin, planFoodIds(source));
  const { data: quiz, error: quizError } = await admin
    .from('meal_plan_quiz')
    .select('disliked_foods, go_to_foods, food_groups')
    .eq('user_id', userId)
    .maybeSingle();
  if (quizError) throw quizError;
  const diet = current.diet as Diet;
  const fitted = fitPlan({
    book,
    days: source,
    targets,
    category,
    diet,
    disliked: new Set<string>((quiz?.disliked_foods as string[] | undefined) ?? []),
    goTo: new Set<string>((quiz?.go_to_foods as string[] | undefined) ?? []),
    gaps: quizGaps(quiz?.food_groups as Record<string, string> | undefined, diet),
  });
  if (!fitted.ok) return unsupportedTargets(category, targets);
  const { data: updated, error: updateError } = await admin
    .from('user_meal_plans')
    .update({ targets, plan: { days: fitted.days, source_days: fitted.sourceDays }, validation: fitted.validation })
    .eq('id', current.id)
    .select()
    .single();
  if (updateError) throw updateError;
  return { status: 'ok', plan: updated };
}
