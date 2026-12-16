-- Public visitors can read published Top 10 lists. The SELECT RLS policies
-- also evaluate current_member_id() to allow a signed-in member to read their
-- own unpublished list. Anonymous callers need EXECUTE permission too; with
-- auth.uid() = NULL this security-definer function returns NULL and does not
-- expose any member/account mapping.
revoke all on function public.current_member_id() from public;
grant execute on function public.current_member_id() to anon, authenticated;
