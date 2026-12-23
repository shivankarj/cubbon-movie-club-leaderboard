import React, { useCallback, useEffect, useMemo, useState } from 'react';
import authClient from './supabaseAuthClient';

const supabase = authClient;
const ink = '#252923', paper = '#F4F0E7', memberPaper = '#F0EBE1', muted = '#77766E', accent = '#B64D36', line = '#D8D0C2';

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
  const memberById = Object.fromEntries(members.map(member => [member.id, member]));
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
        points: 0, memberIds: new Set(), firstPlaceCount: 0
      });
    }
    const film = aggregates.get(key);
    // Prefer a usable poster/IMDb link if a later copy has one.
    if (!film.poster_url && item.poster_url) film.poster_url = item.poster_url;
    const list = lists.find(entry => entry.id === item.list_id);
    if (!list || film.memberIds.has(list.member_id)) return;
    film.memberIds.add(list.member_id);
    film.points += 11 - position;
    if (position === 1) film.firstPlaceCount += 1;
  });

  return [...aggregates.values()]
    .map(film => ({ ...film, memberCount: film.memberIds.size }))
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
  const memberCount = lists.length;
  const poster = (film, className) => film.poster_url ? (
    <img src={film.poster_url} alt={film.movie_title + ' poster'} loading="lazy"
      className={className} style={{ objectFit: 'contain', background: '#EAE4D9' }} />
  ) : (
    <div className={className + ' flex items-center justify-center rounded-sm p-3 text-center text-xs font-bold'}
      style={{ background: '#D8D0C2', color: muted }}>{film.movie_title}</div>
  );

  const filmDetails = (film, position, featured = false) => (
    <div className={featured ? 'mt-4 text-center' : 'mt-2 text-center'}>
      <div className="flex items-baseline justify-center gap-2">
        <span className={featured ? 'text-4xl sm:text-5xl font-black tabular-nums' : 'text-xl sm:text-2xl font-black tabular-nums'}
          style={{ color: accent }}>{position}</span>
        <h3 className={featured ? 'text-base sm:text-lg font-bold leading-snug' : 'text-xs sm:text-sm font-bold leading-snug'}>{film.movie_title}</h3>
      </div>
      <p className={featured ? 'mt-2 text-xs' : 'mt-1 text-[10px] sm:text-xs'} style={{ color: muted }}>
        <span className="font-bold" style={{ color: accent }}>{film.points} pts</span>
        <span className="mx-2">·</span>
        {film.memberCount} {film.memberCount === 1 ? 'member' : 'members'}
      </p>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-2xl border" style={{ borderColor: ink, background: paper, color: ink }}>
      <div className="p-5 sm:p-7" style={{ background: '#252923', color: paper }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-bold uppercase tracking-[.22em]" style={{ color: '#D8D0C2' }}>The Collective Ranking</p>
          <span className="rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ borderColor: '#B64D36', color: '#F4F0E7' }}>Live</span>
        </div>
        <h2 className="mt-3 text-2xl sm:text-3xl md:text-4xl font-bold uppercase leading-none tracking-widest flex flex-col gap-1"
          style={{ fontFamily: "'Syncopate', sans-serif" }}>
          <span style={{ color: '#B64D36' }}>Cubbon Movie Club's</span>
          <span style={{ color: '#F4F0E7' }}>Best of 2026</span>
        </h2>
        <p className="mt-3 text-xs" style={{ color: '#D8D0C2' }}>
          {memberCount ? 'The club’s collective ranking, shaped by ' + memberCount + (memberCount === 1 ? ' member’s list.' : ' members’ lists.') : 'The collective ranking will take shape as members submit their lists.'}
        </p>
      </div>

      <div className="p-4 sm:p-6">
        {loading && <p className="py-6 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Calculating the club ranking…</p>}
        {error && <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line }}>{error}</p>}
        {!loading && !error && rankings.length === 0 && (
          <div className="rounded-xl border border-dashed p-6 text-center" style={{ borderColor: line }}>
            <p className="font-bold">The race for the Top 10 starts here.</p>
            <p className="mt-1 text-xs" style={{ color: muted }}>The first complete member list will set the collective ranking in motion.</p>
          </div>
        )}
        {!loading && !error && rankings.length > 0 && (
          <div>
            {poster(rankings[0], 'mx-auto block w-full max-w-[230px] sm:max-w-[260px] max-h-[390px] rounded-md shadow-sm')}
            {filmDetails(rankings[0], 1, true)}
            {rankings.length > 1 && (
              <div className="mt-8 border-t pt-6" style={{ borderColor: line }}>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-7 md:gap-x-8 md:gap-y-9">
                  {rankings.slice(1).map((film, index) => (
                    <article key={film.key} className="min-w-0 text-center">
                      {poster(film, 'mx-auto block w-full max-w-[190px] aspect-[2/3] rounded-md')}
                      {filmDetails(film, index + 2)}
                    </article>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <p className="mt-6 border-t pt-3 text-[10px]" style={{ borderColor: line, color: muted }}>
          Points: 1st = 10, 2nd = 9, continuing down to 10th = 1. Ties are broken by member count, then No. 1 votes.
        </p>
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
      <div className="border-b pb-3" style={{ borderColor: ink }}>
        <h2 className="text-xl md:text-2xl font-black uppercase tracking-[-.03em]" style={{ fontFamily: "'Syncopate', sans-serif" }}>THE MEMBERS' TOP 10s</h2>
        <p className="mt-1 text-xs" style={{ color: muted }}>The films that made everyone's year.</p>
      </div>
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
                        <span className="text-2xl font-black tabular-nums" style={{ color: accent }}>1</span>
                        <span className="text-base md:text-lg font-bold">{first.movie_title}</span>
                      </div>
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
                            <span className="shrink-0 text-base md:text-lg font-black tabular-nums" style={{ color: accent }}>{item.position || index + 2}</span>
                            <span className="min-w-0 text-xs md:text-sm font-semibold leading-snug">{item.movie_title}</span>
                          </div>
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
