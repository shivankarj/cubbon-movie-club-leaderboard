import React, { useEffect, useMemo, useState } from 'react';
import authClient from './supabaseAuthClient';

const supabase = authClient;
const ink = '#252923', paper = '#F4F0E7', muted = '#77766E', accent = '#B64D36', line = '#D8D0C2';

export default function PublicFinalLists() {
  const [lists, setLists] = useState([]);
  const [items, setItems] = useState([]);
  const [members, setMembers] = useState([]);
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
        .eq('is_published', true);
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
        supabase.from('top10_items')
          .select('id, list_id, position, movie_title, imdb_url, poster_url')
          .in('list_id', listIds)
          .order('position', { ascending: true }),
        supabase.from('club_members')
          .select('id, display_name')
          .in('id', memberIds)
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

  const memberById = useMemo(
    () => Object.fromEntries(members.map(member => [member.id, member])),
    [members]
  );
  const itemsByList = useMemo(() => {
    const grouped = {};
    items.forEach(item => { (grouped[item.list_id] ||= []).push(item); });
    Object.values(grouped).forEach(rows => rows.sort((a, b) => a.position - b.position));
    return grouped;
  }, [items]);
  const alphabeticalLists = useMemo(() => (
    [...lists].sort((a, b) => {
      const nameA = memberById[a.member_id]?.display_name || '';
      const nameB = memberById[b.member_id]?.display_name || '';
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    })
  ), [lists, memberById]);

  const poster = (item, className = '') => item.poster_url ? (
    <img
      src={item.poster_url}
      alt={item.movie_title + ' poster'}
      loading="lazy"
      className={className}
      style={{ objectFit: 'contain', background: '#EAE4D9' }}
    />
  ) : (
    <div className={className + ' flex items-center justify-center text-xs font-bold text-center p-2'} style={{ background: line, color: muted }}>
      {item.movie_title}
    </div>
  );

  return (
    <section className="space-y-6" style={{ color: ink }}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.22em]" style={{ color: accent }}>The Final List · 2026</p>
          <h2 className="mt-1 text-2xl md:text-3xl font-black uppercase tracking-[-.04em]" style={{ fontFamily: "'Syncopate', sans-serif" }}>OUR TOP 10s</h2>
          <p className="mt-1 text-xs" style={{ color: muted }}>The films that made everyone's year.</p>
        </div>
        <span className="text-xs font-bold" style={{ color: muted }}>
          {lists.length} {lists.length === 1 ? 'list' : 'lists'} submitted
        </span>
      </div>

      {loading && <p className="py-8 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Loading submitted lists…</p>}
      {error && <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line, background: paper }}>{error}</p>}
      {!loading && !error && alphabeticalLists.length === 0 && (
        <div className="rounded-xl border p-6 text-center" style={{ background: paper, borderColor: line }}>
          <h3 className="font-bold">The lists are taking shape.</h3>
          <p className="mt-1 text-sm" style={{ color: muted }}>Member Top 10s will appear here once they are submitted.</p>
        </div>
      )}

      {!loading && !error && alphabeticalLists.length > 0 && (
        <div className="space-y-10">
          {alphabeticalLists.map((list, listIndex) => {
            const member = memberById[list.member_id];
            const memberItems = itemsByList[list.id] || [];
            const rankedItems = [...memberItems].sort((a, b) => a.position - b.position);
            const first = rankedItems.find(item => Number(item.position) === 1) || rankedItems[0];
            const rest = rankedItems.filter(item => item.id !== first?.id);
            const displayName = member?.display_name || 'Club member';
            return (
              <article key={list.id} className="overflow-hidden rounded-xl border" style={{ borderColor: line, background: paper }}>
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(240px,320px)_minmax(0,1fr)] items-center gap-5 md:gap-8 p-5 md:p-7">
                  <div className="text-center md:text-left">
                    <p className="text-[10px] font-bold uppercase tracking-[.2em]" style={{ color: accent }}>The Final List · 2026</p>
                    <h3 className="mt-2 text-2xl md:text-3xl font-black leading-tight">{displayName}’s</h3>
                    <p className="mt-1 text-xl md:text-2xl italic leading-tight" style={{ fontFamily: 'Georgia, serif' }}>Top 10 Films of 2026</p>
                  </div>
                  {first && (
                    <div className="mx-auto w-full max-w-[250px] text-center">
                      {poster(first, 'block w-full rounded-md shadow-sm')}
                      <div className="mt-3 flex items-baseline justify-center gap-3">
                        <span className="text-2xl font-black tabular-nums" style={{ color: accent }}>01</span>
                        <span className="text-base md:text-lg font-bold">{first.movie_title}</span>
                      </div>
                      {first.imdb_url && <a href={first.imdb_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] underline" style={{ color: muted }}>IMDb</a>}
                    </div>
                  )}
                  <div className="hidden md:block" aria-hidden="true" />
                </div>
                {rest.length > 0 && (
                  <div className="border-t px-4 py-5 md:px-7 md:py-7" style={{ borderColor: line }}>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-6 md:gap-x-8 md:gap-y-8">
                      {rest.map((item, index) => (
                        <div key={item.id} className="min-w-0 text-center">
                          {poster(item, 'mx-auto w-full max-w-[190px] aspect-[2/3] rounded-md')}
                          <div className="mt-2 flex items-baseline justify-center gap-2 text-left">
                            <span className="shrink-0 text-base md:text-lg font-black tabular-nums" style={{ color: accent }}>{String(item.position || index + 2).padStart(2, '0')}</span>
                            <span className="min-w-0 text-xs md:text-sm font-semibold leading-snug">{item.movie_title}</span>
                          </div>
                          {item.imdb_url && <a href={item.imdb_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] underline" style={{ color: muted }}>IMDb</a>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
