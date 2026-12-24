import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  let serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const secretKeysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (!serviceRoleKey && secretKeysJson) {
    try {
      const secretKeys = JSON.parse(secretKeysJson);
      serviceRoleKey = secretKeys.default || Object.values(secretKeys)[0] as string;
    } catch {
      // Fall through to the configuration error below.
    }
  }
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'The function is missing its server-side Supabase configuration.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in as an administrator first.' }, 401);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await adminClient.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Your session is invalid or has expired.' }, 401);

  const { data: adminRow, error: adminError } = await adminClient
    .from('club_admins')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (adminError || !adminRow) return json({ error: 'Administrator access is required.' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be valid JSON.' }, 400);
  }

  if (body.action === 'list') {
    const { data: members, error } = await adminClient
      .from('club_members')
      .select('id, display_name, username, is_active, auth_user_id')
      .order('display_name', { ascending: true });
    if (error) return json({ error: error.message }, 400);
    return json({
      members: (members || []).map((member) => ({
        id: member.id,
        display_name: member.display_name,
        username: member.username,
        is_active: member.is_active,
        has_account: Boolean(member.auth_user_id),
      })),
    });
  }

  if (body.action === 'add_member') {
    const displayName = String(body.display_name || '').trim();
    if (!displayName || displayName.length > 80) return json({ error: 'Enter a member name of 1–80 characters.' }, 400);
    const { data: existing } = await adminClient.from('club_members').select('id').ilike('display_name', displayName).maybeSingle();
    if (existing) return json({ error: 'A member with that name already exists.' }, 409);
    const { data: createdMember, error } = await adminClient.from('club_members')
      .insert({ display_name: displayName, is_active: true }).select('id, display_name, username, is_active, auth_user_id').single();
    if (error) return json({ error: error.message }, 400);
    return json({ success: true, member: { id: createdMember.id, display_name: createdMember.display_name, username: createdMember.username, is_active: createdMember.is_active, has_account: false } });
  }

  if (body.action === 'delete_account') {
    const memberId = String(body.member_id || '');
    if (!memberId) return json({ error: 'Member ID is required.' }, 400);
    const { data: member, error: memberError } = await adminClient.from('club_members')
      .select('id, display_name, auth_user_id').eq('id', memberId).maybeSingle();
    if (memberError || !member) return json({ error: 'That member was not found.' }, 404);
    if (!member.auth_user_id) return json({ error: 'This member does not have a login account.' }, 409);
    const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(member.auth_user_id);
    if (authDeleteError) return json({ error: 'Could not remove the member login: ' + authDeleteError.message }, 400);

    // Removing a login also removes that member's Top 10 submission and its films.
    // The club_members row and historical movie logs are deliberately retained.
    const { error: listDeleteError } = await adminClient.from('top10_lists').delete().eq('member_id', memberId);
    if (listDeleteError) {
      return json({ error: 'The login was removed, but the Top 10 list could not be deleted: ' + listDeleteError.message }, 500);
    }

    const { error: updateError } = await adminClient.from('club_members')
      .update({ username: null, auth_user_id: null }).eq('id', memberId);
    if (updateError) return json({ error: 'The login and Top 10 list were removed, but the member record could not be updated: ' + updateError.message }, 500);
    return json({ success: true, deleted_account_for: member.display_name, deleted_top10_list: true });
  }

  if (body.action === 'delete_member') {
    const memberId = String(body.member_id || '');
    if (!memberId) return json({ error: 'Member ID is required.' }, 400);
    const { data: member, error: memberError } = await adminClient.from('club_members')
      .select('id, display_name, auth_user_id').eq('id', memberId).maybeSingle();
    if (memberError || !member) return json({ error: 'That member was not found.' }, 404);
    if (member.auth_user_id) {
      const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(member.auth_user_id);
      if (authDeleteError) return json({ error: 'Could not remove the member login: ' + authDeleteError.message }, 400);
    }
    const { error } = await adminClient.from('club_members').delete().eq('id', memberId);
    if (error) return json({ error: error.message }, 400);
    return json({ success: true, deleted_member: member.display_name });
  }

  if (body.action !== 'create') return json({ error: 'Unknown action.' }, 400);

  const memberId = String(body.member_id || '');
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!memberId || !/^[a-z0-9._-]{3,30}$/.test(username)) {
    return json({ error: 'Choose a username with 3–30 letters, numbers, dots, underscores or hyphens.' }, 400);
  }
  if (password.length < 8 || password.length > 72) {
    return json({ error: 'Temporary password must be between 8 and 72 characters.' }, 400);
  }

  const { data: member, error: memberError } = await adminClient
    .from('club_members')
    .select('id, display_name, auth_user_id')
    .eq('id', memberId)
    .maybeSingle();

  if (memberError || !member) return json({ error: 'That member was not found.' }, 404);
  if (member.auth_user_id) return json({ error: 'This member already has an account.' }, 409);

  const { data: usernameMatch, error: usernameError } = await adminClient
    .from('club_members')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (usernameError) return json({ error: usernameError.message }, 400);
  if (usernameMatch && usernameMatch.id !== memberId) return json({ error: 'That username is already in use.' }, 409);

  // Supabase Auth requires an email identifier. Generate a deterministic internal
  // address so members can use username + password without owning an email account.
  const internalEmail = `${username}@members.cubbon-movie-club.invalid`;
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: { club_member_id: memberId, username },
  });
  if (createError || !created.user) return json({ error: createError?.message || 'Could not create the authentication user.' }, 400);

  const { error: updateError } = await adminClient
    .from('club_members')
    .update({ username, auth_user_id: created.user.id })
    .eq('id', memberId);

  if (updateError) {
    await adminClient.auth.admin.deleteUser(created.user.id);
    return json({ error: 'The login was created but could not be linked to the member record: ' + updateError.message }, 500);
  }

  return json({
    success: true,
    member: { id: member.id, display_name: member.display_name, username },
  });
});
