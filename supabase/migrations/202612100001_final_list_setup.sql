-- The Final List 2026: database foundation
-- Run this in Supabase SQL Editor for the existing Cubbon Movie Club project.
-- This creates a separate December log table and private member Top 10 data.
-- It does not alter or delete the November table.

create extension if not exists pgcrypto;

-- Clone the November log table's columns/defaults/indexes so December entries
-- retain the same shape, while remaining fully separate.
create table if not exists public.movie_logs_december
  (like public.movie_logs_november including all);

alter table public.movie_logs_december enable row level security;

grant select on public.movie_logs_december to anon, authenticated;
drop policy if exists "December logs are publicly readable" on public.movie_logs_december;
create policy "December logs are publicly readable"
  on public.movie_logs_december for select
  to anon, authenticated
  using (true);

-- Member registry. display_name is the exact existing movie-log member name.
create table if not exists public.club_members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  username text unique,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists club_members_display_name_ci
  on public.club_members (lower(trim(display_name)));

-- Seed known members from November logs. The admin can add members who did not log in November.
-- Existing log history is untouched.
do $$
declare
  source_table record;
begin
  -- Discover every public movie_logs_* table that has a name column.
  -- This includes members from earlier months even if they were inactive in November.
  for source_table in
    select distinct c.table_name
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name like 'movie_logs_%'
      and c.column_name = 'name'
  loop
    execute format(
      'insert into public.club_members (display_name)
       select distinct trim(name)
       from public.%I
       where name is not null and trim(name) <> ''''
       on conflict do nothing',
      source_table.table_name
    );
  end loop;
end;
$$;

create table if not exists public.club_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.top10_lists (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.club_members(id) on delete cascade,
  is_published boolean not null default false,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.top10_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.top10_lists(id) on delete cascade,
  position integer not null check (position between 1 and 10),
  movie_title text not null,
  imdb_url text,
  imdb_id text,
  poster_url text,
  source_log_id text,
  created_at timestamptz not null default now(),
  unique (list_id, position)
);

create table if not exists public.club_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.club_settings (setting_key, setting_value)
values ('top10_deadline', '{"deadline":"2027-01-10T23:59:59+05:30"}'::jsonb)
on conflict (setting_key) do nothing;

-- Security-definer helpers avoid recursive RLS checks on club_admins.
create or replace function public.is_club_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.club_admins
    where user_id = auth.uid()
  );
$$;

create or replace function public.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.club_members
  where auth_user_id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.top10_submission_open()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (setting_value->>'deadline')::timestamptz > now()
     from public.club_settings where setting_key = 'top10_deadline'),
    false
  );
$$;

alter table public.club_members enable row level security;
alter table public.club_admins enable row level security;
alter table public.top10_lists enable row level security;
alter table public.top10_items enable row level security;
alter table public.club_settings enable row level security;

-- Member names can be shown publicly, but account mappings remain private.
revoke all on public.club_members from anon, authenticated;
grant select (id, display_name, is_active) on public.club_members to anon, authenticated;
drop policy if exists "Active member names are public" on public.club_members;
create policy "Active member names are public"
  on public.club_members for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Admins manage member accounts" on public.club_members;
create policy "Admins manage member accounts"
  on public.club_members for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

drop policy if exists "Admins manage admin roster" on public.club_admins;
create policy "Admins manage admin roster"
  on public.club_admins for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

-- Published lists are visible to everyone; a member can see their own draft.
grant select on public.top10_lists to anon, authenticated;
grant insert, update, delete on public.top10_lists to authenticated;
drop policy if exists "Published lists or own list are readable" on public.top10_lists;
create policy "Published lists or own list are readable"
  on public.top10_lists for select
  to anon, authenticated
  using (
    is_published = true
    or member_id = public.current_member_id()
    or public.is_club_admin()
  );

drop policy if exists "Members create their own list before deadline" on public.top10_lists;
create policy "Members create their own list before deadline"
  on public.top10_lists for insert
  to authenticated
  with check (
    member_id = public.current_member_id()
    and public.top10_submission_open()
  );

drop policy if exists "Members update their own list before deadline" on public.top10_lists;
create policy "Members update their own list before deadline"
  on public.top10_lists for update
  to authenticated
  using (
    (member_id = public.current_member_id() and public.top10_submission_open())
    or public.is_club_admin()
  )
  with check (
    (member_id = public.current_member_id() and public.top10_submission_open())
    or public.is_club_admin()
  );

drop policy if exists "Admins delete lists" on public.top10_lists;
create policy "Admins delete lists"
  on public.top10_lists for delete
  to authenticated
  using (public.is_club_admin());

grant select on public.top10_items to anon, authenticated;
grant insert, update, delete on public.top10_items to authenticated;
drop policy if exists "Items readable with visible list" on public.top10_items;
create policy "Items readable with visible list"
  on public.top10_items for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.top10_lists l
      where l.id = list_id
        and (l.is_published = true
          or l.member_id = public.current_member_id()
          or public.is_club_admin())
    )
  );

drop policy if exists "Members manage own items before deadline" on public.top10_items;
create policy "Members manage own items before deadline"
  on public.top10_items for all
  to authenticated
  using (
    exists (
      select 1 from public.top10_lists l
      where l.id = list_id
        and ((l.member_id = public.current_member_id() and public.top10_submission_open())
          or public.is_club_admin())
    )
  )
  with check (
    exists (
      select 1 from public.top10_lists l
      where l.id = list_id
        and ((l.member_id = public.current_member_id() and public.top10_submission_open())
          or public.is_club_admin())
    )
  );

-- Only admins can read or change configuration such as the deadline.
drop policy if exists "Admins manage club settings" on public.club_settings;
create policy "Admins manage club settings"
  on public.club_settings for all
  to authenticated
  using (public.is_club_admin())
  with check (public.is_club_admin());

-- The app will use these functions through authenticated Supabase sessions.
revoke all on function public.is_club_admin() from public, anon;
revoke all on function public.current_member_id() from public, anon;
revoke all on function public.top10_submission_open() from public, anon;
grant execute on function public.is_club_admin() to authenticated;
grant execute on function public.current_member_id() to authenticated;
grant execute on function public.top10_submission_open() to authenticated;
