import { createClient } from '@supabase/supabase-js';

const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

function createAdminClient() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error('Missing server-side Supabase configuration.');
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function authorize(request, db) {
  const configuredEmail = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!configuredEmail) return { response: json({ error: 'Super admin access is not configured on the server.' }, 503) };

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return { response: json({ error: 'Sign in again to continue.' }, 401) };

  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return { response: json({ error: 'Your session is invalid or expired.' }, 401) };
  const user = data.user;
  const isConfirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
  if (!isConfirmed || user.email?.trim().toLowerCase() !== configuredEmail) {
    return { response: json({ error: 'You are not authorized to manage user data.' }, 403) };
  }
  return { user };
}

async function listUsers(db) {
  const users = [];
  for (let page = 1; ; page += 1) {
    if (page > 100) throw new Error('User list exceeded the supported page limit.');
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }

  const profiles = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from('profiles').select('id, full_name, username').order('id').range(offset, offset + 999);
    if (error) throw error;
    profiles.push(...data);
    if (data.length < 1000) break;
  }
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

  return users.map((user) => {
    const profile = profileById.get(user.id);
    return {
      id: user.id,
      email: user.email || '',
      fullName: profile?.full_name || user.user_metadata?.full_name || profile?.username || '',
      createdAt: user.created_at || '',
      providers: Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [],
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default async function handler(request) {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);

  try {
    const db = createAdminClient();
    const auth = await authorize(request, db);
    if (auth.response) return auth.response;

    if (request.method === 'GET') return json({ users: await listUsers(db) });

    let body;
    try { body = await request.json(); }
    catch { return json({ error: 'Invalid request body.' }, 400); }
    const userId = typeof body?.userId === 'string' ? body.userId : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
      return json({ error: 'Choose a valid user account.' }, 400);
    }
    const { data: targetResult, error: targetError } = await db.auth.admin.getUserById(userId);
    if (targetError || !targetResult.user) return json({ error: 'That user account could not be found.' }, 404);

    const { data: profile, error: profileError } = await db.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return json({ error: 'This account has no app profile to reset.' }, 409);

    const { data: subscriptionsRemoved, error: resetError } = await db.rpc('admin_reset_user_app_data', { target_user_id: userId });
    if (resetError) {
      if (resetError.code === 'PGRST202' || resetError.code === '42883') {
        return json({ error: 'Install the Supabase reset migration before using this action.' }, 503);
      }
      throw resetError;
    }
    return json({ subscriptionsRemoved: Number(subscriptionsRemoved) || 0 });
  } catch (error) {
    console.error('Super admin user request failed:', error.message || 'Unknown server error');
    return json({ error: 'The admin request could not be completed. Check the function logs for details.' }, 500);
  }
}
