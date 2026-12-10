import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const keysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (!key && keysJson) {
    try {
      const keys = JSON.parse(keysJson);
      key = keys.default || Object.values(keys)[0] as string;
    } catch { /* report configuration below */ }
  }
  if (!url || !key) return json({ error: 'Server-side Supabase configuration is missing.' }, 500);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\\s+/i, '');
  if (!token) return json({ error: 'Administrator sign-in is required.' }, 401);

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: 'Your session is invalid or expired.' }, 401);

  const { data: adminRow, error: adminError } = await admin
    .from('club_admins').select('user_id').eq('user_id', authData.user.id).maybeSingle();
  if (adminError || !adminRow) return json({ error: 'Administrator access is required.' }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }

  if (body.action === 'create') {
    const log = body.log as Record<string, unknown> | undefined;
    if (!log || typeof log.name !== 'string' || typeof log.movie !== 'string' || !log.name.trim() || !log.movie.trim()) {
      return json({ error: 'A member name and movie title are required.' }, 400);
    }
    const allowed = ['name','movie','genre','director','stars','rating','poster','date_logged','imdb','plot','review','watch_providers','points','bonuses','is_theatre','created_at'];
    const cleanLog: Record<string, unknown> = {};
    for (const field of allowed) if (field in log) cleanLog[field] = log[field];
    const { data, error } = await admin.from('movie_logs_december').insert(cleanLog).select().single();
    if (error) return json({ error: error.message }, 400);
    return json({ success: true, log: data });
  }

  if (body.action === 'delete') {
    const logId = body.log_id;
    if (typeof logId !== 'string' && typeof logId !== 'number') return json({ error: 'A valid log ID is required.' }, 400);
    const { error } = await admin.from('movie_logs_december').delete().eq('id', logId);
    if (error) return json({ error: error.message }, 400);
    return json({ success: true });
  }

  return json({ error: 'Unknown action.' }, 400);
});
