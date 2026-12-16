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
    items.forEach(item => {
      (grouped[item.list_id] ||= []).push(item);
    });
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

  return (
    <section className="space-y-5" style={{ color: ink }}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.22em]" style={{ color: accent }}>The Final List · 2026</p>
          <h2 className="mt-1 text-2xl md:text-3xl font-black uppercase tracking-[-.04em]" style={{ fontFamily: "'Syncopate', sans-serif" }}>MEMBER TOP 10s</h2>
          <p className="mt-1 text-xs" style={{ color: muted }}>The films that made everyone's year.</p>
        </div>
        <span className="text-xs font-bold" style={{ color: muted }}>
          {lists.length} {lists.length === 1 ? 'list' : 'lists'} submitted
        </span>
      </div>

      {loading && (
        <p className="py-8 text-center text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>
          Loading submitted lists…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: line, background: paper }}>
          {error}
        </p>
      )}
      {!loading && !error && alphabeticalLists.length === 0 && (
        <div className="rounded-xl border p-6 text-center" style={{ background: paper, borderColor: line }}>
          <h3 className="font-bold">The lists are taking shape.</h3>
          <p className="mt-1 text-sm" style={{ color: muted }}>Member Top 10s will appear here once they are submitted.</p>
        </div>
      )}

      {!loading && !error && alphabeticalLists.length > 0 && (
        <div className="space-y-7">
          {alphabeticalLists.map((list, listIndex) => {
            const member = memberById[list.member_id];
            const memberItems = itemsByList[list.id] || [];
            return (
              <article key={list.id} className="overflow-hidden rounded-xl border" style={{ borderColor: line, background: paper }}>
                <header className="flex items-center gap-3 border-b px-4 py-4 md:px-5" style={{ borderColor: line }}>
                  <span className="text-2xl font-black tabular-nums" style={{ color: accent }}>
                    {String(listIndex + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg md:text-xl font-black">{member?.display_name || 'Club member'}</h3>
                    <p className="mt-1 text-[10px] uppercase tracking-wider" style={{ color: muted }}>
                      {memberItems.length} films ranked
                    </p>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: muted }}>2026</span>
                </header>

                <ol className="divide-y px-4 md:px-5" style={{ borderColor: line }}>
                  {memberItems.map((item, index) => (
                    <li key={item.id} className="flex items-center gap-3 py-3">
                      <span className="w-6 shrink-0 text-center text-sm font-black tabular-nums" style={{ color: accent }}>
                        {String(item.position || index + 1).padStart(2, '0')}
                      </span>
                      {item.poster_url ? (
                        <img src={item.poster_url} alt="" loading="lazy" className="h-16 w-11 shrink-0 rounded object-cover bg-white" />
                      ) : (
                        <div className="h-16 w-11 shrink-0 rounded flex items-center justify-center text-xs font-bold" style={{ background: line, color: muted }}>
                          {String(item.position || index + 1).padStart(2, '0')}
                        </div>
                      )}
                      <span className="min-w-0 flex-1 text-sm md:text-base font-semibold leading-snug">{item.movie_title}</span>
                      {item.imdb_url && (
                        <a href={item.imdb_url} target="_blank" rel="noreferrer" className="shrink-0 text-[10px] underline" style={{ color: muted }}>
                          IMDb
                        </a>
                      )}
                    </li>
                  ))}
                  {memberItems.length === 0 && (
                    <li className="py-4 text-xs" style={{ color: muted }}>No films found in this list.</li>
                  )}
                </ol>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
