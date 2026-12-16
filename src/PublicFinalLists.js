import React, { useEffect, useMemo, useState } from 'react';
import authClient from './supabaseAuthClient';

const supabase = authClient;
const ink = '#252923', paper = '#F4F0E7', muted = '#77766E', accent = '#B64D36', line = '#D8D0C2';

export default function PublicFinalLists() {
  const [lists, setLists] = useState([]);
  const [items, setItems] = useState([]);
  const [members, setMembers] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      const { data: publishedLists, error: listError } = await supabase
        .from('top10_lists')
        .select('id, member_id, submitted_at')
        .eq('is_published', true)
        .order('submitted_at', { ascending: true });
      if (listError) {
        if (active) { setError('Could not load submitted lists: ' + listError.message); setLoading(false); }
        return;
      }
      const safeLists = publishedLists || [];
      if (!safeLists.length) {
        if (active) { setLists([]); setItems([]); setMembers([]); setLoading(false); }
        return;
      }
      const listIds = safeLists.map(list => list.id);
      const memberIds = [...new Set(safeLists.map(list => list.member_id))];
      const [{ data: savedItems, error: itemsError }, { data: memberRows, error: membersError }] = await Promise.all([
        supabase.from('top10_items').select('id, list_id, position, movie_title, imdb_url, poster_url').in('list_id', listIds).order('position', { ascending: true }),
        supabase.from('club_members').select('id, display_name').in('id', memberIds)
      ]);
      if (!active) return;
      if (itemsError || membersError) {
        setError('Could not load all list details: ' + (itemsError || membersError).message);
      } else {
        setLists(safeLists);
        setItems(savedItems || []);
        setMembers(memberRows || []);
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, []);

  const memberById = useMemo(() => Object.fromEntries(members.map(member => [member.id, member])), [members]);
  const itemsByList = useMemo(() => {
    const grouped = {};
    items.forEach(item => { (grouped[item.list_id] ||= []).push(item); });
    return grouped;
  }, [items]);
  const popularFilms = useMemo(() => {
    const counts = {};
    items.forEach(item => {
      const key = item.movie_title.trim().toLowerCase();
      if (!counts[key]) counts[key] = { title: item.movie_title, count: 0, poster: item.poster_url, imdb: item.imdb_url };
      counts[key].count += 1;
      if (!counts[key].poster && item.poster_url) counts[key].poster = item.poster_url;
      if (!counts[key].imdb && item.imdb_url) counts[key].imdb = item.imdb_url;
    });
    return Object.values(counts).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  }, [items]);

  return (
    <section className="space-y-5" style={{ color: ink }}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.22em]" style={{ color: accent }}>The Final List · 2026</p>
          <h2 className="mt-1 text-2xl md:text-3xl font-black uppercase tracking-[-.04em]" style={{ fontFamily: "'Syncopate', sans-serif" }}>MEMBER TOP 10s</h2>
          <p className="mt-1 text-xs" style={{ color: muted }}>The films that made everyone's year.</p>
        </div>
        <span className="text-xs font-bold" style={{ color: muted }}>{lists.length} {lists.length === 1 ? 'list' : 'lists'} submitted</span>
      </div>

      {loading && <p className="py-8 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Loading submitted lists…</p>}
      {error && <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line, background: paper }}>{error}</p>}
      {!loading && !error && lists.length === 0 && (
        <div className="rounded-xl border p-6 text-center" style={{ background: paper, borderColor: line }}>
          <h3 className="font-bold">The lists are taking shape.</h3>
          <p className="mt-1 text-sm" style={{ color: muted }}>Member Top 10s will appear here once they are submitted.</p>
        </div>
      )}

      {!loading && !error && lists.length > 0 && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl border p-4" style={{ background: paper, borderColor: line }}>
              <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: accent }}>Most-listed films</p>
              <div className="mt-3 space-y-3">
                {popularFilms.slice(0, 5).map((film, index) => (
                  <div key={film.title} className="flex items-center gap-3">
                    {film.poster ? <img src={film.poster} alt="" className="h-14 w-10 rounded object-cover bg-white" /> : <div className="h-14 w-10 rounded flex items-center justify-center text-xs font-bold" style={{ background: line }}>{index + 1}</div>}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold leading-snug">{film.title}</p>
                      <p className="text-[11px]" style={{ color: muted }}>{film.count} {film.count === 1 ? 'list' : 'lists'}</p>
                    </div>
                    {film.imdb && <a href={film.imdb} target="_blank" rel="noreferrer" className="text-[10px] underline" style={{ color: muted }}>IMDb</a>}
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border p-4 flex flex-col justify-between" style={{ background: paper, borderColor: line }}>
              <div>
                <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: accent }}>The community's year in film</p>
                <p className="mt-3 text-4xl font-black tabular-nums">{items.length}</p>
                <p className="text-xs" style={{ color: muted }}>ranked film selections across {lists.length} submitted {lists.length === 1 ? 'list' : 'lists'}</p>
              </div>
              <p className="mt-6 text-xs leading-relaxed" style={{ color: muted }}>Every member's ranking contributes equally. A film appearing in more lists rises to the top of this roll call.</p>
            </div>
          </div>

          <div className="space-y-2">
            {lists.map(list => {
              const member = memberById[list.member_id];
              const memberItems = itemsByList[list.id] || [];
              const isOpen = expanded === list.id;
              return (
                <article key={list.id} className="overflow-hidden rounded-xl border" style={{ borderColor: line, background: paper }}>
                  <button type="button" onClick={() => setExpanded(isOpen ? null : list.id)} aria-expanded={isOpen} className="w-full flex items-center gap-3 p-4 text-left">
                    <span className="text-xl font-black tabular-nums" style={{ color: accent }}>{String(memberItems.length).padStart(2, '0')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{member?.display_name || 'Club member'}</span>
                      <span className="block text-[10px] uppercase tracking-wider mt-1" style={{ color: muted }}>{memberItems.length} films ranked</span>
                    </span>
                    <span className="text-lg" style={{ color: accent }}>{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && (
                    <div className="border-t px-4 py-3 space-y-2" style={{ borderColor: line }}>
                      {memberItems.map((item, index) => (
                        <div key={item.id} className="flex items-center gap-3 py-1">
                          <span className="w-6 text-center text-sm font-black" style={{ color: accent }}>{index + 1}</span>
                          {item.poster_url && <img src={item.poster_url} alt="" className="h-14 w-10 rounded object-cover bg-white" />}
                          <span className="min-w-0 flex-1 text-sm font-semibold">{item.movie_title}</span>
                          {item.imdb_url && <a href={item.imdb_url} target="_blank" rel="noreferrer" className="text-[10px] underline" style={{ color: muted }}>IMDb</a>}
                        </div>
                      ))}
                      {memberItems.length === 0 && <p className="text-xs py-2" style={{ color: muted }}>No films found in this list.</p>}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
