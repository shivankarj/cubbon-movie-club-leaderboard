import React from 'react';

function ProjectorArtwork() {
  return (
    <div className="cmc-hero-art" aria-hidden="true">
      <div className="cmc-hero-sun" />
      <svg className="cmc-projector-svg" viewBox="0 0 520 430" role="presentation">
        <g fill="none" stroke="#30231d" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round">
          <circle cx="282" cy="112" r="82" fill="#30231d" />
          <circle cx="282" cy="112" r="63" stroke="#d5b78a" strokeWidth="5" />
          <circle cx="282" cy="112" r="16" fill="#d5b78a" stroke="none" />
          <path d="M282 50v46m0 32v46m-62-62h46m32 0h46M238 68l32 32m24 24 32 32m0-88-32 32m-24 24-32 32" stroke="#d5b78a" strokeWidth="12" />
          <path d="M215 196h150l38 62H180z" fill="#493328" />
          <path d="M236 196v-36h104v36M365 214l58-30v66l-58-22" fill="#493328" />
          <path d="M252 260l-38 138m116-138 38 138m-115-85h76" />
          <path d="M177 257l-75 40m75-40 35 2" />
        </g>
        <path d="M408 208L520 142v150l-112-60z" fill="#f4dcb4" opacity=".28" />
        <path d="M175 396h222" stroke="#30231d" strokeWidth="10" strokeLinecap="round" />
      </svg>
      <div className="cmc-hero-filmstrip"><span /><span /><span /><span /><span /><span /></div>
      <div className="cmc-hero-art-caption">A YEAR IN FILM · VOL. 01</div>
    </div>
  );
}

export default function FinalListHero({ onLogMovie, onPickTop10 }) {
  return (
    <section className="cmc-hero" aria-labelledby="cmc-hero-title">
      <div className="cmc-hero-copy">
        <div className="cmc-eyebrow">CUBBON MOVIE CLUB <i /> 2026 EDITION</div>
        <h1 id="cmc-hero-title"><span>THE</span><span>FINAL</span><span>LIST<span className="cmc-hero-year">2026</span></span></h1>
        <div className="cmc-hero-deck">OUR COLLECTIVE<br />FILM ANNUAL</div>
        <p>Log the movies you watch in December and pick your Top 10 Films of the Year.</p>
        <div className="cmc-hero-actions">
          <button type="button" className="cmc-button-primary" onClick={onLogMovie}>▧ &nbsp; Log a Movie</button>
          <button type="button" className="cmc-button-secondary" onClick={onPickTop10}>☆ &nbsp; Pick Your Top 10</button>
        </div>
      </div>
      <ProjectorArtwork />
      <div className="cmc-hero-edition">THE CLUB RECORD <b>2026</b></div>
    </section>
  );
}
