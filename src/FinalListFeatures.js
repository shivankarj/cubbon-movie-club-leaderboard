import React, { useEffect, useMemo, useRef, useState } from 'react';
import authClient from './supabaseAuthClient';

const supabase = authClient;
const ink = '#252923', paper = '#F4F0E7', muted = '#77766E', accent = '#B64D36', line = '#D8D0C2';
// Final List member submissions remain open until 10 January 2027 at 11:59 pm IST.
const deadlineFallback = '2027-01-10T23:59:59+05:30';

function imdbIdFrom(value) {
  const match = String(value || '').match(/tt\d{7,10}/i);
  return match ? match[0].toLowerCase() : '';
}

export default function FinalListFeatures({ onOpenAdmin }) {
  const [session, setSession] = useState(null);
  const [member, setMember] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deadline, setDeadline] = useState(deadlineFallback);
  const [open, setOpen] = useState(false);
  const [decemberLogs, setDecemberLogs] = useState([]);
  const [items, setItems] = useState([]);
  const itemsTouched = useRef(false);
  const [listId, setListId] = useState(null);
  const [published, setPublished] = useState(false);
  const [manualImdb, setManualImdb] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualPoster, setManualPoster] = useState('');
  const [members, setMembers] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [busyMember, setBusyMember] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [rankings, setRankings] = useState([]);
  const [rankingDrafts, setRankingDrafts] = useState({});
  const [loadingRankings, setLoadingRankings] = useState(false);

  const submissionOpen = Date.now() < new Date(deadline).getTime();
  const selectedLogIds = useMemo(() => new Set(items.map(x => x.source_log_id).filter(Boolean)), [items]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setSession(data.session); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    supabase.from('club_settings').select('setting_value').eq('setting_key', 'top10_deadline').maybeSingle()
      .then(({ data }) => { if (data?.setting_value?.deadline) setDeadline(data.setting_value.deadline); });
  }, []);

  useEffect(() => {
    if (!session) {
      setMember(null); setIsAdmin(false); setItems([]); itemsTouched.current = false; setListId(null);
      return;
    }
    let alive = true;
    (async () => {
      const [{ data: memberId }, { data: adminFlag }] = await Promise.all([
        supabase.rpc('current_member_id'), supabase.rpc('is_club_admin')
      ]);
      if (!alive) return;
      setIsAdmin(Boolean(adminFlag));
      if (!memberId) {
        setMember(null);
        if (!adminFlag) setError('This login is not linked to an active club member. Please contact the administrator.');
        return;
      }
      const { data: memberRow, error: memberError } = await supabase.from('club_members')
        .select('id, display_name, is_active').eq('id', memberId).maybeSingle();
      if (!alive) return;
      if (memberError || !memberRow) { setError(memberError?.message || 'Could not load your member profile.'); return; }
      setMember(memberRow);
      setError('');
      await loadMemberWorkspace(memberId, memberRow.display_name, alive);
    })();
    return () => { alive = false; };
  }, [session]);

  async function loadMemberWorkspace(memberId, memberName, alive = true) {
    setBusy(true);
    const [{ data: logs, error: logsError }, { data: list, error: listError }] = await Promise.all([
      supabase.from('movie_logs_december').select('*').eq('name', memberName).order('created_at', { ascending: true }),
      supabase.from('top10_lists').select('id, is_published').eq('member_id', memberId).maybeSingle()
    ]);
    if (!alive) return;
    if (logsError) setError('Could not load December films: ' + logsError.message);
    else setDecemberLogs(logs || []);
    if (listError) setError('Could not load your Top 10: ' + listError.message);
    if (list?.id) {
      setListId(list.id); setPublished(Boolean(list.is_published));
      const { data: saved, error: itemsError } = await supabase.from('top10_items').select('*').eq('list_id', list.id).order('position');
      if (!alive) return;
      if (itemsError) setError('Could not load your saved list: ' + itemsError.message);
      else if (!itemsTouched.current) setItems((saved || []).map(x => ({ ...x, key: x.id })));
    } else { setListId(null); setPublished(false); if (!itemsTouched.current) setItems([]); }
    setBusy(false);
  }

  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(clean)) {
      setError('Enter the username provided by the club administrator.'); setBusy(false); return;
    }
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: clean + '@members.cubbon-movie-club.invalid', password
    });
    if (signInError) setError('Login failed. Check your username and password.');
    else { setPassword(''); setNotice('Signed in. Loading your member workspace…'); setOpen(true); }
    setBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null); setMember(null); setItems([]); setListId(null); setNotice('You have signed out.');
  }

  function addFromLog(log) {
    if (items.length >= 10 || selectedLogIds.has(String(log.id))) return;
    itemsTouched.current = true;
    setItems(prev => [...prev, {
      key: 'draft-' + String(log.id), movie_title: log.movie || log.title || 'Untitled film',
      imdb_url: log.imdb || '', imdb_id: imdbIdFrom(log.imdb), poster_url: log.poster || '',
      source_log_id: String(log.id)
    }]);
  }

  async function addManualMovie(event) {
    event.preventDefault();
    if (items.length >= 10) return;
    const imdbId = imdbIdFrom(manualImdb);
    if (!imdbId) { setError('Paste a valid IMDb title link containing an ID such as tt1234567.'); return; }
    setError('');
    let title = manualTitle.trim(), poster = manualPoster.trim();
    const apiKey = process.env.REACT_APP_OMDB_API_KEY;
    if (apiKey) {
      try {
        const response = await fetch('https://www.omdbapi.com/?i=' + imdbId + '&apikey=' + apiKey);
        const data = await response.json();
        if (data.Response === 'True') { title = title || data.Title || ''; poster = poster || (data.Poster !== 'N/A' ? data.Poster : ''); }
      } catch (_) {}
    }
    if (!title) { setError('Enter the film title. IMDb metadata could not be retrieved automatically.'); return; }
    itemsTouched.current = true;
    setItems(prev => {
      if (prev.some(item => item.imdb_id === imdbId)) return prev;
      if (prev.length >= 10) return prev;
      return [...prev, {
      key: 'manual-' + imdbId, movie_title: title, imdb_url: 'https://www.imdb.com/title/' + imdbId + '/',
      imdb_id: imdbId, poster_url: poster, source_log_id: null
      }];
    });
    setManualImdb(''); setManualTitle(''); setManualPoster('');
  }

  function moveItem(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    itemsTouched.current = true;
    setItems(prev => { const next = [...prev]; [next[index], next[target]] = [next[target], next[index]]; return next; });
  }

  async function saveList() {
    if (!member || !submissionOpen || items.length < 1 || items.length > 10) {
      setError(!submissionOpen ? 'The submission deadline has passed.' : 'Add at least one film before saving your list.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const rows = items.map(item => ({
        movie_title: item.movie_title,
        imdb_url: item.imdb_url || null,
        imdb_id: item.imdb_id || null,
        poster_url: item.poster_url || null,
        source_log_id: item.source_log_id || null
      }));
      const { data: savedListId, error: saveError } = await supabase.rpc('submit_top10_list', {
        p_items: rows
      });
      if (saveError) throw saveError;
      if (!savedListId) throw new Error('The database did not confirm that your list was saved.');
      setListId(savedListId);
      setPublished(true);
      itemsTouched.current = false;
      setNotice('Your current list has been saved. You can add films and resave it until the deadline.');
      await loadMemberWorkspace(member.id, member.display_name);
    } catch (e) {
      setError(e.message || 'Could not save your Top 10.');
    } finally {
      setBusy(false);
    }
  }

  async function loadMembers() {
    setLoadingMembers(true); setError('');
    const { data, error: invokeError } = await supabase.functions.invoke('admin-manage-members', { body: { action: 'list' } });
    if (invokeError || data?.error) setError(data?.error || invokeError.message);
    else {
      setMembers(data.members || []);
      setDrafts(prev => {
        const next = { ...prev };
        (data.members || []).forEach(m => { next[m.id] = next[m.id] || { username: m.username || '', password: '' }; });
        return next;
      });
    }
    setLoadingMembers(false);
  }

  useEffect(() => {
    if (isAdmin && adminOpen) { loadMembers(); loadRankings(); }
  }, [isAdmin, adminOpen]);

  async function adminCall(body) {
    const { data, error: invokeError } = await supabase.functions.invoke('admin-manage-members', { body });
    if (invokeError || data?.error) throw new Error(data?.error || invokeError.message);
    return data;
  }

  async function addMember() {
    const name = newMemberName.trim();
    if (!name) { setError('Enter the new member’s name.'); return; }
    setBusyMember('new'); setError(''); setNotice('');
    try {
      await adminCall({ action: 'add_member', display_name: name });
      setNewMemberName(''); setNotice('Added ' + name + ' to the club.');
      await loadMembers();
    } catch (e) { setError(e.message); }
    finally { setBusyMember(''); }
  }

  async function deleteMemberAccount(memberRow) {
    if (!window.confirm('Remove the login for ' + memberRow.display_name + '? Their original member profile and movie history will be preserved, but their Top 10 list will be deleted.')) return;
    setBusyMember(memberRow.id); setError(''); setNotice('');
    try {
      await adminCall({ action: 'delete_account', member_id: memberRow.id });
      setNotice('Removed the login and Top 10 list for ' + memberRow.display_name + '. Their member profile and movie history remain.');
      await loadMembers();
    } catch (e) { setError(e.message); }
    finally { setBusyMember(''); }
  }

  async function deleteMember(memberRow) {
    if (!window.confirm('Delete ' + memberRow.display_name + '? This also deletes their Top 10 list and login account, but not their movie logs.')) return;
    setBusyMember(memberRow.id); setError(''); setNotice('');
    try {
      await adminCall({ action: 'delete_member', member_id: memberRow.id });
      setNotice('Deleted ' + memberRow.display_name + '.');
      await Promise.all([loadMembers(), loadRankings()]);
    } catch (e) { setError(e.message); }
    finally { setBusyMember(''); }
  }

  async function loadRankings() {
    setLoadingRankings(true);
    const [{ data: listRows, error: listError }, { data: memberRows, error: memberError }] = await Promise.all([
      supabase.from('top10_lists').select('id, member_id, is_published, submitted_at, updated_at').order('updated_at', { ascending: false }),
      supabase.from('club_members').select('id, display_name')
    ]);
    if (listError || memberError) setError(listError?.message || memberError?.message || 'Could not load ranking lists.');
    else {
      const names = Object.fromEntries((memberRows || []).map(m => [m.id, m.display_name]));
      const loaded = await Promise.all((listRows || []).map(async list => {
        const { data: filmRows, error: filmError } = await supabase.from('top10_items').select('id, list_id, position, movie_title, imdb_url, imdb_id, poster_url').eq('list_id', list.id).order('position');
        if (filmError) throw filmError;
        return { ...list, member_name: names[list.member_id] || 'Member', films: filmRows || [] };
      }));
      setRankings(loaded);
      setRankingDrafts(Object.fromEntries(loaded.map(list => [list.id, list.films.map(film => ({ ...film }))])));
    }
    setLoadingRankings(false);
  }

  function updateRankingFilm(listId, filmId, field, value) {
    setRankingDrafts(prev => ({ ...prev, [listId]: (prev[listId] || []).map(film => film.id === filmId ? { ...film, [field]: value } : film) }));
  }

  async function saveRanking(list) {
    const films = rankingDrafts[list.id] || [];
    setBusyMember('list-' + list.id); setError(''); setNotice('');
    try {
      for (const film of films) {
        const { error: updateError } = await supabase.from('top10_items').update({ movie_title: film.movie_title }).eq('id', film.id).eq('list_id', list.id);
        if (updateError) throw updateError;
      }
      setNotice('Saved ' + list.member_name + '’s ranking list.');
      await loadRankings();
    } catch (e) { setError(e.message); }
    finally { setBusyMember(''); }
  }

  async function removeRankingFilm(list, film) {
    if (!window.confirm('Remove “' + film.movie_title + '” from ' + list.member_name + '’s list?')) return;
    setBusyMember('list-' + list.id); setError('');
    const { error: deleteError } = await supabase.from('top10_items').delete().eq('id', film.id).eq('list_id', list.id);
    if (deleteError) setError(deleteError.message);
    else { setNotice('Removed the film from ' + list.member_name + '’s list.'); await loadRankings(); }
    setBusyMember('');
  }

  async function deleteRanking(list) {
    if (!window.confirm('Delete the entire Top 10 list for ' + list.member_name + '? This cannot be undone.')) return;
    setBusyMember('list-' + list.id); setError('');
    const { error: deleteError } = await supabase.from('top10_lists').delete().eq('id', list.id);
    if (deleteError) setError(deleteError.message);
    else { setNotice('Deleted ' + list.member_name + '’s Top 10 list.'); await loadRankings(); }
    setBusyMember('');
  }

  async function createMemberAccount(memberRow) {
    const draft = drafts[memberRow.id] || {};
    if (!draft.username?.trim() || !draft.password) { setError('Enter a username and temporary password for ' + memberRow.display_name + '.'); return; }
    if (draft.password.length < 8) { setError('Use a password of at least 8 characters.'); return; }
    setBusyMember(memberRow.id); setError(''); setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('admin-manage-members', {
      body: { action: 'create', member_id: memberRow.id, username: draft.username.trim(), password: draft.password }
    });
    if (invokeError || data?.error) setError(data?.error || invokeError.message);
    else {
      setNotice('Account created for ' + memberRow.display_name + '. Share the username and temporary password privately.');
      await loadMembers();
    }
    setBusyMember('');
  }

  return (
    <section id="rank-your-top10" className="my-6 border rounded-2xl overflow-hidden" style={{ background: paper, borderColor: line, color: ink }}>
      <div className="grid grid-cols-[minmax(0,1fr)_104px] sm:grid-cols-[minmax(0,1fr)_160px]">
        <div className="flex items-center px-4 py-3 sm:px-6 sm:py-4">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold uppercase leading-tight tracking-tight" style={{ fontFamily: "'Syncopate', sans-serif" }}>Rank Your Top 10 Films</h2>
        </div>
        <div className="flex items-center justify-center p-2 sm:p-3" style={{ background: accent }}>
          <button type="button" onClick={() => setOpen(v => !v)} className="w-full px-2 sm:px-4 py-3 rounded-lg border text-xs sm:text-sm font-bold uppercase tracking-wider" style={{ borderColor: paper, color: paper }}>
            {open ? 'Close' : session ? 'Open my list' : 'Login'}
          </button>
        </div>
      </div>

      {open && (
      <div className="p-4 sm:p-6">
      {!session && (
        <form onSubmit={signIn} className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 mt-5">
          <input required autoComplete="username" placeholder="Member username" value={username} onChange={e => setUsername(e.target.value)} className="min-w-0 p-3 rounded-lg border bg-white text-sm" style={{ borderColor: line }} />
          <input required type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} className="min-w-0 p-3 rounded-lg border bg-white text-sm" style={{ borderColor: line }} />
          <button disabled={busy} className="px-5 py-3 rounded-lg text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50" style={{ background: accent }}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      )}

      {open && session && (
        <div className="mt-5">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-3" style={{ borderColor: line }}>
            <p className="text-sm">Signed in{member ? ' as ' + member.display_name : ''}</p>
            <div className="flex gap-2">
              {isAdmin && <button type="button" onClick={() => setAdminOpen(v => !v)} className="text-xs underline">{adminOpen ? 'Close member management' : 'Manage member accounts'}</button>}
              <button type="button" onClick={signOut} className="text-xs underline">Sign out</button>
            </div>
          </div>

          {isAdmin && adminOpen && (
            <div className="py-4 border-b" style={{ borderColor: line }}>
              <div className="flex justify-between items-center gap-2 mb-3">
                <h3 className="font-bold">Member accounts</h3>
                <button type="button" onClick={loadMembers} className="text-xs underline">Refresh</button>
              </div>
              <p className="text-xs mb-3" style={{ color: muted }}>Create usernames and temporary passwords, or remove a login without deleting the member’s history.</p>
              <div className="grid sm:grid-cols-[1fr_auto] gap-2 mb-4">
                <input value={newMemberName} onChange={e => setNewMemberName(e.target.value)} placeholder="New member’s display name" className="min-w-0 p-2 border rounded text-sm bg-white" style={{ borderColor: line }} />
                <button type="button" disabled={busyMember === 'new'} onClick={addMember} className="px-4 py-2 rounded text-xs font-bold text-white disabled:opacity-50" style={{ background: accent }}>{busyMember === 'new' ? 'Adding…' : 'Add member'}</button>
              </div>
              {loadingMembers ? <p className="text-sm">Loading members…</p> : <div className="space-y-3">
                {members.length === 0 && !loadingMembers ? <p className="text-sm py-3" style={{ color: muted }}>No members were returned. Check the error message below or refresh.</p> : null}
                {members.map(m => {
                  const draft = drafts[m.id] || {};
                  return <div key={m.id} className="bg-white border rounded-lg p-3" style={{ borderColor: line }}>
                    <div className="flex justify-between items-center gap-2 mb-2"><div><strong className="text-sm">{m.display_name}</strong><span className="block text-[10px]" style={{ color: m.has_account ? '#39734D' : muted }}>{m.has_account ? 'Account created' : 'No account'}</span></div><button type="button" disabled={busyMember === m.id} onClick={() => deleteMember(m)} className="text-xs underline disabled:opacity-40" style={{ color: accent }}>Delete member</button></div>
                    {m.has_account ? <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs" style={{ color: muted }}>Username: {m.username}</p><button type="button" disabled={busyMember === m.id} onClick={() => deleteMemberAccount(m)} className="text-xs underline disabled:opacity-40" style={{ color: accent }}>{busyMember === m.id ? 'Removing…' : 'Remove login only'}</button></div> : <div className="grid sm:grid-cols-2 gap-2">
                      <input placeholder="Username" value={draft.username || ''} onChange={e => setDrafts(p => ({ ...p, [m.id]: { ...p[m.id], username: e.target.value } }))} className="p-2 border rounded text-sm" style={{ borderColor: line }} />
                      <input type="password" placeholder="Temporary password (8+ characters)" value={draft.password || ''} onChange={e => setDrafts(p => ({ ...p, [m.id]: { ...p[m.id], password: e.target.value } }))} className="p-2 border rounded text-sm" style={{ borderColor: line }} />
                      <button type="button" disabled={busyMember === m.id} onClick={() => createMemberAccount(m)} className="sm:col-span-2 p-2 rounded text-xs font-bold text-white disabled:opacity-50" style={{ background: accent }}>{busyMember === m.id ? 'Creating…' : 'Create account'}</button>
                    </div>}
                  </div>;
                })}
              </div>}
              <div className="mt-5 pt-4 border-t" style={{ borderColor: line }}>
                <div className="flex justify-between items-center gap-2 mb-3"><h3 className="font-bold">Top 10 ranking lists</h3><button type="button" onClick={loadRankings} className="text-xs underline">Refresh lists</button></div>
                {loadingRankings ? <p className="text-sm">Loading ranking lists…</p> : rankings.length === 0 ? <p className="text-sm" style={{ color: muted }}>No submitted ranking lists yet.</p> : <div className="space-y-3">
                  {rankings.map(list => <div key={list.id} className="bg-white border rounded-lg p-3" style={{ borderColor: line }}>
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-3"><div><strong className="text-sm">{list.member_name}</strong><p className="text-[10px]" style={{ color: muted }}>{list.films.length} films · {list.is_published ? 'Published' : 'Draft'}</p></div><button type="button" disabled={busyMember === 'list-' + list.id} onClick={() => deleteRanking(list)} className="text-xs underline" style={{ color: accent }}>Delete entire list</button></div>
                    <div className="space-y-2">{(rankingDrafts[list.id] || []).map((film, index) => <div key={film.id} className="flex items-center gap-2"><span className="w-5 text-xs font-bold" style={{ color: accent }}>{film.position || index + 1}.</span><input value={film.movie_title || ''} onChange={e => updateRankingFilm(list.id, film.id, 'movie_title', e.target.value)} className="min-w-0 flex-1 p-2 border rounded text-xs" style={{ borderColor: line }} /><button type="button" disabled={busyMember === 'list-' + list.id} onClick={() => removeRankingFilm(list, film)} className="px-2 text-sm" style={{ color: accent }}>×</button></div>)}</div>
                    {list.films.length > 0 && <button type="button" disabled={busyMember === 'list-' + list.id} onClick={() => saveRanking(list)} className="mt-3 px-4 py-2 rounded text-xs font-bold text-white disabled:opacity-50" style={{ background: accent }}>{busyMember === 'list-' + list.id ? 'Saving…' : 'Save title edits'}</button>}
                  </div>)}
                </div>}
              </div>
            </div>
          )}

          {member && (
            <div className="pt-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div><h3 className="font-bold">Build your list</h3><p className="text-xs" style={{ color: muted }}>{items.length} of 10 films selected. Save any time, then keep editing until the deadline.</p></div>
                <span className="text-[10px] uppercase tracking-wider font-bold" style={{ color: submissionOpen ? '#39734D' : accent }}>{submissionOpen ? published ? 'Saved · editable' : 'Draft' : 'Submissions closed'}</span>
              </div>
              {busy && <p className="text-xs py-2" style={{ color: muted }}>Loading or saving…</p>}
              <div className="mt-3 space-y-2">
                {items.map((item, index) => <div key={item.key || item.id} className="flex items-center gap-3 p-2 bg-white border rounded-lg" style={{ borderColor: line }}>
                  <span className="w-7 text-center font-black" style={{ color: accent }}>{index + 1}</span>
                  {item.poster_url && <img src={item.poster_url} alt="" className="w-10 h-14 object-cover rounded" />}
                  <div className="min-w-0 flex-1"><p className="text-sm font-bold truncate">{item.movie_title}</p></div>
                  <button type="button" disabled={!submissionOpen || index === 0} onClick={() => moveItem(index, -1)} className="px-2 py-1 border rounded text-sm disabled:opacity-30" style={{ borderColor: line }}>↑</button>
                  <button type="button" disabled={!submissionOpen || index === items.length - 1} onClick={() => moveItem(index, 1)} className="px-2 py-1 border rounded text-sm disabled:opacity-30" style={{ borderColor: line }}>↓</button>
                  <button type="button" disabled={!submissionOpen} onClick={() => { itemsTouched.current = true; setItems(prev => prev.filter((_, i) => i !== index)); }} className="px-2 py-1 text-sm disabled:opacity-30" style={{ color: accent }}>×</button>
                </div>)}
                {items.length === 0 && <p className="text-sm py-4" style={{ color: muted }}>Your list is empty. Choose films below.</p>}
              </div>

              {submissionOpen && items.length < 10 && (
                <>
                  <div className="mt-5">
                    <h4 className="text-sm font-bold mb-2">Choose from December logs</h4>
                    <div className="grid sm:grid-cols-2 gap-2 max-h-64 overflow-auto">
                      {decemberLogs.filter(log => !selectedLogIds.has(String(log.id))).map(log => <button type="button" key={log.id} disabled={items.length >= 10} onClick={() => addFromLog(log)} className="text-left p-2 bg-white border rounded-lg text-xs hover:border-[#B64D36]" style={{ borderColor: line }}>
                        <span className="font-bold">{log.movie || log.title || 'Untitled film'}</span><span className="block mt-1" style={{ color: muted }}>{log.name || 'December entry'}</span>
                      </button>)}
                    </div>
                    {decemberLogs.length === 0 && <p className="text-xs" style={{ color: muted }}>No December films have been logged yet.</p>}
                  </div>
                  <form onSubmit={addManualMovie} className="mt-5 p-3 bg-white border rounded-lg space-y-2" style={{ borderColor: line }}>
                    <h4 className="text-sm font-bold">Add another film using IMDb</h4>
                    <input required value={manualImdb} onChange={e => setManualImdb(e.target.value)} placeholder="IMDb title URL (e.g. imdb.com/title/tt1234567)" className="w-full p-2 border rounded text-xs" style={{ borderColor: line }} />
                    <input value={manualTitle} onChange={e => setManualTitle(e.target.value)} placeholder="Film title (auto-filled when OMDb key is configured)" className="w-full p-2 border rounded text-xs" style={{ borderColor: line }} />
                    <input value={manualPoster} onChange={e => setManualPoster(e.target.value)} placeholder="Poster URL (optional)" className="w-full p-2 border rounded text-xs" style={{ borderColor: line }} />
                    <button type="submit" className="px-3 py-2 rounded text-xs font-bold text-white" style={{ background: accent }}>Add film</button>
                  </form>
                </>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" disabled={!submissionOpen || items.length < 1 || busy} onClick={saveList} className="px-5 py-3 rounded-lg text-xs font-bold uppercase tracking-wider text-white disabled:opacity-40" style={{ background: accent }}>Save current list</button>
                <span className="text-xs" style={{ color: muted }}>{submissionOpen ? 'You can revise your list until the deadline.' : 'The deadline has passed. Your saved list is locked.'}</span>
              </div>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-xs text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 text-xs" style={{ color: '#39734D' }}>{notice}</p>}
      </div>
      )}
    </section>
  );
}
