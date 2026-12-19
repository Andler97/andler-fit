import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { todayLocalISO } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { cancelFastingNotifications } from '@/lib/notifications';
import { saveTextFile } from '@/lib/save-file';
import { supabase } from '@/lib/supabase';
import { cancelTipNotifications } from '@/lib/tips';

// GDPR: the user can download everything the app stores about them and delete their account (board, Open
// decisions: "GDPR consent + data export/delete (health data)", to do before any public launch). In-app deletion is
// also an App Store requirement for apps with sign-in.

/** A table with the user's rows: the column that names the user, and a stable order for paging. */
type Source = { key: string; table: string; owner: string; order: string; select?: string };

/**
 * Every table that holds the user's rows. Add new user tables here, or the export leaves them out (deleting the
 * account still covers them: every user table references auth.users ON DELETE CASCADE).
 */
const SOURCES: Source[] = [
  { key: 'profiles', table: 'profiles', owner: 'id', order: 'id' },
  { key: 'goals', table: 'goals', owner: 'user_id', order: 'id' },
  { key: 'weight_logs', table: 'weight_logs', owner: 'user_id', order: 'id' },
  { key: 'food_log_entries', table: 'food_log_entries', owner: 'user_id', order: 'id' },
  { key: 'food_favorites', table: 'food_favorites', owner: 'user_id', order: 'food_id', select: '*, foods(name, brand)' },
  { key: 'custom_foods', table: 'foods', owner: 'created_by', order: 'id' },
  { key: 'fasting_settings', table: 'fasting_settings', owner: 'user_id', order: 'user_id' },
  { key: 'fasting_logs', table: 'fasting_logs', owner: 'user_id', order: 'id' },
  { key: 'meal_plan_quiz', table: 'meal_plan_quiz', owner: 'user_id', order: 'user_id' },
  { key: 'user_meal_plans', table: 'user_meal_plans', owner: 'user_id', order: 'id' },
  { key: 'meal_plan_runs', table: 'meal_plan_runs', owner: 'user_id', order: 'id' },
  { key: 'push_tokens', table: 'push_tokens', owner: 'user_id', order: 'id' },
  { key: 'training_plans', table: 'training_plans', owner: 'user_id', order: 'user_id' },
  { key: 'workout_sessions', table: 'workout_sessions', owner: 'user_id', order: 'id' },
  { key: 'workout_sets', table: 'workout_sets', owner: 'user_id', order: 'id', select: '*, exercises(slug, name)' },
];

/** Supabase answers at most 1,000 rows a request; a year of diary entries can be more. */
const PAGE = 1000;

async function fetchAll(src: Source, uid: string): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(src.table)
      .select(src.select ?? '*')
      .eq(src.owner, uid)
      .order(src.order)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not read your ${src.key.replace(/_/g, ' ')}: ${errorMessage(error)}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * Collects the user's rows from every table into one JSON file and hands it over (share sheet on the phone, a
 * download on web). Resolves with the number of records.
 */
export async function exportMyData(session: Session): Promise<number> {
  const uid = session.user.id;
  const tables = await Promise.all(SOURCES.map((s) => fetchAll(s, uid)));
  const doc = {
    app: 'andler-fit',
    format: 1,
    exported_at: new Date().toISOString(),
    account: {
      id: uid,
      email: session.user.email ?? null,
      sign_in: session.user.app_metadata?.provider ?? null,
      created_at: session.user.created_at,
    },
    data: Object.fromEntries(SOURCES.map((s, i) => [s.key, tables[i]])),
  };
  await saveTextFile(`andler-fit-data-${todayLocalISO()}.json`, JSON.stringify(doc, null, 2), 'application/json');
  return tables.reduce((n, rows) => n + rows.length, 0);
}

/** Sent with the request, as the function requires. */
const DELETE_CONFIRM = 'delete my account';

/**
 * Deletes the account and everything in it (the `delete-account` edge function), then clears what this device
 * keeps for the user (fasting reminders, daily tips, shopping-list ticks) and signs out, which sends the app to
 * sign-in.
 */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: DELETE_CONFIRM } });
  if (error) {
    // FunctionsHttpError carries the Response; the function puts its reason in `{ error }`.
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      const j = await ctx.json().catch(() => null);
      if (j?.error) throw new Error(String(j.error));
    }
    throw new Error(errorMessage(error, 'Could not reach the server. Your account was not deleted.'));
  }
  await cancelFastingNotifications().catch(() => undefined);
  await cancelTipNotifications().catch(() => undefined);
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('andlerfit:'))).catch(() => undefined);
  // The user is gone on the server, so only the local session is left to clear.
  await supabase.auth.signOut({ scope: 'local' });
}
