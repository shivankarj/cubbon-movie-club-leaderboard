import React, { useMemo, useState } from 'react';

const ink = '#252923';
const paper = '#F4F0E7';
const muted = '#77766E';
const accent = '#B64D36';
const line = '#D8D0C2';

export default function FinalListHome({ logs = [], onSelectUser }) {
  const [sortBy, setSortBy] = useState('points');
  const members = useMemo(() => {
    const map = new Map();
    logs.forEach((log) => {
      const name = (log.name || 'Anonymous').trim();
      if (!map.has(name)) map.set(name, { name, count: 0, points: 0, movies: [] });
      const member = map.get(name);
      member.count += 1;
      member.points += Number(log.points) || 1;
      member.movies.push(log);
    });
    return [...map.values()].sort((a, b) =>
      sortBy === 'points'
        ? (b.points - a.points || b.count - a.count)
        : (b.count - a.count || b.points - a.points)
    );
  }, [logs, sortBy]);

  const topTen = members.slice(0, 10);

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

      <p className="px-3 py-2 text-[10px] leading-relaxed border" style={{ background: "#FFF8E9", borderColor: "#E4D4B7", color: "#7A6344", fontFamily: "Arial, sans-serif" }}>PREVIEW NOTE · The leaderboard is temporarily reading the existing November log feed. We will connect the full 2026 annual data once the December data source is confirmed.</p>

      <section className="px-1">
        <div className="flex items-end justify-between gap-3 border-b pb-3" style={{ borderColor: ink }}>
          <div><p className="text-[10px] uppercase tracking-[.25em]" style={{ color: accent, fontFamily: 'Arial, sans-serif' }}>The scoreboard</p><h2 className="text-3xl sm:text-4xl mt-1">The leaderboard</h2></div>
          <span className="text-xs" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>{members.length} members</span>
        </div>
        <div className="flex justify-end gap-2 py-3 text-[10px] uppercase tracking-widest" style={{ fontFamily: 'Arial, sans-serif' }}>
          <button onClick={() => setSortBy('points')} className="px-3 py-1.5 border" style={{ borderColor: sortBy === 'points' ? accent : line, color: sortBy === 'points' ? accent : muted }}>By points</button>
          <button onClick={() => setSortBy('films')} className="px-3 py-1.5 border" style={{ borderColor: sortBy === 'films' ? accent : line, color: sortBy === 'films' ? accent : muted }}>By films</button>
        </div>
        {topTen.length ? (
          <div>
            {topTen.map((member, index) => (
              <button key={member.name} onClick={() => onSelectUser && onSelectUser(member.name)} className="w-full grid grid-cols-[38px_1fr_auto_auto] sm:grid-cols-[52px_1fr_100px_100px] items-center gap-3 py-4 text-left border-b hover:bg-white/40 transition-colors" style={{ borderColor: line }}>
                <span className="text-2xl sm:text-3xl" style={{ color: index < 3 ? accent : '#A7A397' }}>{String(index + 1).padStart(2, '0')}</span>
                <span className="min-w-0"><span className="block text-base sm:text-xl truncate">{member.name}</span><span className="text-[10px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>{member.count} films logged</span></span>
                <span className="text-right"><strong className="block text-xl sm:text-2xl font-normal">{member.points}</strong><small className="text-[9px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Points</small></span>
                <span className="hidden sm:block text-right"><strong className="block text-xl font-normal">{member.count}</strong><small className="text-[9px] uppercase tracking-widest" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Films</small></span>
              </button>
            ))}
          </div>
        ) : <p className="py-10 text-center text-sm" style={{ color: muted }}>The leaderboard will take shape as films are added.</p>}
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
        <p className="mt-4 text-xs leading-relaxed" style={{ color: muted, fontFamily: 'Arial, sans-serif' }}>Member-curated lists will appear here once the Top 10 editor and saved lists are connected.</p>
      </section>
      <footer className="pt-5 border-t text-center text-[10px] uppercase tracking-[.25em]" style={{ borderColor: line, color: muted, fontFamily: 'Arial, sans-serif' }}>Watch well. Remember everything. · Cubbon Movie Club</footer>
    </div>
  );
}
