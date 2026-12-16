-- Keep public reads completely independent of member/admin identity helpers.
-- Anonymous visitors can see only published lists and their items. Authenticated
-- users retain access to published lists, their own drafts, and admin-visible data.

drop policy if exists "Published lists or own list are readable" on public.top10_lists;
drop policy if exists "Published lists are publicly readable" on public.top10_lists;
drop policy if exists "Members and admins can read lists" on public.top10_lists;

create policy "Published lists are publicly readable"
  on public.top10_lists
  for select
  to anon
  using (is_published = true);

create policy "Members and admins can read lists"
  on public.top10_lists
  for select
  to authenticated
  using (
    is_published = true
    or member_id = public.current_member_id()
    or public.is_club_admin()
  );

drop policy if exists "Items readable with visible list" on public.top10_items;
drop policy if exists "Items in published lists are publicly readable" on public.top10_items;
drop policy if exists "Members and admins can read list items" on public.top10_items;

create policy "Items in published lists are publicly readable"
  on public.top10_items
  for select
  to anon
  using (
    exists (
      select 1
      from public.top10_lists l
      where l.id = list_id
        and l.is_published = true
    )
  );

create policy "Members and admins can read list items"
  on public.top10_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.top10_lists l
      where l.id = list_id
        and (
          l.is_published = true
          or l.member_id = public.current_member_id()
          or public.is_club_admin()
        )
    )
  );

grant select on public.top10_lists to anon, authenticated;
grant select on public.top10_items to anon, authenticated;
