-- The Final List 2026: allow members to publish partial lists and revise them until the deadline.
-- Run this migration in the Supabase SQL Editor after the earlier Final List migrations.

insert into public.club_settings (setting_key, setting_value, updated_at)
values ('top10_deadline', '{"deadline":"2027-01-10T23:59:59+05:30"}'::jsonb, now())
on conflict (setting_key) do update
set setting_value = jsonb_set(
  coalesce(public.club_settings.setting_value, '{}'::jsonb),
  '{deadline}',
  to_jsonb('2027-01-10T23:59:59+05:30'::text),
  true
),
updated_at = now();

create or replace function public.submit_top10_list(p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member_id uuid;
  v_list_id uuid;
  v_item_count integer;
begin
  v_member_id := public.current_member_id();

  if auth.uid() is null or v_member_id is null then
    raise exception 'An active member login is required.';
  end if;

  if not public.top10_submission_open() then
    raise exception 'The Top 10 submission deadline has passed.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'The submission must contain an array of films.';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 10 then
    raise exception 'Your list must contain between 1 and 10 films.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as item(value)
    where jsonb_typeof(item.value) <> 'object'
       or nullif(trim(item.value->>'movie_title'), '') is null
  ) then
    raise exception 'Every film must have a title.';
  end if;

  if (
    select count(*)
    from (
      select lower(trim(item.value->>'imdb_id')) as imdb_id
      from jsonb_array_elements(p_items) as item(value)
      where nullif(trim(item.value->>'imdb_id'), '') is not null
      group by lower(trim(item.value->>'imdb_id'))
    ) duplicate_ids
  ) <> (
    select count(*)
    from jsonb_array_elements(p_items) as item(value)
    where nullif(trim(item.value->>'imdb_id'), '') is not null
  ) then
    raise exception 'A film cannot appear more than once in your list.';
  end if;

  insert into public.top10_lists (member_id, is_published, submitted_at, updated_at)
  values (v_member_id, true, now(), now())
  on conflict (member_id) do update
    set is_published = true,
        submitted_at = now(),
        updated_at = now()
  returning id into v_list_id;

  delete from public.top10_items
  where list_id = v_list_id;

  insert into public.top10_items (
    list_id, position, movie_title, imdb_url, imdb_id, poster_url, source_log_id
  )
  select
    v_list_id,
    item.ordinality::integer,
    trim(item.value->>'movie_title'),
    nullif(trim(item.value->>'imdb_url'), ''),
    nullif(trim(item.value->>'imdb_id'), ''),
    nullif(trim(item.value->>'poster_url'), ''),
    nullif(trim(item.value->>'source_log_id'), '')
  from jsonb_array_elements(p_items) with ordinality as item(value, ordinality)
  order by item.ordinality;

  return v_list_id;
end;
$$;

revoke all on function public.submit_top10_list(jsonb) from public, anon;
grant execute on function public.submit_top10_list(jsonb) to authenticated;
