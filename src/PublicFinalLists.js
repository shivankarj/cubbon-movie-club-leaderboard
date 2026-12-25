import React, { useCallback, useEffect, useMemo, useState } from 'react';
import authClient from './supabaseAuthClient';

const supabase = authClient;
const ink = '#252923', paper = '#F4F0E7', memberPaper = '#F0EBE1', muted = '#77766E', accent = '#B64D36', line = '#D8D0C2';

function EmptyPosterPlaceholder({ className = '' }) {
  return (
    <div className={className + ' relative overflow-hidden rounded-xl'}
      role="img" aria-label="Film reel placeholder"
      style={{
        background: 'linear-gradient(145deg, #FBF2E4 0%, #F6E9D5 52%, #FBF1E2 100%)',
        border: '2px solid #D1BFA2',
        boxShadow: 'inset 0 0 10px rgba(154, 126, 88, 0.08)'
      }}>
      <svg viewBox="0 0 412 611" aria-hidden="true"
        className="absolute inset-0 h-full w-full"
        preserveAspectRatio="none">
        <g opacity="0.68" fill="none" stroke="#B9A789">
          <path d="M204 320 C248 335 282 315 365 323 L365 424 C296 399 258 424 211 411"
            strokeWidth="8" />
          <path d="M207 338 C257 350 300 332 361 343 M211 391 C264 405 308 381 363 393"
            strokeWidth="4" strokeDasharray="12 12" />
        </g>
        <g transform="rotate(25 188 292)" fill="#B9A789" opacity="0.7">
          <ellipse cx="188" cy="292" rx="130" ry="139" fill="none" stroke="#B9A789" strokeWidth="9"/>
          <ellipse cx="188" cy="292" rx="119" ry="128" fill="none" stroke="#B9A789" strokeWidth="4"/>
          <circle cx="188" cy="292" r="14"/>
          <ellipse cx="188" cy="220" rx="31" ry="43"/>
          <ellipse cx="256" cy="270" rx="31" ry="43" transform="rotate(72 256 270)"/>
          <ellipse cx="230" cy="359" rx="31" ry="43" transform="rotate(144 230 359)"/>
          <ellipse cx="146" cy="359" rx="31" ry="43" transform="rotate(216 146 359)"/>
          <ellipse cx="120" cy="270" rx="31" ry="43" transform="rotate(288 120 270)"/>
        </g>
      </svg>
    </div>
  );
}

function usePublishedFinalLists(channelSuffix) {
  const [lists, setLists] = useState([]);
  const [items, setItems] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    setError('');
    const { data: publishedLists, error: listError } = await supabase
      .from('top10_lists')
      .select('id, member_id, submitted_at, updated_at')
      .eq('is_published', true);
    if (listError) {
      setError('Could not load submitted lists: ' + listError.message);
      setLoading(false);
      return;
    }

    const safeLists = publishedLists || [];
    if (!safeLists.length) {
      setLists([]); setItems([]); setMembers([]); setLoading(false);
      return;
    }

    const listIds = safeLists.map(list => list.id);
    const memberIds = [...new Set(safeLists.map(list => list.member_id))];
    const [{ data: savedItems, error: itemsError }, { data: memberRows, error: membersError }] = await Promise.all([
      supabase.from('top10_items')
        .select('id, list_id, position, movie_title, imdb_url, imdb_id, poster_url')
        .in('list_id', listIds)
        .order('position', { ascending: true }),
      supabase.from('club_members')
        .select('id, display_name')
        .in('id', memberIds)
    ]);

    if (itemsError || membersError) {
      setError('Could not load all list details: ' + (itemsError || membersError).message);
    } else {
      setLists(safeLists);
      setItems(savedItems || []);
      setMembers(memberRows || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    load(true);
    const refresh = () => { if (active) load(false); };
    const channel = supabase.channel('public-final-lists-live-' + channelSuffix)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'top10_lists' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'top10_items' }, refresh)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [load]);

  return { lists, items, members, loading, error };
}

function buildRankings(lists, items, members) {
  const publishedListIds = new Set(lists.map(list => list.id));
  const aggregates = new Map();

  items.filter(item => publishedListIds.has(item.list_id)).forEach(item => {
    const position = Number(item.position);
    if (!Number.isInteger(position) || position < 1 || position > 10) return;
    const imdbId = (item.imdb_id || '').trim().toLowerCase();
    const titleKey = (item.movie_title || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const key = imdbId ? 'imdb:' + imdbId : 'title:' + titleKey;
    if (!key || key === 'title:') return;
    if (!aggregates.has(key)) {
      aggregates.set(key, {
        key, movie_title: item.movie_title, poster_url: item.poster_url || '',
        points: 0, memberIds: new Set(), memberNames: [], firstPlaceCount: 0
      });
    }
    const film = aggregates.get(key);
    // Prefer a usable poster/IMDb link if a later copy has one.
    if (!film.poster_url && item.poster_url) film.poster_url = item.poster_url;
    const list = lists.find(entry => entry.id === item.list_id);
    if (!list || film.memberIds.has(list.member_id)) return;
    film.memberIds.add(list.member_id);
    const member = members.find(entry => entry.id === list.member_id);
    if (member?.display_name) film.memberNames.push(member.display_name);
    film.points += 11 - position;
    if (position === 1) film.firstPlaceCount += 1;
  });

  return [...aggregates.values()]
    .map(film => ({ ...film, memberCount: film.memberIds.size, memberNames: film.memberNames.sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) =>
      b.points - a.points ||
      b.memberCount - a.memberCount ||
      b.firstPlaceCount - a.firstPlaceCount ||
      a.movie_title.localeCompare(b.movie_title, undefined, { sensitivity: 'base' })
    )
    .slice(0, 10);
}

export function CollectiveTop10() {
  const { lists, items, members, loading, error } = usePublishedFinalLists('collective');
  const rankings = useMemo(() => buildRankings(lists, items, members), [lists, items, members]);
  const poster = (film, className) => film.poster_url ? (
    <img src={film.poster_url} alt={film.movie_title + ' poster'} loading="lazy"
      className={className} style={{ objectFit: 'contain', background: '#EAE4D9' }} />
  ) : (
    <div className={className + ' flex items-center justify-center rounded-sm p-3 text-center text-xs font-bold'}
      style={{ background: '#D8D0C2', color: muted }}>{film.movie_title}</div>
  );

  const filmDetails = (film, position) => (
    <div className="mx-auto flex w-full max-w-[300px] flex-col items-center sm:max-w-[360px]">
      {film ? poster(film, 'mx-auto block w-full aspect-[2/3] max-h-[520px] rounded-md shadow-sm') : (
        <EmptyPosterPlaceholder className="w-full aspect-[2/3] max-h-[520px]" />
      )}
      <span className="mt-3 inline-flex h-10 min-w-10 sm:h-12 sm:min-w-12 items-center justify-center rounded-lg px-2 text-lg sm:text-xl font-black leading-none tabular-nums shadow-md"
        style={{ background: accent, color: paper }}>{position}</span>
      <h3 title={film?.movie_title || ''} className="mt-3 w-full truncate text-center text-base sm:text-lg font-bold leading-snug">{film?.movie_title || 'TBD'}</h3>
      {film?.memberNames?.length > 0 && (
        <p className="mt-1.5 flex flex-wrap items-baseline justify-center gap-x-1.5 text-center">
          <span className="text-[9px] font-bold uppercase tracking-[0.16em]" style={{ color: muted }}>Ranked by</span>
          <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: accent }}>{film.memberNames.join(' · ')}</span>
        </p>
      )}
    </div>
  );

  return (
    <section className="overflow-hidden rounded-2xl border" style={{ borderColor: ink, background: paper, color: ink }}>
      <div className="px-4 py-5 sm:px-6 sm:py-6 flex flex-col items-center text-center" style={{ background: '#252923', color: paper }}>
        <h2 className="flex flex-col items-center font-bold uppercase leading-tight tracking-widest"
          style={{ fontFamily: "'Syncopate', sans-serif", color: '#F4F0E7' }}>
          <span className="text-base sm:text-lg md:text-xl">Cubbon Movie Club</span>
          <span className="mt-1 text-2xl sm:text-3xl md:text-4xl">Best of 2026</span>
        </h2>
        <span className="mt-3 inline-block h-[3px] w-[76px] rounded-sm" style={{ background: accent }} />
      </div>

      <div className="p-4 sm:p-6">
        {loading && <p className="py-6 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Calculating the club ranking…</p>}
        {error && <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line }}>{error}</p>}
        {!loading && !error && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-y-4">
              {Array.from({ length: 10 }, (_, index) => {
                const film = rankings[index];
                const position = index + 1;
                return (
                  <article key={film ? film.key : 'pending-' + position}
                    className="flex min-w-0 justify-center border-b pb-4" style={{ borderColor: line }}>
                    {filmDetails(film, position)}
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default function PublicFinalLists() {
  const { lists, items, members, loading, error } = usePublishedFinalLists('members');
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
  const recentLists = useMemo(() => (
    [...lists].sort((a, b) => new Date(b.updated_at || b.submitted_at || 0) - new Date(a.updated_at || a.submitted_at || 0))
  ), [lists]);

  const poster = (item, className = '') => item.poster_url ? (
    <img src={item.poster_url} alt={item.movie_title + ' poster'} loading="lazy"
      className={className} style={{ objectFit: 'contain', background: '#EAE4D9' }} />
  ) : (
    <div className={className + ' flex items-center justify-center text-xs font-bold text-center p-2'} style={{ background: line, color: muted }}>
      {item.movie_title}
    </div>
  );

  return (
    <section className="space-y-6" style={{ color: ink }}>
      {loading && <p className="py-8 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Loading submitted lists…</p>}
      {error && <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line, background: memberPaper }}>{error}</p>}
      {!loading && !error && recentLists.length === 0 && (
        <div className="rounded-xl border p-6 text-center" style={{ background: paper, borderColor: line }}>
          <h3 className="font-bold">The lists are taking shape.</h3>
          <p className="mt-1 text-sm" style={{ color: muted }}>Member Top 10s will appear here once they are submitted.</p>
        </div>
      )}
      {!loading && !error && recentLists.length > 0 && (
        <div className="space-y-10">
          {recentLists.map(list => {
            const member = memberById[list.member_id];
            const memberItems = itemsByList[list.id] || [];
            const rankedItems = [...memberItems].sort((a, b) => a.position - b.position);
            const displayName = member?.display_name || 'Club member';
            return (
              <article key={list.id} className="overflow-hidden rounded-xl border" style={{ borderColor: line, background: paper }}>
                <div className="p-4 md:p-6">
                  <h3 className="mb-6 text-center text-lg md:text-2xl font-extrabold uppercase tracking-widest" style={{ fontFamily: "'Syncopate', sans-serif" }}>{displayName.toUpperCase()}'S TOP 10</h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:gap-x-8 md:gap-y-8">
                    {Array.from({ length: 10 }, (_, index) => {
                      const item = rankedItems.find(entry => Number(entry.position) === index + 1);
                      return (
                        <div key={item?.id || 'empty-' + index} className="min-w-0 text-center">
                          {item ? poster(item, 'mx-auto w-full max-w-[250px] aspect-[2/3] rounded-md') : (
                            <EmptyPosterPlaceholder className="mx-auto w-full max-w-[250px] aspect-[2/3]" />
                          )}
                          <span className="mt-2 inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-base font-black leading-none tabular-nums shadow-sm"
                            style={{ background: accent, color: paper }}>{index + 1}</span>
                          <div title={item?.movie_title || ''} className="mt-2 truncate text-center text-xs md:text-sm font-semibold leading-snug">{item?.movie_title || 'TBD'}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
