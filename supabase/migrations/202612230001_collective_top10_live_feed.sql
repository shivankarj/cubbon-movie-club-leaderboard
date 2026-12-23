-- The Final List 2026: extend deadline and enable live collective ranking updates.
-- Run this migration in the existing Supabase SQL Editor.

insert into public.club_settings (setting_key, setting_value, updated_at)
values ('top10_deadline', '{"deadline":"2027-01-31T23:59:59+05:30"}'::jsonb, now())
on conflict (setting_key) do update
set setting_value = jsonb_set(
  coalesce(public.club_settings.setting_value, '{}'::jsonb),
  '{deadline}',
  to_jsonb('2027-01-31T23:59:59+05:30'::text),
  true
),
updated_at = now();

-- Enable Postgres Changes for the two tables used by the live public feed.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'top10_lists'
    ) then
      alter publication supabase_realtime add table public.top10_lists;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'top10_items'
    ) then
      alter publication supabase_realtime add table public.top10_items;
    end if;
  end if;
end;
$$;
