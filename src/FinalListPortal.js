import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.REACT_APP_SUPABASE_URL ||
  'https://tbaqzcxftntsaoxjhvzw.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.REACT_APP_SUPABASE_ANON_KEY || '';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const ink = '#252923';
const paper = '#F4F0E7';
const muted = '#77766E';
const accent = '#B64D36';
const line = '#D8D0C2';

export default function FinalListPortal({ logs = [], onSelectUser, onOpenMovieAdmin }) {
  const [sortBy, setSortBy] = useState('points');
  const [adminOpen, setAdminOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [adminVerified, setAdminVerified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [busyMember, setBusyMember] = useState('');
  const [drafts, setDrafts] = useState({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const leaderboard = useMemo(() => {
    const map = new Map();
    logs.forEach((log) => {
      const name = (log.name || 'Anonymous').trim();
      if (!map.has(name)) map.set(name, { name, count: 0, points: 0, movies: [] });
      const member = map.get(name);
      member.count += 1;
      member.points += Number(log.points) || 1;
      member.movies.push({ title: log.movie || 'Untitled film', poster: log.poster || '', points: Number(log.points) || 1 });
    });
    return [...map.values()].sort((a, b) =>
      sortBy === 'points'
        ? b.points - a.points || b.count - a.count
        : b.count - a.count || b.points - a.points
    );
  }, [logs, sortBy]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    async function verify() {
      setAdminVerified(false);
      if (!session) return;
      const { data, error: rpcError } = await supabase.rpc('is_club_admin');
      if (!alive) return;
      if (rpcError) {
        setError('Could not verify administrator access: ' + rpcError.message);
        return;
      }
      setAdminVerified(Boolean(data));
      if (data && adminOpen) loadMembers();
    }
    verify();
    return () => { alive = false; };
  }, [session, adminOpen]);

  async function loadMembers() {
    setLoadingMembers(true);
    setError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('admin-manage-members', {
        body: { action: 'list' },
      });
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.error);
      setMembers(data.members || []);
      setDrafts((previous) => {
        const next = { ...previous };
        (data.members || []).forEach((member) => {
          next[member.id] = next[member.id] || { username: member.username || '', password: '' };
        });
        return next;
      });
    } catch (e) {
      setError(e.message || 'Unable to load members.');
    } finally {
      setLoadingMembers(false);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) setError(signInError.message);
    else {
      setPassword('');
      setNotice('Signed in. Checking administrator access…');
    }
  }

  async function createMemberAccount(member) {
    const draft = drafts[member.id] || {};
    if (!draft.username?.trim() || !draft.password) {
      setError('Enter a username and temporary password for ' + member.display_name + '.');
      return;
    }
    if (draft.password.length < 8) {
      setError('Use a password of at least 8 characters.');
      return;
    }
    setBusyMember(member.id);
    setError('');
    setNotice('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('admin-manage-members', {
        body: {
          action: 'create',
          member_id: member.id,
          username: draft.username.trim(),
          password: draft.password,
        },
      });
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.error);
      setNotice('Account created for ' + member.display_name + '. Share the login details with them securely.');
      setDrafts((previous) => ({
        ...previous,
        [member.id]: { ...previous[member.id], password: '', username: data.member?.username || draft.username },
      }));
      await loadMembers();
    } catch (e) {
      setError(e.message || 'Could not create this member account.');
    } finally {
      setBusyMember('');
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setAdminVerified(false);
    setMembers([]);
    setNotice('Signed out.');
  }

  return (
    <div className="space-y-10 -mx-2 sm:mx-0" style={{ color: ink, fontFamily: "Georgia, 'Times New Roman', serif" }}>
      <section className="relative overflow-hidden px-6 py-10 sm:px-10 sm:py-14" style={{ background: paper, border: '1px solid ' + line }}>
        <div className="flex items-center justify-between gap-4 text-[10px] sm:text-xs uppercase tracking-[.24em]" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>
          <span>Cubbon Movie Club</span><span>December 2026 · Annual Edition</span>
        </div>
        <div className="mt-12 max-w-3xl">
          <p className="text-xs sm:text-sm uppercase tracking-[.3em]" style={{ color: accent, fontFamily: 'Arial, sans-serif' }}>A year in cinema</p>
          <h1 className="mt-3 text-5xl sm:text-7xl md:text-8xl leading-[.88] tracking-[-.06em]">THE FINAL<br/><span style={{ color: accent }}>LIST.</span></h1>
          <p className="mt-6 max-w-lg text-base sm:text-lg leading-relaxed" style={{ color: '#55564F' }}>A year of films, unexpected favourites, bold choices and stories worth remembering.</p>
        </div>
        <div className="mt-12 pt-4 flex items-end justify-between" style={{ borderTop: '1px solid ' + line }}>
          <span className="text-[10px] uppercase tracking-[.22em]" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>The 2026 film annual</span>
          <span className="text-3xl sm:text-4xl" style={{ color: accent }}>✳</span>
        </div>
      </section>

      <section className="px-1">
        <div className="flex items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
          <div><p className="text-[10px] uppercase tracking-[.25em]" style={{ color: accent, fontFamily: 'Arial, sans-serif' }}>The scoreboard</p><h2 className="text-3xl sm:text-4xl mt-1">The leaderboard</h2></div>
          <span className="text-xs" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>{leaderboard.length} members in current feed</span>
        </div>
        <div className="flex justify-end gap-2 py-3 text-[10px] uppercase tracking-widest" style={{ fontFamily: 'Arial, sans-serif' }}>
          <button onClick={() => setSortBy('points')} className="px-3 py-1.5 border" style={{ borderColor: sortBy === 'points' ? accent : line, color: sortBy === 'points' ? accent : muted }}>By points</button>
          <button onClick={() => setSortBy('films')} className="px-3 py-1.5 border" style={{ borderColor: sortBy === 'films' ? accent : line, color: sortBy === 'films' ? accent : muted }}>By films</button>
        </div>
        {leaderboard.length ? (
          <div className="divide-y" style={{ borderColor: line }}>
            {leaderboard.slice(0, 10).map((member, index) => (
              <button key={member.name} onClick={() => onSelectUser && onSelectUser(member.name)} className="w-full flex items-center justify-between gap-3 py-4 px-2 text-left transition-colors hover:bg-white/40" style={{ borderColor: line }}>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="w-8 shrink-0 text-xl sm:text-2xl" style={{ color: index < 3 ? accent : '#A7A397' }}>{String(index + 1).padStart(2, '0')}</span>
                  <span className="min-w-0"><span className="block text-base sm:text-xl truncate">{member.name}</span><span className="text-[10px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>{member.count} films logged</span></span>
                </span>
                <span className="flex items-center gap-3 sm:gap-5 shrink-0">
                  <span className="hidden sm:flex -space-x-2 overflow-hidden">
                    {member.movies.slice(0, 4).map((movie, i) => movie.poster && movie.poster !== 'N/A' ? <img key={i} src={movie.poster} alt={movie.title} title={movie.title} loading="lazy" className="w-7 h-10 object-cover border" style={{ borderColor: line }} /> : null)}
                  </span>
                  <span className="text-right"><strong className="block text-xl sm:text-2xl font-normal">{member.points}</strong><small className="text-[9px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Points</small></span>
                  <span className="hidden sm:block text-right"><strong className="block text-xl font-normal">{member.count}</strong><small className="text-[9px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Films</small></span>
                </span>
              </button>
            ))}
          </div>
        ) : <p className="py-10 text-center text-sm" style={{ color: muted }}>The leaderboard will take shape as films are added.</p>}
      </section>

      <section className="px-1">
        <div className="flex items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
          <div><p className="text-[10px] uppercase tracking-[.25em]" style={{ color: accent, fontFamily: 'Arial, sans-serif' }}>The December watchlist</p><h2 className="text-3xl sm:text-4xl mt-1">Films logged <span className="text-base align-middle" style={{ color: muted }}>({logs.length})</span></h2></div>
        </div>
        {logs.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mt-5">
            {logs.map((log, index) => (
              <button key={log.id || index} onClick={() => onSelectUser && onSelectUser((log.name || '').trim())} className="text-left border p-2 transition-colors hover:bg-white/50" style={{ background: paper, borderColor: line }}>
                {log.poster && log.poster !== 'N/A' ? <img src={log.poster} alt={log.movie || 'Movie poster'} loading="lazy" className="w-full aspect-[2/3] object-cover" /> : <div className="w-full aspect-[2/3] flex items-center justify-center p-3 text-center" style={{ background: '#EAE4D8', color: muted }}><span className="text-sm">{log.movie || 'Poster unavailable'}</span></div>}
                <span className="block mt-2 text-sm leading-snug">{log.movie || 'Untitled film'}</span>
                <span className="block mt-1 text-[10px] uppercase tracking-wider" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>{log.name || 'Anonymous'} · {Number(log.points) || 1} pts</span>
              </button>
            ))}
          </div>
        ) : <p className="py-8 text-center text-sm" style={{ color: muted }}>Films will appear here as they are logged.</p>}
      </section>

      <section className="px-1 pb-6">
        <div className="border-b pb-3" style={{ borderColor: ink }}>
          <p className="text-[10px] uppercase tracking-[.25em]" style={{ color: accent, fontFamily: 'Arial, sans-serif' }}>The personal canon</p>
          <h2 className="text-3xl sm:text-4xl mt-1">Our top ten lists</h2>
          <p className="mt-2 text-sm" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Ten films. One member's year in cinema.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mt-5">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="aspect-[2/3] flex flex-col justify-between p-3 border" style={{ background: '#EAE4D8', borderColor: line }}>
              <span className="text-2xl" style={{ color: '#B7AE9F' }}>{String(i + 1).padStart(2, '0')}</span>
              <span className="text-[10px] uppercase tracking-widest leading-relaxed" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Member picks<br/>coming soon</span>
            </div>
          ))}
        </div>
      </section>

      <footer className="pt-5 border-t text-center" style={{ borderColor: line }}>
        <button id="final-list-admin-login" onClick={() => { setAdminOpen(!adminOpen); setError(''); setNotice(''); }} className="text-[10px] uppercase tracking-[.25em] underline underline-offset-4" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>
          {adminOpen ? 'Close admin access' : 'Admin login'}
        </button>
        {adminOpen && (
          <div className="max-w-3xl mx-auto mt-6 p-5 sm:p-7 text-left border" style={{ background: paper, borderColor: line }}>
            <h3 className="text-2xl mb-1">Administrator access</h3>
            <p className="text-xs mb-5" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Sign in with the Supabase administrator account you registered for The Final List.</p>
            {!session ? (
              <form onSubmit={signIn} className="grid sm:grid-cols-2 gap-3">
                <input required type="email" autoComplete="username" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} className="p-3 border bg-white text-sm" style={{ borderColor: line }} />
                <input required type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="p-3 border bg-white text-sm" style={{ borderColor: line }} />
                <button type="submit" className="sm:col-span-2 p-3 text-xs uppercase tracking-widest text-white" style={{ background: accent }}>Sign in</button>
              </form>
            ) : !adminVerified ? (
              <div className="text-sm" style={{ color: muted }}>This account is signed in but is not registered as a Final List administrator. Sign out and use the admin account.</div>
            ) : (
              <div>
                <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                  <p className="text-sm">Signed in as <strong>{session.user.email}</strong></p>
                  <div className="flex gap-2">
                    <button onClick={onOpenMovieAdmin} className="px-3 py-2 text-xs text-white" style={{ background: accent }}>Open movie logging</button>
                    <button onClick={loadMembers} className="px-3 py-2 border text-xs" style={{ borderColor: line }}>Refresh members</button>
                    <button onClick={signOut} className="px-3 py-2 border text-xs" style={{ borderColor: line }}>Sign out</button>
                  </div>
                </div>
                <h4 className="text-lg mb-2">Member accounts</h4>
                <p className="text-xs mb-4" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Create a username and temporary password for each registered member. No email address is needed. Share the login details privately.</p>
                {loadingMembers ? <p className="py-5 text-sm">Loading member registry…</p> : (
                  <div className="space-y-3">
                    {members.map((member) => {
                      const draft = drafts[member.id] || {};
                      return (
                        <div key={member.id} className="p-3 border bg-white" style={{ borderColor: line }}>
                          <div className="flex flex-wrap justify-between gap-2 mb-3">
                            <strong>{member.display_name}</strong>
                            <span className="text-[10px] uppercase tracking-wider" style={{ color: member.has_account ? '#39734D' : muted }}>{member.has_account ? 'Account created' : 'No account yet'}</span>
                          </div>
                          {!member.has_account && (
                            <div className="grid sm:grid-cols-2 gap-2">
                              <input placeholder="Username" value={draft.username || ''} onChange={(e) => setDrafts((p) => ({ ...p, [member.id]: { ...p[member.id], username: e.target.value } }))} className="min-w-0 p-2 border text-sm" style={{ borderColor: line }} />
                              <input type="password" placeholder="Temporary password" value={draft.password || ''} onChange={(e) => setDrafts((p) => ({ ...p, [member.id]: { ...p[member.id], password: e.target.value } }))} className="min-w-0 p-2 border text-sm" style={{ borderColor: line }} />
                              <button disabled={busyMember === member.id} onClick={() => createMemberAccount(member)} className="sm:col-span-3 p-2 text-xs uppercase tracking-widest text-white disabled:opacity-50" style={{ background: accent }}>{busyMember === member.id ? 'Creating…' : 'Create member account'}</button>
                            </div>
                          )}
                          {member.has_account && <p className="text-xs" style={{ color: muted }}>Username: {member.username || 'Not set'}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="mt-4 text-sm" style={{ color: '#39734D' }}>{notice}</p>}
          </div>
        )}
        <p className="mt-5 text-[10px] uppercase tracking-[.25em]" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Watch well. Remember everything. · Cubbon Movie Club</p>
      </footer>
    </div>
  );
}
