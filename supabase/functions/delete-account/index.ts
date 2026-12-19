// Deletes the signed-in user's account (GDPR erasure; the App Store also asks for in-app deletion).
//
// POST { confirm: 'delete my account' } with the user's JWT. The user comes from the JWT only. Every user table
// references auth.users with ON DELETE CASCADE, so deleting the auth user removes the profile, goals, weigh-ins,
// diary, favorites, fasting, meal plans and push tokens with it. The one exception is foods.created_by (ON DELETE
// SET NULL, so shared rows survive): the user's private custom foods are deleted first.
//
// Answers { deleted: true }, or { error } with 400 / 401 / 405 / 500.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
/** The client sends this phrase, so a stray call without it can't delete anything. */
const CONFIRM = 'delete my account';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Please sign in again.' }, 401);
    const userId = auth.user.id;

    const body = (await req.json().catch(() => ({}))) as { confirm?: unknown };
    if (body.confirm !== CONFIRM) return json({ error: 'Confirm the deletion to continue.' }, 400);

    const foods = await admin.from('foods').delete().eq('created_by', userId).eq('is_public', false);
    if (foods.error) throw foods.error;
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw error;
    console.log('delete-account: deleted', userId);
    return json({ deleted: true });
  } catch (e) {
    console.error('delete-account failed', e);
    return json({ error: 'Your account could not be deleted. Please try again.' }, 500);
  }
});
