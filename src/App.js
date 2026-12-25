import React, { useState, useEffect, useRef, useMemo } from 'react';
import FinalListFeatures from './FinalListFeatures';
import PublicFinalLists, { CollectiveTop10 } from './PublicFinalLists';
import authClient from './supabaseAuthClient';

// Browser polyfill so browser runtimes never throw on process.env
if (typeof globalThis !== 'undefined' && !globalThis.process) {
  globalThis.process = { env: {} };
}

const DEFAULT_SUPABASE_URL = 'https://tbaqzcxftntsaoxjhvzw.supabase.co';

// Clean compile-time variable resolution for ES2015 / Webpack / CRA targets without import.meta
const LIVE_SUPABASE_URL =
  (typeof process !== 'undefined' && process.env && (process.env.REACT_APP_SUPABASE_URL || process.env.VITE_SUPABASE_URL)) ||
  DEFAULT_SUPABASE_URL;

const LIVE_SUPABASE_KEY =
  (typeof process !== 'undefined' && process.env && (process.env.REACT_APP_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY)) ||
  '';

const getLiveSupabaseUrl = () => LIVE_SUPABASE_URL;
const getLiveSupabaseKey = () => LIVE_SUPABASE_KEY;

// Dynamic fallback helper for optional metadata keys (TMDb / OMDb)
const getEnvVar = (viteKey, craKey, fallback = '') => {
  try {
    if (typeof process !== 'undefined' && process.env) {
      if (process.env[craKey]) return process.env[craKey];
      if (process.env[viteKey]) return process.env[viteKey];
    }
  } catch (e) {}
  return fallback;
};

// DYNAMIC RUNTIME SCRIPT LOADER (For html-to-image story generation)
const loadScript = (src) => {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') return resolve();
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
};

// Production Zero-Dependency Supabase Client (Strict Cloud Communication)
const createDirectSupabaseClient = (url) => {
  const cleanUrl = (url || '').replace(/\/+$/, '');

  return {
    from: (table) => ({
      select: async (cols = '*') => {
        const key = getLiveSupabaseKey();
        if (!key) {
          console.warn('Supabase Anon Key is not set in environment or configuration.');
          return { data: [], error: null };
        }
        try {
          const res = await fetch(`${cleanUrl}/rest/v1/${table}?select=${cols}`, {
            method: 'GET',
            headers: {
              apikey: key,
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({ message: res.statusText }));
            return { data: null, error: err };
          }
          const data = await res.json();
          return { data, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
      insert: async (rows) => {
        const key = getLiveSupabaseKey();
        if (!key) {
          return { data: null, error: new Error('Supabase Anon Key missing in environment.') };
        }
        try {
          const res = await fetch(`${cleanUrl}/rest/v1/${table}`, {
            method: 'POST',
            headers: {
              apikey: key,
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
              Prefer: 'return=representation',
            },
            body: JSON.stringify(rows),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({ message: res.statusText }));
            return { data: null, error: err };
          }
          const data = await res.json();
          return { data, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
      delete: () => ({
        eq: async (column, value) => {
          const key = getLiveSupabaseKey();
          if (!key) {
            return { data: null, error: new Error('Supabase Anon Key missing in environment.') };
          }
          try {
            const res = await fetch(`${cleanUrl}/rest/v1/${table}?${column}=eq.${encodeURIComponent(value)}`, {
              method: 'DELETE',
              headers: {
                apikey: key,
                Authorization: `Bearer ${key}`,
              },
            });
            if (!res.ok) {
              const err = await res.json().catch(() => ({ message: res.statusText }));
              return { data: null, error: err };
            }
            return { data: true, error: null };
          } catch (error) {
            return { data: null, error };
          }
        },
      }),
    }),
  };
};

const supabase = createDirectSupabaseClient(getLiveSupabaseUrl());

const INDIAN_ALLOWED_PLATFORMS = [
  'hotstar',
  'jiohotstar',
  'disney+ hotstar',
  'jiocinema',
  'jio cinema',
  'amazon prime video',
  'prime video',
  'amazon video',
  'netflix',
  'sonyliv',
  'sony liv',
  'zee5',
  'mubi',
  'apple tv+',
  'apple tv',
  'lionsgate play',
  'lionsgate',
  'aha',
  'sun nxt',
  'hoichoi',
  'manoramamax',
  'chaupal',
  'google play movies',
  'youtube',
];

const INDIAN_LANGUAGES = [
  'hindi', 'tamil', 'telugu', 'malayalam', 'kannada', 'bengali',
  'marathi', 'punjabi', 'gujarati', 'odia', 'assamese', 'urdu'
];

const ENGLISH_SPEAKING_COUNTRIES = [
  'united states', 'usa', 'united kingdom', 'uk', 'great britain',
  'canada', 'australia', 'new zealand', 'ireland'
];

const isIndianCinema = (languageStr = '', countryStr = '') => {
  const langLower = (languageStr || '').toLowerCase();
  const countryLower = (countryStr || '').toLowerCase();
  if (countryLower.includes('india')) return true;
  return INDIAN_LANGUAGES.some((lang) => langLower.includes(lang));
};

const isForeignCinema = (languageStr = '', countryStr = '', originalLanguage = '') => {
  if (isIndianCinema(languageStr, countryStr)) return false;

  const origLang = (originalLanguage || '').toLowerCase().trim();
  if (origLang && origLang !== 'en') return true;

  const langLower = (languageStr || '').toLowerCase();
  const countryLower = (countryStr || '').toLowerCase();

  const isNonEnglishCountry = countryLower.length > 0 &&
    !ENGLISH_SPEAKING_COUNTRIES.some((ec) => countryLower.includes(ec));
  if (isNonEnglishCountry) return true;

  const langs = langLower.split(',').map((l) => l.trim()).filter(Boolean);
  if (langs.length > 0 && !langs[0].includes('english')) return true;

  return false;
};

export const MYSTERY_TIERS = {
  MASTERMIND: { label: 'MASTERMIND', icon: '🧠', min: 20, color: '#B64D36', border: '#B64D36', bg: 'rgba(126, 34, 206, 0.2)' },
  SERIAL_KILLER: { label: 'SERIAL KILLER', icon: '🩸', min: 15, color: '#B64D36', border: '#B64D36', bg: 'rgba(107, 24, 32, 0.14)' },
  MURDERER: { label: 'MURDERER', icon: '🔪', min: 10, color: '#B64D36', border: '#252923', bg: 'rgba(34, 197, 94, 0.2)' },
  SUSPECT: { label: 'SUSPECT', icon: '🕵️', min: 5, color: '#B64D36', border: '#D8D0C2', bg: 'rgba(201, 169, 107, 0.2)' },
  EYE_WITNESS: { label: 'EYEWITNESS', icon: '👁️', min: 0, color: '#252923', border: '#252923', bg: 'rgba(71, 85, 105, 0.2)' },
};

export const getMemberTier = (filmCount) => {
  const count = Number(filmCount) || 0;
  if (count >= 20) return MYSTERY_TIERS.MASTERMIND;
  if (count >= 15) return MYSTERY_TIERS.SERIAL_KILLER;
  if (count >= 10) return MYSTERY_TIERS.MURDERER;
  if (count >= 5) return MYSTERY_TIERS.SUSPECT;
  return MYSTERY_TIERS.EYE_WITNESS;
};

const getMemberAvatarForExport = (name) => {
  const safeSeed = name ? `mystery-month-${name.trim().toLowerCase()}` : 'mystery-month-jack-o-lantern';
  // weserv requires an absolute source URL. Passing a hostname-only path can
  // make the proxy resolve/cache the same fallback image for different seeds.
  const sourceUrl = `https://robohash.org/${encodeURIComponent(safeSeed)}.png?set=set4&size=120x120`;
  return `https://images.weserv.nl/?url=${encodeURIComponent(sourceUrl)}&w=120&h=120&fit=cover`;
};

const getMemberAvatar = (name) => {
  const safeSeed = name ? `mystery-month-${name.trim().toLowerCase()}` : 'mystery-month-jack-o-lantern';
  return `https://robohash.org/${encodeURIComponent(safeSeed)}?set=set4&size=120x120`;
};

const MoviePoster = ({ src, title, className, style }) => {
  const [imgError, setImgError] = useState(false);

  if (!src || src === 'N/A' || imgError) {
    return (
      <div
        className={className}
        style={{
          ...style,
          backgroundColor: '#252923',
          border: '1px solid #252923',
          borderRadius: '8px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '12px',
          textAlign: 'center',
          boxSizing: 'border-box',
        }}
      >
        <span style={{ fontSize: '24px', marginBottom: '6px' }}>🎃</span>
        <span style={{ fontSize: '11px', fontWeight: '800', color: '#D8D0C2', lineHeight: '1.2' }}>
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      crossOrigin="anonymous"
      src={src}
      alt={title}
      className={className}
      style={style}
      onError={() => setImgError(true)}
      loading="lazy"
    />
  );
};

export default function App() {
  const [bannerImage] = useState(() => {
    const bannerImages = [
      '/banners/banner-01.jpg',
      '/banners/banner-02.jpg',
      '/banners/banner-03.jpg',
      '/banners/banner-04.jpg',
      '/banners/banner-05.jpg',
      '/banners/banner-06.jpg',
      '/banners/banner-07.jpg',
    ];
    return bannerImages[Math.floor(Math.random() * bannerImages.length)];
  });

  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [currentPage, setCurrentPage] = useState('public');
  const [publicTab, setPublicTab] = useState('home');

  const [selectedUser, setSelectedUser] = useState(null);

  // Authentication States
  const [passwordInput, setPasswordInput] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [authError, setAuthError] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Form Submission & Auto-Detection States
  const [memberName, setMemberName] = useState('');
  const [movieTitle, setMovieTitle] = useState('');
  const [customPosterUrl, setCustomPosterUrl] = useState('');
  const [imdbLink, setImdbLink] = useState('');
  const [memberReview, setMemberReview] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scannedMovieData, setScannedMovieData] = useState(null);
  const [scannedWatchProviders, setScannedWatchProviders] = useState([]);
  const [providerLookupStatus, setProviderLookupStatus] = useState('idle');
  const [providerLookupMessage, setProviderLookupMessage] = useState('');
  const [customProviderText, setCustomProviderText] = useState('');

  // Stackable Halloween Bonus States
  const [bonusClassic, setBonusClassic] = useState(false);
  const [bonusIndian, setBonusIndian] = useState(false);
  const [bonusForeign, setBonusForeign] = useState(false);
  const [bonusUnderrated, setBonusUnderrated] = useState(false);
  const [bonusTheatre, setBonusTheatre] = useState(false);

  // Filter & Leaderboard Sort States
  const [selectedMemberFilter, setSelectedMemberFilter] = useState('');
  const [sortByRating, setSortByRating] = useState(false);
  const [leaderboardSort, setLeaderboardSort] = useState('points'); // 'points' | 'films'

  // Exporter Refs & States
  const exportPointsRefPart1 = useRef(null);
  const exportPointsRefPart2 = useRef(null);
  const exportPointsRefPart3 = useRef(null);
  const exportPointsRefPart4 = useRef(null);
  const exportFilmsRefPart1 = useRef(null);
  const exportFilmsRefPart2 = useRef(null);
  const exportFilmsRefPart3 = useRef(null);
  const exportFilmsRefPart4 = useRef(null);
  const memberExportCardRefs = useRef([]);
  const [isExporting, setIsExporting] = useState(false);
  const [exportType, setExportType] = useState(null);
  const [isMemberExporting, setIsMemberExporting] = useState(false);

  // In-App Notification / Dialog States
  const [toastMessage, setToastMessage] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const showToast = (text, type = 'info') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  const calculatedPoints =
    1 +
    (bonusClassic ? 2 : 0) +
    (bonusIndian ? 2 : 0) +
    (bonusForeign ? 2 : 0) +
    (bonusUnderrated ? 2 : 0) +
    (bonusTheatre ? 5 : 0);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      // Set Halloween Page Title
      document.title = 'Cubbon Movie Club | The Final List 2026';

      // The Final List clapperboard favicon
      const clapperboardSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" font-size="82">🎬</text></svg>`;
      const faviconUrl = `data:image/svg+xml,${encodeURIComponent(clapperboardSvg)}`;

      const icons = document.querySelectorAll("link[rel*='icon']");
      if (icons.length > 0) {
        icons.forEach((icon) => {
          icon.type = 'image/svg+xml';
          icon.href = faviconUrl;
        });
      } else {
        const favicon = document.createElement('link');
        favicon.rel = 'icon';
        favicon.type = 'image/svg+xml';
        favicon.href = faviconUrl;
        document.head.appendChild(favicon);
      }

      // Inject club typography
      const fontId = 'cubbon-google-fonts';
      if (!document.getElementById(fontId)) {
        const link = document.createElement('link');
        link.id = fontId;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Syncopate:wght@700;800&family=Space+Grotesk:wght@500;700&display=swap';
        document.head.appendChild(link);
      }
    }

    loadScript('https://cdnjs.cloudflare.com/ajax/libs/html-to-image/1.11.11/html-to-image.min.js').catch((err) =>
      console.warn('Preloading html-to-image CDN:', err)
    );
  }, []);

  useEffect(() => {
    let active = true;
    authClient.auth.getSession().then(async ({ data }) => {
      if (!active || !data.session) return;
      const { data: isAdmin } = await authClient.rpc('is_club_admin');
      if (active && isAdmin) setIsAuthenticated(true);
    });
    const { data: listener } = authClient.auth.onAuthStateChange(async (_event, session) => {
      if (!session) { setIsAuthenticated(false); return; }
      const { data: isAdmin } = await authClient.rpc('is_club_admin');
      if (active) setIsAuthenticated(Boolean(isAdmin));
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    fetchLiveLogs();
  }, []);

  async function fetchLiveLogs() {
    try {
      setLoading(true);
      const { data, error } = await supabase.from('movie_logs_december').select('*');

      if (error) {
        console.error('Supabase query error:', error.message);
        showToast('Database error: ' + error.message, 'error');
        setLogs([]);
        return;
      }

      // Sort newest entries strictly first based on created_at or id
      const sortedData = (data || []).sort((a, b) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });

      setLogs(sortedData);
    } catch (err) {
      console.error('Database connection error: ', err.message);
      showToast('Database connection failed', 'error');
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }

  const fetchWithTimeout = async (url, timeoutMs = 15000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const fetchWatchProviders = async (imdbId, directTmdbId = null, fallbackTitle = '') => {
    const tmdbApiKey = getEnvVar('VITE_TMDB_KEY', 'REACT_APP_TMDB_API_KEY', '');

    setProviderLookupStatus('loading');
    setProviderLookupMessage('Checking TMDb availability for India…');

    if (!tmdbApiKey) {
      const message = 'TMDb API key is missing from this deployment. Add REACT_APP_TMDB_API_KEY in Vercel and redeploy.';
      console.error(message);
      setProviderLookupStatus('error');
      setProviderLookupMessage(message);
      return [];
    }

    try {
      let resolvedTmdbId = directTmdbId;

      // Resolve the TMDb movie ID only when the metadata lookup did not provide one.
      if (!resolvedTmdbId && imdbId) {
        const findRes = await fetchWithTimeout(
          `https://api.themoviedb.org/3/find/${imdbId}?api_key=${tmdbApiKey}&external_source=imdb_id`
        );
        if (!findRes.ok) {
          const errorBody = await findRes.text();
          throw new Error(`TMDb ID lookup failed (HTTP ${findRes.status}): ${errorBody.slice(0, 180)}`);
        }
        const findData = await findRes.json();
        const match = findData.movie_results?.[0];
        if (match?.id) resolvedTmdbId = match.id;
      }

      // Fall back to a title search only if IMDb matching did not find a movie.
      if (!resolvedTmdbId && fallbackTitle) {
        const searchRes = await fetchWithTimeout(
          `https://api.themoviedb.org/3/search/movie?api_key=${tmdbApiKey}&query=${encodeURIComponent(fallbackTitle)}&include_adult=true`
        );
        if (!searchRes.ok) {
          const errorBody = await searchRes.text();
          throw new Error(`TMDb title search failed (HTTP ${searchRes.status}): ${errorBody.slice(0, 180)}`);
        }
        const searchData = await searchRes.json();
        const results = searchData.results || [];
        if (results.length > 0) resolvedTmdbId = results[0].id;
      }

      if (!resolvedTmdbId) {
        const message = 'TMDb could not match this film to a movie record, so streaming availability could not be checked.';
        console.info(message);
        setProviderLookupStatus('empty');
        setProviderLookupMessage(message);
        return [];
      }

      const providerRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/movie/${resolvedTmdbId}/watch/providers?api_key=${tmdbApiKey}`
      );
      if (!providerRes.ok) {
        const errorBody = await providerRes.text();
        throw new Error(`TMDb watch-provider request failed (HTTP ${providerRes.status}): ${errorBody.slice(0, 180)}`);
      }

      const providerData = await providerRes.json();
      const resultsIN = providerData.results?.IN;

      if (!resultsIN) {
        const message = 'TMDb has no India-specific streaming availability listed for this film.';
        console.info(message, { tmdbMovieId: resolvedTmdbId, availableRegions: Object.keys(providerData.results || {}) });
        setProviderLookupStatus('empty');
        setProviderLookupMessage(message);
        return [];
      }

      // Include streaming, free/ad-supported, rental and purchase services.
      const rawProviders = [
        ...(resultsIN.flatrate || []),
        ...(resultsIN.free || []),
        ...(resultsIN.ads || []),
        ...(resultsIN.rent || []),
        ...(resultsIN.buy || []),
      ];

      const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w92';
      const providerList = [];
      const seenNames = new Set();

      for (const item of rawProviders) {
        const rawName = (item.provider_name || '').trim();
        const lowerName = rawName.toLowerCase();
        let displayName = rawName;
        if (lowerName === 'amazon video' || lowerName.includes('amazon prime')) displayName = 'Prime';
        if (lowerName.includes('apple tv')) displayName = 'Apple TV';

        const matchesIndianWhitelist = INDIAN_ALLOWED_PLATFORMS.some((allowed) => {
          const allowedName = allowed.toLowerCase().trim();
          return lowerName.includes(allowedName) || allowedName.includes(lowerName);
        });

        if (matchesIndianWhitelist && !seenNames.has(displayName)) {
          seenNames.add(displayName);
          providerList.push(JSON.stringify({
            name: displayName,
            logo: item.logo_path ? `${TMDB_IMAGE_BASE}${item.logo_path}` : null,
          }));
        }
      }

      if (providerList.length > 0) {
        setProviderLookupStatus('success');
        setProviderLookupMessage(`Found ${providerList.length} India streaming option${providerList.length === 1 ? '' : 's'}.`);
        console.info('TMDb streaming providers found:', { tmdbMovieId: resolvedTmdbId, providerCount: providerList.length });
        return providerList;
      }

      const message = rawProviders.length > 0
        ? 'TMDb returned India providers, but none matched the app’s supported-platform list. You can add a service manually.'
        : 'TMDb returned no streaming, rental or purchase options for India.';
      console.info(message, { tmdbMovieId: resolvedTmdbId, providerCount: rawProviders.length });
      setProviderLookupStatus('empty');
      setProviderLookupMessage(message);
      return [];
    } catch (err) {
      const message = err.name === 'AbortError'
        ? 'TMDb streaming lookup timed out. You can add a service manually.'
        : `TMDb streaming lookup failed: ${err.message}`;
      console.error('TMDb streaming provider lookup failed:', err);
      setProviderLookupStatus('error');
      setProviderLookupMessage(message);
      return [];
    }
  };

  const handleScanMetadata = async () => {
    const rawLink = imdbLink.trim();
    const rawTitle = movieTitle.trim();

    if (!rawLink && !rawTitle) {
      showToast('Please enter an IMDb link or movie title to fetch.', 'warning');
      return;
    }

    try {
      setIsScanning(true);
      setScannedMovieData(null);
      setScannedWatchProviders([]);
      setProviderLookupStatus('idle');
      setProviderLookupMessage('');
      setBonusClassic(false);
      setBonusIndian(false);
      setBonusForeign(false);
      setBonusUnderrated(false);
      setBonusTheatre(false);

      const envTmdb = getEnvVar('VITE_TMDB_KEY', 'REACT_APP_TMDB_API_KEY', '');
      const tmdbApiKey = envTmdb;

      const envOmdb = getEnvVar('VITE_OMDB_KEY', 'REACT_APP_OMDB_API_KEY', '');
      const omdbKeys = [envOmdb, 'b6003d8a', '4f458a6f', 'b8a531b7'].filter(Boolean);

      let detectedImdbId = '';
      const linkMatch = rawLink.match(/tt\d{7,8}/i);
      const titleMatch = rawTitle.match(/tt\d{7,8}/i);

      if (linkMatch) detectedImdbId = linkMatch[0];
      else if (titleMatch) detectedImdbId = titleMatch[0];

      let movieFound = false;
      let title = rawTitle;
      let year = '';
      let genre = 'Horror';
      let director = 'N/A';
      let stars = 'N/A';
      let rating = '★ —';
      let poster = '';
      let plot = '';
      let language = '';
      let originalLanguage = '';
      let country = '';
      let imdbVotesCount = 0;
      let tmdbMovieId = null;

      // 1. TMDb /find via IMDb ID
      if (detectedImdbId && tmdbApiKey) {
        try {
          const findRes = await fetchWithTimeout(
            `https://api.themoviedb.org/3/find/${detectedImdbId}?api_key=${tmdbApiKey}&external_source=imdb_id`
          );
          const findData = await findRes.json();
          const hit = findData.movie_results?.[0] || findData.tv_results?.[0];
          if (hit) {
            tmdbMovieId = hit.id;
            title = hit.title || hit.name || title;
            year = hit.release_date ? hit.release_date.split('-')[0] : '';
            plot = hit.overview || '';
            poster = hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
            rating = hit.vote_average ? `★ ${hit.vote_average.toFixed(1)}` : rating;
            originalLanguage = hit.original_language || '';
            language = originalLanguage;
            imdbVotesCount = hit.vote_count || 0;
            movieFound = true;
          }
        } catch (findErr) {
          console.warn('TMDb /find notice:', findErr);
        }
      }

      // 2. TMDb search fallback by title
      if (!movieFound && title && tmdbApiKey) {
        try {
          const searchRes = await fetchWithTimeout(
            `https://api.themoviedb.org/3/search/movie?api_key=${tmdbApiKey}&query=${encodeURIComponent(
              title
            )}&include_adult=true`
          );
          const searchData = await searchRes.json();
          const results = searchData.results || [];
          const hit = results.find((m) => m.title.toLowerCase() === title.toLowerCase()) || results[0];
          if (hit) {
            tmdbMovieId = hit.id;
            title = hit.title || title;
            year = hit.release_date ? hit.release_date.split('-')[0] : '';
            plot = hit.overview || '';
            poster = hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
            rating = hit.vote_average ? `★ ${hit.vote_average.toFixed(1)}` : rating;
            originalLanguage = hit.original_language || '';
            language = originalLanguage;
            imdbVotesCount = hit.vote_count || 0;
            movieFound = true;
          }
        } catch (searchErr) {
          console.warn('TMDb title search notice:', searchErr);
        }
      }

      // 3. TMDb detailed credits & details
      if (tmdbMovieId && tmdbApiKey) {
        try {
          const detailsRes = await fetchWithTimeout(
            `https://api.themoviedb.org/3/movie/${tmdbMovieId}?api_key=${tmdbApiKey}&append_to_response=credits`
          );
          const detailsData = await detailsRes.json();
          if (detailsData) {
            title = detailsData.title || title;
            year = detailsData.release_date ? detailsData.release_date.split('-')[0] : year;
            genre = detailsData.genres ? detailsData.genres.map((g) => g.name).join(', ') : genre;
            plot = detailsData.overview || plot;
            if (detailsData.original_language) originalLanguage = detailsData.original_language;
            if (detailsData.imdb_id) detectedImdbId = detailsData.imdb_id;
            if (detailsData.production_countries) {
              country = detailsData.production_countries.map((c) => c.name).join(', ');
            }
            if (detailsData.credits?.crew) {
              const dirObj = detailsData.credits.crew.find((p) => p.job === 'Director');
              if (dirObj) director = dirObj.name;
            }
            if (detailsData.credits?.cast) {
              stars = detailsData.credits.cast.slice(0, 4).map((c) => c.name).join(', ');
            }
          }
        } catch (detailsErr) {
          console.warn('TMDb detailed credits notice:', detailsErr);
        }
      }

      // 4. Enrich ratings and votes via OMDb
      for (const k of omdbKeys) {
        try {
          const omdbUrl = detectedImdbId
            ? `https://www.omdbapi.com/?apikey=${k}&i=${detectedImdbId}&plot=short`
            : `https://www.omdbapi.com/?apikey=${k}&t=${encodeURIComponent(title)}&plot=short`;

          const res = await fetchWithTimeout(omdbUrl);
          const data = await res.json();

          if (data && data.Response === 'True') {
            title = data.Title || title;
            year = data.Year || year;
            genre = data.Genre || genre;
            director = data.Director && data.Director !== 'N/A' ? data.Director : director;
            stars = data.Actors && data.Actors !== 'N/A' ? data.Actors : stars;
            rating = data.imdbRating && data.imdbRating !== 'N/A' ? `★ ${data.imdbRating}` : rating;
            if (data.Poster && data.Poster !== 'N/A') poster = data.Poster;
            if (data.Plot && data.Plot !== 'N/A') plot = data.Plot;
            if (data.Language) language = data.Language;
            if (data.Country) country = data.Country;
            if (data.imdbID) detectedImdbId = data.imdbID;

            if (data.imdbVotes && data.imdbVotes !== 'N/A') {
              imdbVotesCount = parseInt(data.imdbVotes.replace(/,/g, ''), 10) || imdbVotesCount;
            }

            movieFound = true;
            break;
          }
        } catch (omdbErr) {
          console.warn('OMDb attempt notice:', omdbErr);
        }
      }

      if (!movieFound) {
        showToast('Could not find film. Please check the IMDb link or title.', 'error');
        return;
      }

      // Automated Bounty Rules
      const releaseYear = parseInt(year, 10);
      const isClassic = !isNaN(releaseYear) && releaseYear < 1990;
      const isInd = isIndianCinema(language, country);
      const isFor = isForeignCinema(language, country, originalLanguage);
      const isUnder = !isNaN(imdbVotesCount) && imdbVotesCount > 0 && imdbVotesCount < 30000;

      setBonusClassic(isClassic);
      setBonusIndian(isInd);
      setBonusForeign(isFor);
      setBonusUnderrated(isUnder);

      const resolvedImdbUrl = detectedImdbId
        ? `https://www.imdb.com/title/${detectedImdbId}`
        : rawLink || `https://www.imdb.com/find/?q=${encodeURIComponent(title)}`;

      // Show the movie metadata and points immediately. Streaming providers are
      // optional enrichment and must never keep the Fetch & Points button waiting.
      setScannedMovieData({
        title,
        year,
        genre,
        director,
        stars,
        rating,
        poster,
        imdb: resolvedImdbUrl,
        plot,
        language,
        country,
        imdbID: detectedImdbId,
        votes: imdbVotesCount ? imdbVotesCount.toLocaleString() : 'N/A',
      });

      setMovieTitle(title);
      if (detectedImdbId && !rawLink.includes('imdb.com/title/')) {
        setImdbLink(`https://www.imdb.com/title/${detectedImdbId}/`);
      }

      const totalBonusCount = (isClassic ? 1 : 0) + (isInd ? 1 : 0) + (isFor ? 1 : 0) + (isUnder ? 1 : 0);
      showToast(`🎯 Loaded "${title}" (${year}) — ${1 + totalBonusCount * 2} Points!`, 'success');

      setIsScanning(false);
      fetchWatchProviders(detectedImdbId, tmdbMovieId, title)
        .then(setScannedWatchProviders)
        .catch((providerErr) => {
          console.error('Unexpected streaming provider lookup error:', providerErr);
          setScannedWatchProviders([]);
          setProviderLookupStatus('error');
          setProviderLookupMessage(`Streaming lookup failed unexpectedly: ${providerErr.message}`);
        });
    } catch (err) {
      console.error('Scan error:', err);
      showToast('Failed to fetch movie metadata.', 'error');
    } finally {
      setIsScanning(false);
    }
  };

  const toggleWatchProvider = (platformName, defaultLogo = null) => {
    setScannedWatchProviders((prev) => {
      const exists = prev.some((item) => {
        let obj = item;
        if (typeof item === 'string') {
          try { obj = JSON.parse(item); } catch (e) { obj = { name: item }; }
        }
        return obj?.name?.toLowerCase() === platformName.toLowerCase();
      });

      if (exists) {
        return prev.filter((item) => {
          let obj = item;
          if (typeof item === 'string') {
            try { obj = JSON.parse(item); } catch (e) { obj = { name: item }; }
          }
          return obj?.name?.toLowerCase() !== platformName.toLowerCase();
        });
      } else {
        return [...prev, JSON.stringify({ name: platformName, logo: defaultLogo })];
      }
    });
  };

  const addCustomProvider = (name) => {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    toggleWatchProvider(cleanName, null);
    setCustomProviderText('');
  };

  const memberStats = useMemo(() => {
    return logs.reduce((acc, log) => {
      const rawName = log.name ? log.name.trim() : 'Anonymous';
      if (!acc[rawName]) {
        acc[rawName] = { name: rawName, count: 0, points: 0, movies: [] };
      }
      acc[rawName].count += 1;
      acc[rawName].points += Number(log.points) || 1;
      acc[rawName].movies.push({ title: log.movie, poster: log.poster, rating: log.rating, points: log.points });
      return acc;
    }, {});
  }, [logs]);

  const leaderboard = useMemo(() => {
    return Object.values(memberStats).sort((a, b) => {
      if (leaderboardSort === 'points') {
        return b.points !== a.points ? b.points - a.points : b.count - a.count;
      } else {
        return b.count !== a.count ? b.count - a.count : b.points - a.points;
      }
    });
  }, [memberStats, leaderboardSort]);

  const leaderboardByPoints = useMemo(() => {
    return Object.values(memberStats).sort((a, b) => {
      return b.points !== a.points ? b.points - a.points : b.count - a.count;
    });
  }, [memberStats]);

  const leaderboardByFilms = useMemo(() => {
    return Object.values(memberStats).sort((a, b) => {
      return b.count !== a.count ? b.count - a.count : b.points - a.points;
    });
  }, [memberStats]);

  const uniqueMembers = useMemo(() => {
    return [...new Set(logs.map((log) => log.name))].sort();
  }, [logs]);

  const processedLogs = useMemo(() => {
    return logs
      .filter((log) => (selectedMemberFilter ? log.name === selectedMemberFilter : true))
      .sort((a, b) => {
        if (!sortByRating) return 0;
        const parseRating = (r) => {
          if (!r) return 0;
          const val = parseFloat(r.replace(/[^0-9.]/g, ''));
          return isNaN(val) ? 0 : val;
        };
        return parseRating(b.rating) - parseRating(a.rating);
      });
  }, [logs, selectedMemberFilter, sortByRating]);

  const selectedMemberLogs = useMemo(() => {
    return logs.filter((log) => log.name === selectedUser);
  }, [logs, selectedUser]);

  const captureElementToJpeg = async (element) => {
    if (!element) return null;

    // Wait for web fonts and inline images before capture.
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const inlineImages = Array.from(element.querySelectorAll('img'));
    await Promise.all(inlineImages.map((img) => {
      // A completed image is settled even when it failed (naturalWidth === 0).
      // Do not wait for an error event that may already have fired.
      if (img.complete) {
        if (img.naturalWidth === 0) {
          console.warn('[Leaderboard export] Skipping an image that failed to load:', {
            alt: img.alt,
            src: img.getAttribute('src'),
            currentSrc: img.currentSrc,
          });
        }
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          img.removeEventListener('load', finish);
          img.removeEventListener('error', onError);
          resolve();
        };
        const onError = () => {
          console.warn('[Leaderboard export] An inline image failed before capture:', {
            alt: img.alt,
            src: img.getAttribute('src'),
            currentSrc: img.currentSrc,
          });
          finish();
        };
        const timeoutId = setTimeout(() => {
          console.warn('[Leaderboard export] Timed out waiting for an image:', img.getAttribute('src'));
          finish();
        }, 10000);

        img.addEventListener('load', finish, { once: true });
        img.addEventListener('error', onError, { once: true });
      });
    }));

    // Inline each export avatar before html-to-image clones the slide.
    // This avoids cross-slide URL/cache collisions in its cloned image nodes.
    const avatarSrcRestores = [];
    for (const img of element.querySelectorAll('img[data-export-avatar="true"]')) {
      const originalSrc = img.getAttribute('src');
      avatarSrcRestores.push({ img, src: originalSrc });
      // Keep the established RoboHash cat avatar. If the export proxy failed,
      // retry the member's original RoboHash URL instead of substituting artwork.
      if (!img.complete || img.naturalWidth === 0) {
        const memberName = img.alt || '';
        const safeSeed = memberName ? `mystery-month-${memberName.trim().toLowerCase()}` : 'mystery-month-jack-o-lantern';
        img.src = `https://robohash.org/${encodeURIComponent(safeSeed)}?set=set4&size=120x120`;
        await new Promise((resolve) => {
          if (img.complete && img.naturalWidth > 0) return resolve();
          const timeout = setTimeout(resolve, 4000);
          img.onload = () => { clearTimeout(timeout); resolve(); };
          img.onerror = () => { clearTimeout(timeout); resolve(); };
        });
      }
      if (!img.complete || img.naturalWidth === 0) {
        throw new Error(`Original cat avatar could not be loaded for "${img.alt || 'member'}".`);
      }
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare an avatar for JPG export.');
      context.drawImage(img, 0, 0);
      let avatarDataUrl;
      try {
        avatarDataUrl = canvas.toDataURL('image/png');
      } catch (error) {
        throw new Error(`Could not inline export avatar "${img.alt || 'member'}": ${error.message || error}`);
      }
      img.src = avatarDataUrl;
    }

    // Embed the CSS background as a data URL so html-to-image does not need
    // to fetch the background a second time while cloning the export element.
    const originalBackgroundImage = element.style.backgroundImage;
    const computedBackgroundImage = window.getComputedStyle(element).backgroundImage || '';
    const backgroundMatch = computedBackgroundImage.match(/url\(["']?(.*?)["']?\)/);
    if (backgroundMatch && backgroundMatch[1]) {
      try {
        const backgroundResponse = await fetch(backgroundMatch[1], { cache: 'no-store' });
        if (!backgroundResponse.ok) {
          throw new Error(`Background request returned HTTP ${backgroundResponse.status}`);
        }
        const backgroundBlob = await backgroundResponse.blob();
        const backgroundDataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error || new Error('Could not read background image.'));
          reader.readAsDataURL(backgroundBlob);
        });
        element.style.backgroundImage = `url("${backgroundDataUrl}")`;
      } catch (error) {
        console.error('[Leaderboard export] Could not embed CSS background; trying original background:', error);
      }
    }

    try {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html-to-image/1.11.11/html-to-image.min.js');
      if (typeof window !== 'undefined' && window.htmlToImage && window.htmlToImage.toJpeg) {
        // Capture image errors raised by html-to-image's temporary cloned nodes.
        const captureImageError = (event) => {
          const img = event.target;
          if (img instanceof HTMLImageElement) {
            console.error('[Leaderboard export] Image failed during html-to-image capture:', {
              alt: img.alt,
              src: img.getAttribute('src'),
              currentSrc: img.currentSrc,
              connected: img.isConnected,
              complete: img.complete,
              naturalWidth: img.naturalWidth,
            });
          }
        };
        document.addEventListener('error', captureImageError, true);
        try {
          return await window.htmlToImage.toJpeg(element, {
            quality: 0.96,
            pixelRatio: 2,
            cacheBust: true,
            skipAutoScale: false,
            // Avoid cross-origin Google Fonts CSS access during export.
            skipFonts: true,
          });
        } finally {
          document.removeEventListener('error', captureImageError, true);
        }
      }
      throw new Error('Image exporter could not be initialized.');
    } finally {
      // Restore temporary export-only image sources and the original background.
      avatarSrcRestores.forEach(({ img, src }) => {
        if (src !== null) img.setAttribute('src', src);
      });
      element.style.backgroundImage = originalBackgroundImage;
    }
  };

  const handleDownloadLeaderboardImage = async (mode = 'points') => {
    const targetBoard = mode === 'points' ? leaderboardByPoints : leaderboardByFilms;
    if (isExporting || targetBoard.length === 0) return;

    try {
      setIsExporting(true);
      setExportType(mode);
      const dateTag = new Date().toISOString().split('T')[0];
      const tagLabel = mode === 'points' ? 'Points' : 'Films';

      const exportRefs = mode === 'points'
        ? [exportPointsRefPart1, exportPointsRefPart2, exportPointsRefPart3, exportPointsRefPart4]
        : [exportFilmsRefPart1, exportFilmsRefPart2, exportFilmsRefPart3, exportFilmsRefPart4];

      for (let i = 0; i < exportRefs.length; i += 1) {
        if (i * 5 >= targetBoard.length || !exportRefs[i].current) continue;
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, 600));
        const dataUrl = await captureElementToJpeg(exportRefs[i].current);
        if (dataUrl) {
          const link = document.createElement('a');
          link.href = dataUrl;
          link.download = `Cubbon-Leaderboard-${tagLabel}-${dateTag}-Part${i + 1}.jpg`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }
      showToast(`🎃 Downloaded ${tagLabel} Leaderboard story slides!`, 'success');
    } catch (err) {
      console.error('Multi-Slide Generation Error:', err);
      showToast(`Story slide export failed: ${err?.message || 'Unknown error'}`, 'error');
    } finally {
      setIsExporting(false);
      setExportType(null);
    }
  };

  const handleDownloadMemberImage = async () => {
    const userLogs = selectedMemberLogs;
    if (isMemberExporting || !selectedUser || userLogs.length === 0) return;

    let exportStage = 'starting export';
    let activePage = 0;
    const describeExportError = (error) => {
      if (error && typeof error.message === 'string' && error.message.trim()) return error.message;
      if (typeof error === 'string' && error.trim()) return error;
      try {
        const serialized = JSON.stringify(error);
        if (serialized && serialized !== '{}') return serialized;
      } catch (_) {
        // Fall through to a safe string representation.
      }
      return String(error || 'No error details were provided by the browser.');
    };

    const pageCount = Math.ceil(userLogs.length / 9);
    const safeFileName = selectedUser
      .replaceAll('/', '-').replaceAll('\\', '-').replaceAll(':', '-')
      .replaceAll('*', '-').replaceAll('?', '-').replaceAll('"', '-')
      .replaceAll('<', '-').replaceAll('>', '-').replaceAll('|', '-').trim();

    try {
      setIsMemberExporting(true);

      for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
        activePage = pageIndex + 1;
        exportStage = 'locating the profile slide';
        const exportElement = memberExportCardRefs.current[pageIndex];
        if (!exportElement) {
          throw new Error(`Could not find profile slide ${pageIndex + 1} of ${pageCount}.`);
        }

        if (pageIndex > 0) {
          exportStage = 'waiting between downloads';
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
        exportStage = 'waiting for fonts';
        if (document.fonts && document.fonts.ready) await document.fonts.ready;

        // The profile cards are rendered far off-screen. Force poster/avatar
        // images to load before capture so lazy loading doesn't leave blanks.
        exportStage = 'loading poster and profile images';
        const images = Array.from(exportElement.querySelectorAll('img'));
        images.forEach((img) => { img.loading = 'eager'; });
        await Promise.all(images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timeoutId);
              img.removeEventListener('load', finish);
              img.removeEventListener('error', finish);
              resolve();
            };
            const timeoutId = setTimeout(finish, 12000);
            img.addEventListener('load', finish, { once: true });
            img.addEventListener('error', finish, { once: true });
          });
        }));

        // Use the existing Mystery Month capture routine, which also embeds
        // its newspaper CSS background for reliable cross-origin capture.
        exportStage = 'rendering JPG';
        const dataUrl = await captureElementToJpeg(exportElement);
        if (!dataUrl) throw new Error(`Image conversion returned no image for slide ${pageIndex + 1}.`);

        exportStage = 'starting the JPG download';
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `${safeFileName}-Cubbon-Mystery-Stats-Nov-Part${pageIndex + 1}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      showToast(`Generated ${pageCount} JPG${pageCount === 1 ? '' : 's'} for ${selectedUser}!`, 'success');
    } catch (err) {
      const detail = describeExportError(err);
      const message = `Slide ${activePage}/${pageCount}, while ${exportStage}: ${detail}`;
      console.error('[Mystery Month profile JPG export] Failed:', {
        member: selectedUser,
        filmCount: userLogs.length,
        page: activePage,
        pageCount,
        stage: exportStage,
        error: err,
        detail,
      });
      showToast(`Profile JPG export failed. ${message}`, 'error');
    } finally {
      setIsMemberExporting(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setAuthError(false);
    const { error } = await authClient.auth.signInWithPassword({ email: adminEmail.trim(), password: passwordInput });
    if (error) { setAuthError(true); showToast(error.message, 'error'); return; }
    const { data: isAdmin, error: verifyError } = await authClient.rpc('is_club_admin');
    if (verifyError || !isAdmin) {
      await authClient.auth.signOut();
      setAuthError(true);
      showToast(verifyError?.message || 'Administrator access required.', 'error');
      return;
    }
    setIsAuthenticated(true);
    setPasswordInput('');
    setCurrentPage('admin');
    showToast('Final List administrator access verified.', 'success');
  };

  const handleAdminLogout = async () => {
    await authClient.auth.signOut();
    setIsAuthenticated(false);
    setAdminEmail('');
    setPasswordInput('');
    setCurrentPage('public');
    showToast('Admin logged out.', 'info');
  };

  const handleLogMovie = async (e) => {
    e.preventDefault();
    if (!memberName || !movieTitle || isPublishing) return;

    try {
      setIsPublishing(true);

      const fetchedGenre = scannedMovieData?.genre || 'December Selection';
      const fetchedDirector = scannedMovieData?.director || 'Production Syncing';
      const fetchedStars = scannedMovieData?.stars || 'Cast Populating';
      const fetchedRating = scannedMovieData?.rating || '★ —';
      const fetchedPoster = customPosterUrl.trim() || scannedMovieData?.poster || '';
      const fetchedPlot =
        scannedMovieData?.plot || 'This mystery selection was freshly logged by the club curator.';
      const autoImdbLink = scannedMovieData?.imdb || '#';
      const detectedImdbId = scannedMovieData?.imdbID || null;

      if (!fetchedPoster && !customPosterUrl.trim()) {
        showToast(`⚠️ Please enter a Custom Poster URL for "${movieTitle}".`, 'warning');
        setIsPublishing(false);
        return;
      }

      const watchProviders =
        scannedWatchProviders.length > 0
          ? scannedWatchProviders
          : await fetchWatchProviders(detectedImdbId, null, movieTitle);

      const appliedBonuses = [];
      if (bonusClassic) appliedBonuses.push('🎞️ Classic (+2)');
      if (bonusIndian) appliedBonuses.push('🇮🇳 Indian (+2)');
      if (bonusForeign) appliedBonuses.push('🌍 Foreign (+2)');
      if (bonusUnderrated) appliedBonuses.push('💎 Underrated (+2)');
      if (bonusTheatre) appliedBonuses.push('🎟️ In Theatre (+5)');

      const newLogEntry = {
        name: memberName.trim(),
        movie: movieTitle.trim(),
        genre: fetchedGenre,
        director: fetchedDirector,
        stars: fetchedStars,
        rating: fetchedRating,
        poster: fetchedPoster,
        date_logged: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        imdb: imdbLink.trim() || autoImdbLink,
        plot: fetchedPlot,
        review: memberReview.trim(),
        watch_providers: watchProviders,
        points: calculatedPoints,
        bonuses: appliedBonuses,
        is_theatre: bonusTheatre,
        created_at: new Date().toISOString(),
      };

      const { data: saveResult, error } = await authClient.functions.invoke('admin-manage-december-logs', { body: { action: 'create', log: newLogEntry } });
      if (error) throw error;
      if (saveResult?.error) throw new Error(saveResult.error);

      // Reset form states
      setMovieTitle('');
      setMemberName('');
      setCustomPosterUrl('');
      setImdbLink('');
      setMemberReview('');
      setScannedMovieData(null);
      setScannedWatchProviders([]);
      setCustomProviderText('');
      setBonusClassic(false);
      setBonusIndian(false);
      setBonusForeign(false);
      setBonusUnderrated(false);
      setBonusTheatre(false);

      await fetchLiveLogs();
      setCurrentPage('public');
      showToast(`🎬 Logged "${newLogEntry.movie}" for ${newLogEntry.name} (+${calculatedPoints} pts)!`, 'success');
    } catch (err) {
      showToast('Error saving log: ' + err.message, 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDeleteLog = (logId, title) => {
    setConfirmDialog({
      title: 'Delete December Entry?',
      message: `Are you sure you want to remove "${title}" from the December logs?`,
      onConfirm: async () => {
        try {
          const { data: deleteResult, error } = await authClient.functions.invoke('admin-manage-december-logs', { body: { action: 'delete', log_id: logId } });
          if (error) throw error;
          if (deleteResult?.error) throw new Error(deleteResult.error);
          await fetchLiveLogs();
          showToast(`Deleted "${title}".`, 'info');
        } catch (err) {
          showToast('Error deleting entry: ' + err.message, 'error');
        } finally {
          setConfirmDialog(null);
        }
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  return (
    <div
      className={`min-h-screen font-sans antialiased ${currentPage === 'public' ? 'bg-white text-[#171717] cmc-public' : 'text-[#252923]'}`}
      style={currentPage === 'public' ? { backgroundColor: '#ffffff' } : {
        backgroundColor: '#F4F0E7',
        backgroundImage: `
          linear-gradient(rgba(73, 56, 45, 0.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(73, 56, 45, 0.045) 1px, transparent 1px)
        `,
        backgroundSize: '32px 32px',
        backgroundAttachment: 'fixed',
      }}
    >
      {/* FINAL LIST NOTIFICATION */}
      {toastMessage && (
        <div
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md transition-all animate-bounce"
          style={{
            backgroundColor: toastMessage.type === 'error' ? 'rgba(76, 5, 14, 0.95)' : 'rgba(18, 4, 6, 0.95)',
            borderColor: toastMessage.type === 'error' ? '#f43f5e' : '#B64D36',
            boxShadow: '0 0 25px rgba(107, 24, 32, 0.16)',
          }}
        >
          <span className="text-lg">
            {toastMessage.type === 'error' ? '🩸' : toastMessage.type === 'success' ? '🎃' : '🔮'}
          </span>
          <span className="text-xs font-bold tracking-wide text-[#F4F0E7]">{toastMessage.text}</span>
          <button onClick={() => setToastMessage(null)} className="text-[#B64D36] hover:text-[#252923] text-xs ml-2">
            ✕
          </button>
        </div>
      )}

      {/* FINAL LIST CONFIRMATION */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 bg-[#252923]/90 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#252923] border-2 border-[#B64D36] rounded-2xl max-w-sm w-full p-6 shadow-[0_0_35px_rgba(107, 24, 32,0.3)] text-center">
            <div className="text-3xl mb-2">💀</div>
            <h3 className="text-lg font-black text-[#F4F0E7]">{confirmDialog.title}</h3>
            <p className="text-xs text-[#F4F0E7]/80 mt-2 mb-6">{confirmDialog.message}</p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={confirmDialog.onCancel}
                className="px-4 py-2 rounded-xl bg-[#252923] border border-[#D8D0C2]/60 text-xs font-bold text-[#F4F0E7] hover:text-white uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={confirmDialog.onConfirm}
                className="px-4 py-2 rounded-xl bg-[#B64D36] hover:bg-[#252923] text-xs font-black text-[#F4F0E7] uppercase tracking-wider shadow-lg"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FINAL LIST HEADER & NAVBAR */}
      <header className="max-w-4xl mx-auto px-4 pt-4 sm:pt-8 flex flex-row items-center justify-between gap-2 sm:gap-4 border-b-2 border-black pb-4 sm:pb-6">
        <div className="flex min-w-0 shrink-0 items-center">
          <div
            className="flex flex-col text-[11px] sm:text-sm font-bold tracking-[0.12em] sm:tracking-widest leading-tight uppercase select-none"
            style={{ fontFamily: "'Syncopate', sans-serif" }}
          >
            <span className="text-[#252923]">CUBBON</span>
            <span className="text-[#B64D36]">MOVIE</span>
            <span className="text-[#252923]">CLUB</span>
          </div>
        </div>

        <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-3">
          {currentPage === 'public' ? (
            <>
              <button
                onClick={() => setPublicTab(current => current === 'activity' ? 'home' : 'activity')}
                className="h-9 sm:h-11 box-border inline-flex min-w-0 shrink items-center justify-center gap-1 px-2 sm:px-4 rounded-xl border border-[#D8D0C2]/70 bg-[#252923] text-[8px] sm:text-[10px] leading-none font-bold tracking-[0.06em] sm:tracking-[0.12em] uppercase text-[#F4F0E7] hover:bg-[#394035] transition-colors"
              >
                {publicTab === 'activity' ? '← HOME' : <><span>LEADERBOARD</span><span className="inline-flex shrink-0 items-center justify-center text-sm sm:text-base leading-none" role="img" aria-label="Trophy">🏆</span></>}
              </button>
              {isAuthenticated ? (
                <>
                  <button
                    onClick={() => setCurrentPage('admin')}
                    className="h-9 sm:h-11 inline-flex shrink items-center justify-center gap-1 px-2 sm:px-4 rounded-xl border border-[#D8D0C2]/70 bg-[#F4F0E7] text-[8px] sm:text-[10px] font-bold tracking-[0.06em] sm:tracking-widest uppercase text-[#252923] hover:text-[#B64D36] transition-all"
                  >
                    <span>PANEL</span><span className="text-sm sm:text-base leading-none" role="img" aria-label="Magnifying glass">🔍</span>
                  </button>
                  <button
                    onClick={handleAdminLogout}
                    className="hidden sm:inline-flex text-[10px] font-bold tracking-widest uppercase text-[#252923] hover:text-[#B64D36] border border-[#D8D0C2]/70 bg-[#B64D36]/10 px-2.5 py-1.5 rounded-xl transition-all"
                    title="Lock Admin Portal"
                  >
                    🔒 LOGOUT
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    setPasswordInput('');
                    setAuthError(false);
                    setCurrentPage('login');
                  }}
                  className="h-9 sm:h-11 box-border inline-flex min-w-0 shrink items-center justify-center gap-1 px-2 sm:px-4 rounded-xl border border-[#D8D0C2]/70 bg-[#F4F0E7] text-[8px] sm:text-[10px] leading-none font-bold tracking-[0.06em] sm:tracking-[0.12em] uppercase text-[#252923] hover:text-[#B64D36] transition-colors"
                >
                  <span>ADMIN</span><span className="inline-flex shrink-0 items-center justify-center text-sm sm:text-base leading-none" role="img" aria-label="Magnifying glass">🔍</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              {isAuthenticated && (
                <button
                  onClick={handleAdminLogout}
                  className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase text-[#252923]/80 hover:text-rose-400 border border-[#D8D0C2]/70 bg-[#B64D36]/10 px-2 py-1.5 rounded-xl transition-all"
                  title="Lock Admin Portal"
                >
                  🔒 LOGOUT
                </button>
              )}
              <button
                onClick={() => setCurrentPage('public')}
                className="text-[10px] sm:text-xs font-bold tracking-wider uppercase text-[#252923] hover:text-[#B64D36]"
              >
                ← Back
              </button>
            </div>
          )}
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="max-w-4xl mx-auto p-4 md:p-8">
        {currentPage === 'public' && (
          <div className="space-y-6">
            <div className="mb-0 overflow-hidden border border-[#D8D0C2]/70 bg-[#252923]">
              <img
                src={bannerImage}
                alt="Cubbon Movie Club's Best of 2026"
                className="block w-full max-h-64 object-cover"
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = '/mystery-month-banner.jpg';
                }}
              />
            </div>
            {publicTab === 'home' && (
              <div className="space-y-8">
                <CollectiveTop10 />
                <FinalListFeatures />
                <PublicFinalLists />
              </div>
            )}

            {publicTab === 'activity' && (
              <div className="space-y-8">
                {loading ? (
              <div
                className="text-center py-16 text-xs font-bold tracking-widest text-[#B64D36] uppercase animate-pulse"
                style={{ fontFamily: "'Syncopate', sans-serif" }}
              >
                🔮 Loading December film logs...
              </div>
            ) : (
              <>
                {/* 🏆 LEADERBOARD VIEW BLOCK */}
                <section id="leaderboard" className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black pb-4">
                    <h2 className="text-2xl md:text-3xl font-black tracking-[-0.04em] text-[#252923] uppercase" style={{ fontFamily: "'Syncopate', sans-serif" }}>
                      LEADERBOARD
                    </h2>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto sm:ml-auto">
                      <button
                        type="button"
                        onClick={() => setLeaderboardSort('points')}
                        className={`text-xs font-bold px-3 py-2 rounded-xl border transition-all flex items-center justify-center gap-1.5 ${
                          leaderboardSort === 'points'
                            ? 'bg-[#F4F0E7] text-[#B64D36] border-[#D8D0C2]/60'
                            : 'bg-[#F4F0E7] text-[#252923] border-[#D8D0C2]/60 hover:text-[#B64D36] hover:border-[#B64D36]'
                        }`}
                      >
                        <span>🔥</span> By Points
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeaderboardSort('films')}
                        className={`text-xs font-bold px-3 py-2 rounded-xl border transition-all flex items-center justify-center gap-1.5 ${
                          leaderboardSort === 'films'
                            ? 'bg-[#F4F0E7] text-[#B64D36] border-[#D8D0C2]/60'
                            : 'bg-[#F4F0E7] text-[#252923] border-[#D8D0C2]/60 hover:text-[#B64D36] hover:border-[#B64D36]'
                        }`}
                      >
                        <span>🎞️</span> By Films
                      </button>
                    </div>

                    {isAuthenticated && (
                      <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                        <button
                          onClick={() => handleDownloadLeaderboardImage('points')}
                          disabled={isExporting || leaderboardByPoints.length === 0}
                          className="text-[10px] font-extrabold tracking-widest uppercase text-[#B64D36] hover:text-[#B64D36] bg-[#F4F0E7] border border-[#D8D0C2]/70 px-3 py-2 rounded-xl transition-all disabled:opacity-40 flex items-center gap-1.5 shadow-[0_0_15px_rgba(107, 24, 32,0.15)]"
                        >
                          <span>🔥</span>
                          <span>{isExporting && exportType === 'points' ? 'Exporting...' : 'Story: Points'}</span>
                        </button>
                        <button
                          onClick={() => handleDownloadLeaderboardImage('films')}
                          disabled={isExporting || leaderboardByFilms.length === 0}
                          className="text-[10px] font-extrabold tracking-widest uppercase text-[#252923] hover:text-[#252923] bg-[#F4F0E7] border border-[#D8D0C2]/60 px-3 py-2 rounded-xl transition-all disabled:opacity-40 flex items-center gap-1.5"
                        >
                          <span>🎞️</span>
                          <span>{isExporting && exportType === 'films' ? 'Exporting...' : 'Story: Films'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {leaderboard.length === 0 ? (
                    <div className="text-sm text-[#252923] bg-[#F4F0E7] border border-[#D8D0C2]/60 p-8 rounded-xl text-center">
                      The mystery remains unsolved. Unlock the Admin gate to log December films!
                    </div>
                  ) : (
                    <div className="bg-[#F4F0E7] border border-[#D8D0C2] rounded-2xl divide-y divide-[#D8D0C2]/60 overflow-hidden shadow-md">
                      {leaderboard.map((member, idx) => (
                        <div
                          key={member.name}
                          className="p-4 sm:p-5 flex items-center justify-between hover:bg-[#D8D0C2]/15 transition-colors gap-3"
                        >
                          <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0 mr-1 sm:mr-3">
                            <span
                              className={`w-6 h-6 sm:w-7 sm:h-7 rounded flex items-center justify-center font-black text-xs sm:text-sm shrink-0 ${
                                idx === 0
                                  ? 'bg-[#D8D0C2] text-[#252923] shadow-[0_0_10px_rgba(201, 169, 107,0.35)]'
                                  : 'bg-[#F4F0E7] text-[#B64D36] border border-[#D8D0C2]/40'
                              }`}
                            >
                              {idx + 1}
                            </span>

                            <img
                              crossOrigin="anonymous"
                              src={getMemberAvatar(member.name)}
                              alt={member.name}
                              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#F4F0E7] border border-[#D8D0C2]/70 p-0.5 object-contain shrink-0"
                            />

                            <div>
                              <h3
                                onClick={() => setSelectedUser(member.name)}
                                className="font-extrabold text-[#252923] text-sm sm:text-base hover:underline hover:text-[#B64D36] select-none cursor-pointer leading-snug"
                              >
                                {member.name}
                              </h3>

                              <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider mt-0.5 flex items-baseline gap-2 whitespace-nowrap">
                                <span
                                  className={
                                    leaderboardSort === 'points'
                                      ? 'text-[#B64D36] font-black text-xs'
                                      : 'text-[#252923] font-semibold'
                                  }
                                >
                                  {member.points} points
                                </span>
                                <span className="text-[#252923]/50 font-normal select-none">•</span>
                                <span
                                  className={
                                    leaderboardSort === 'films'
                                      ? 'text-[#B64D36] font-black text-xs'
                                      : 'text-[#252923] font-semibold'
                                  }
                                >
                                  {member.count} Film{member.count > 1 ? 's' : ''}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex -space-x-1.5 sm:-space-x-2 overflow-hidden p-0.5 shrink-0">
                            {member.movies.slice(0, 4).map((mov, i) => (
                              <MoviePoster
                                key={i}
                                src={mov.poster}
                                title={mov.title}
                                className="w-7 h-10 sm:w-8 sm:h-12 object-cover rounded border border-[#D8D0C2]"
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 🎬 DECEMBER FILM FEED */}
                <section id="movie-log" className="space-y-7 pt-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b-2 border-black pb-4">
                    <h2 className="text-2xl md:text-3xl font-black tracking-[-0.04em] text-[#252923]" style={{ fontFamily: "'Syncopate', sans-serif" }}>
                      LOGGED ({logs.length})
                    </h2>

                    <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:w-auto items-center">
                      <button
                        onClick={() => setSortByRating(!sortByRating)}
                        className={`text-xs font-bold px-3 py-2 rounded-xl border transition-all flex items-center justify-center gap-1.5 ${
                          sortByRating
                            ? 'bg-[#B64D36] text-[#F4F0E7] border-[#B64D36]'
                            : 'bg-[#F4F0E7] text-[#252923] border-[#D8D0C2]/60 hover:text-[#B64D36] hover:border-[#B64D36]'
                        }`}
                      >
                        <span>★</span>
                        <span className="truncate">Sort by Rating</span>
                      </button>

                      <div className="relative w-full sm:w-48">
                        <select
                          value={selectedMemberFilter}
                          onChange={(e) => setSelectedMemberFilter(e.target.value)}
                          className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-3 py-2 pr-7 text-xs text-[#252923] focus:outline-none focus:border-[#B64D36] font-medium cursor-pointer appearance-none truncate"
                        >
                          <option value="">Filter by Member</option>
                          {uniqueMembers.map((name) => (
                            <option key={name} value={name} className="bg-[#F4F0E7] text-[#252923]">
                              {name}
                            </option>
                          ))}
                        </select>
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#B64D36] text-[10px]">
                          ▼
                        </div>
                      </div>
                    </div>
                  </div>

                  {processedLogs.length === 0 ? (
                    <div className="text-sm text-[#252923] bg-[#F4F0E7] border border-[#D8D0C2]/60 p-6 rounded-xl text-center">
                      {selectedMemberFilter ? `No horror entries found for ${selectedMemberFilter}.` : 'No movies logged yet.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#D8D0C2]/50 space-y-8 sm:space-y-12">
                      {processedLogs.map((log) => (
                        <div
                          key={`${log.name}-${log.movie}-${Math.random()}`}
                          className="flex flex-col space-y-3 sm:space-y-4 pt-8 sm:pt-10 first:pt-0"
                        >
                          <div>
                            <h3 className="text-2xl sm:text-3xl font-black text-[#252923] tracking-tight">
                              {log.movie}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-[#B64D36] tracking-wide mt-1">
                              <span className="break-words">{log.genre}</span>
                              {log.rating && (
                                <>
                                  <span className="text-gray-500 select-none">•</span>
                                  <span className="whitespace-nowrap font-bold text-[#B64D36]">
                                    {log.rating}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* 1. LOGGED BY */}
                          <div className="inline-flex items-center flex-wrap gap-2 pt-1">
                            <span className="text-[11px] font-extrabold leading-6 text-[#B64D36] uppercase tracking-[0.18em]">
                              LOGGED BY
                            </span>
                            <img
                              crossOrigin="anonymous"
                            src={getMemberAvatar(log.name)}
                              alt=""
                              className="w-8 h-8 rounded-full bg-[#F4F0E7] border border-[#D8D0C2]/70 p-0.5 object-contain shrink-0"
                            />
                            <button
                              onClick={() => setSelectedUser(log.name)}
                              className="text-base font-black leading-6 text-[#252923] hover:text-[#B64D36] tracking-wide transition-colors"
                            >
                              {log.name}
                            </button>
                          </div>

                          {/* 2. STREAM ON BADGES */}
                          {log.watch_providers && log.watch_providers.length > 0 && (
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 pt-0.5">
                              <span className="text-[10px] font-bold text-[#252923]/75 uppercase tracking-widest shrink-0 self-start sm:self-auto">
                                STREAM ON:
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                {log.watch_providers.slice(0, 4).map((provider, idx) => {
                                  let providerObj = provider;
                                  if (typeof provider === 'string') {
                                    try {
                                      providerObj = JSON.parse(provider);
                                    } catch (e) {
                                      providerObj = { name: provider, logo: null };
                                    }
                                  }
                                  const rawProviderName = providerObj?.name || 'Platform';
                                  const providerName = /amazon\s*(prime\s*)?(video)?/i.test(rawProviderName) ? 'Prime' : rawProviderName;
                                  const providerLogo = providerObj?.logo || null;

                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1.5 h-6 bg-[#F4F0E7] border border-[#D8D0C2]/60 text-[#252923] text-[10px] font-bold px-2.5 rounded-lg shrink-0 select-none"
                                    >
                                      {providerLogo ? (
                                        <img
                                          src={providerLogo}
                                          alt={providerName}
                                          className="w-3.5 h-3.5 rounded object-cover shrink-0"
                                        />
                                      ) : (
                                        <span className="text-[11px]">📺</span>
                                      )}
                                      <span className="truncate max-w-[110px] sm:max-w-none">{providerName}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* 3. POINTS AND STACKABLE BREAKDOWN CHIPS */}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="text-[10px] font-bold text-[#252923]/75 uppercase tracking-widest">
                              POINTS:
                            </span>
                            <span className="text-sm font-black text-[#252923]/75">{log.points || 1}</span>
                            {log.bonuses && log.bonuses.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 ml-1">
                                {log.bonuses.map((bonusTag, bIdx) => (
                                  <span
                                    key={bIdx}
                                    className="text-[10px] font-bold bg-[#F4F0E7] border border-[#D8D0C2] text-[#252923]/75 px-2 py-0.5 rounded-md"
                                  >
                                    {bonusTag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Movie Poster */}
                          <div className="w-full max-w-md -mt-1">
                            <MoviePoster
                              src={log.poster}
                              title={log.movie}
                              className="block h-[520px] max-h-[520px] w-auto max-w-full object-contain"
                            />
                          </div>

                          {/* Metadata Details & Review */}
                          <div className="space-y-3 sm:space-y-4 max-w-md sm:max-xl">
                            <div className="space-y-1 text-sm text-[#252923] font-medium">
                              <p>
                                <span className="text-[#252923]/75 font-bold uppercase tracking-wider text-[11px] mr-1.5">
                                  Director:
                                </span>{' '}
                                {log.director}
                              </p>
                              <p>
                                <span className="text-[#252923]/75 font-bold uppercase tracking-wider text-[11px] mr-1.5">
                                  Stars:
                                </span>{' '}
                                {log.stars}
                              </p>
                              <p>
                                <span className="text-[#252923]/75 font-bold uppercase tracking-wider text-[11px] mr-1.5">
                                  Rating:
                                </span>{' '}
                                <span className="text-[#252923]/75 font-bold">{log.rating}</span>
                              </p>
                              <p>
                                <span className="text-[#252923]/75 font-bold uppercase tracking-wider text-[11px] mr-1.5">
                                  Logged On:
                                </span>{' '}
                                <span className="text-[#252923] font-medium">
                                  {log.date_logged || 'Prior Entry'}
                                </span>
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-[#252923]">
                                {log.review ? 'Review' : 'Plot Summary'}
                              </span>
                              {log.review ? (
                                <p className="text-sm text-[#252923] leading-relaxed bg-[#F4F0E7] p-4 rounded-xl border border-[#D8D0C2]/70 italic border-l-2 border-[#B64D36] whitespace-pre-line">
                                  "{log.review}"
                                </p>
                              ) : (
                                <p className="text-sm text-[#252923]/85 leading-relaxed bg-[#F4F0E7] p-4 rounded-xl border border-[#D8D0C2]/70 whitespace-pre-line">
                                  {log.plot}
                                </p>
                              )}
                            </div>

                            <div className="pt-2 flex items-center justify-end gap-4">
                              {isAuthenticated && (
                                <button
                                  onClick={() => handleDeleteLog(log.id, log.movie)}
                                  className="text-[10px] font-black tracking-widest text-rose-500 hover:text-rose-400 uppercase bg-rose-950/30 border border-rose-900/50 px-2.5 py-1 rounded-lg transition-all"
                                >
                                  Delete Row
                                </button>
                              )}
                              <a
                                href={log.imdb}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] font-bold text-[#252923]/75 hover:text-[#252923] flex items-center gap-0.5"
                              >
                                More →
                              </a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                </>
                )}
              </div>
            )}

          </div>
        )}

        {/* CURATOR PASSKEY LOGIN GATE */}
        {currentPage === 'login' && (
          <div className="max-w-md mx-auto mt-16 bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-2xl p-6 backdrop-blur-sm shadow-2xl">
            <h2 className="text-lg font-black text-[#252923] tracking-tight flex items-center gap-2">
              <span>🕵️</span> Admin Login
            </h2>
            <p className="text-xs text-[#B64D36]/80 mt-1">Sign in with your Supabase administrator account.</p>
            <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
              <input
                type="email"
                placeholder="Administrator email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-2.5 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                required
              />
              <input
                type="password"
                placeholder="Administrator password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-2.5 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
              />
              {authError && <p className="text-xs text-rose-500 font-semibold mt-1.5">❌ Incorrect passkey.</p>}
              <button
                type="submit"
                className="w-full bg-[#B64D36] hover:bg-[#252923] text-[#F4F0E7] font-bold py-2.5 rounded-xl text-xs uppercase tracking-widest transition-colors shadow-[0_0_15px_rgba(107, 24, 32,0.3)]"
              >
                Sign in
              </button>
            </form>
          </div>
        )}

        {currentPage === 'admin' && (
          <div className="space-y-12">
            <div className="max-w-xl mx-auto bg-[#F4F0E7]/90 border border-[#D8D0C2]/60 rounded-2xl p-6 backdrop-blur-sm shadow-2xl">
              <div className="border-b border-[#D8D0C2]/60 pb-3 mb-6 flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-black text-[#252923] tracking-tight flex items-center gap-2">
                    <span className="inline-flex items-center"><span className="text-base leading-none" role="img" aria-label="Magnifying glass">🔍</span></span> Final List Admin Panel
                  </h2>
                  <p className="text-xs text-[#B64D36]/80 mt-0.5">
                    Paste IMDb Link or Title ➔ Auto-Populates Bonuses (+2 Each) & Streaming
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] bg-[#B64D36]/12 border border-[#D8D0C2]/70 text-[#B64D36] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider">
                    Curator Mode
                  </span>
                </div>
              </div>

              <form onSubmit={handleLogMovie} className="space-y-5">
                {/* 1. MEMBER NAME */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B64D36] mb-1.5">
                    Member Name *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="Who watched it? (e.g., Ananya, Rahul)"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-3 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                  />
                </div>

                {/* 2. IMDB LINK & FETCH BUTTON */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B64D36] mb-1.5 flex items-center justify-between">
                    <span>IMDb Link or ID *</span>
                    <span className="text-[10px] text-[#252923]/80 lowercase font-normal">
                      e.g. https://www.imdb.com/title/tt0076786/
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Paste IMDb URL or tt-ID here..."
                      value={imdbLink}
                      onChange={(e) => setImdbLink(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleScanMetadata();
                        }
                      }}
                      className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-3 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                    />
                    <button
                      type="button"
                      onClick={handleScanMetadata}
                      disabled={isScanning}
                      className="px-4 py-3 bg-[#B64D36] hover:bg-[#252923] text-[#F4F0E7] text-xs font-black uppercase rounded-xl transition-all shadow-[0_0_15px_rgba(107, 24, 32,0.3)] shrink-0 flex items-center gap-1.5"
                    >
                      {isScanning ? 'Fetching...' : '⚡ Fetch & Points'}
                    </button>
                  </div>
                </div>

                {/* 3. MOVIE TITLE */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B64D36] mb-1.5">
                    Movie Title * (Auto-filled on fetch or type manually)
                  </label>
                  <div className="flex gap-2">
                    <input
                      required
                      type="text"
                      placeholder="Movie title (e.g., Suspiria, Saw)"
                      value={movieTitle}
                      onChange={(e) => setMovieTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleScanMetadata();
                        }
                      }}
                      className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-3 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                    />
                    {!imdbLink.trim() && (
                      <button
                        type="button"
                        onClick={handleScanMetadata}
                        disabled={isScanning}
                        className="px-4 py-3 bg-[#B64D36] hover:bg-[#252923] border border-[#B64D36] text-[#F4F0E7] text-xs font-black uppercase rounded-xl transition-colors shrink-0"
                      >
                        {isScanning ? '...' : '🔍 Scan Title'}
                      </button>
                    )}
                  </div>
                </div>

                {/* 4. STREAMING PLATFORMS (STREAM ON) SELECTOR */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[#D8D0C2]">
                      Streaming Platforms (Stream On)
                    </label>
                    <span className="text-[10px] text-[#252923]/80">
                      Auto-detected on fetch • Tap to add/remove
                    </span>
                  </div>

                  <div className="p-3.5 bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl space-y-3">
                    {/* Active Selected Badges */}
                    {providerLookupStatus === 'loading' && (
                      <p className="text-[11px] text-[#252923]/70">{providerLookupMessage}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 min-h-[28px]">
                      {scannedWatchProviders.length === 0 ? (
                        <span className="text-xs text-[#252923]/70 italic">
                          {providerLookupMessage || 'No streaming platform attached yet. Tap any service below or type to add:'}
                        </span>
                      ) : (
                        scannedWatchProviders.map((item, idx) => {
                          let obj = item;
                          if (typeof item === 'string') {
                            try { obj = JSON.parse(item); } catch (e) { obj = { name: item }; }
                          }
                          const rawProviderName = obj?.name || 'Platform';
                          const pName = /amazon\s*(prime\s*)?(video)?/i.test(rawProviderName) ? 'Prime' : rawProviderName;
                          return (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#B64D36]/20 border border-[#B64D36] text-[#252923] shadow-sm"
                            >
                              <span>📺 {pName}</span>
                              <button
                                type="button"
                                onClick={() => toggleWatchProvider(pName)}
                                className="text-[#B64D36] hover:text-[#252923] font-black ml-1 text-xs"
                                title="Remove"
                              >
                                ✕
                              </button>
                            </span>
                          );
                        })
                      )}
                    </div>

                    {/* Quick-Toggle Buttons for Popular Indian OTTs */}
                    <div className="pt-2 border-t border-[#D8D0C2]/60 flex flex-wrap gap-1.5 items-center">
                      {[
                        'Netflix',
                        'Prime',
                        'Hotstar',
                        'JioCinema',
                        'SonyLIV',
                        'Zee5',
                        'MUBI',
                        'Apple TV+',
                      ].map((plat) => {
                        const isSelected = scannedWatchProviders.some((item) => {
                          let obj = item;
                          if (typeof item === 'string') {
                            try { obj = JSON.parse(item); } catch (e) { obj = { name: item }; }
                          }
                          return obj?.name?.toLowerCase() === plat.toLowerCase();
                        });

                        return (
                          <button
                            key={plat}
                            type="button"
                            onClick={() => toggleWatchProvider(plat)}
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all ${
                              isSelected
                                ? 'bg-[#B64D36] text-[#F4F0E7] border-[#B64D36] shadow-[0_0_10px_rgba(107, 24, 32,0.35)]'
                                : 'bg-[#B64D36]/12 text-[#252923] border-[#D8D0C2]/60 hover:border-[#D8D0C2] hover:text-[#252923]'
                            }`}
                          >
                            {isSelected ? `✓ ${plat}` : `+ ${plat}`}
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Platform Input */}
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Add other platform (e.g. Lionsgate Play, YouTube Movies)..."
                        value={customProviderText}
                        onChange={(e) => setCustomProviderText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomProvider(customProviderText);
                          }
                        }}
                        className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-lg px-3 py-1.5 text-xs text-[#252923] focus:outline-none focus:border-[#B64D36]"
                      />
                      <button
                        type="button"
                        onClick={() => addCustomProvider(customProviderText)}
                        className="px-3 py-1.5 bg-[#B64D36] hover:bg-[#252923] border border-[#B64D36] text-xs font-bold text-[#F4F0E7] rounded-lg shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>

                {/* Scanned Movie Feedback Card */}
                {scannedMovieData && (
                  <div className="bg-[#B64D36]/12 border border-[#D8D0C2]/70 rounded-xl p-3.5 flex flex-col gap-3">
                    <div className="flex gap-3.5 items-center">
                      <MoviePoster
                        src={scannedMovieData.poster}
                        title={scannedMovieData.title}
                        className="w-14 h-20 object-cover rounded-lg border border-[#D8D0C2]/60 shrink-0 shadow"
                      />
                      <div className="min-w-0 text-xs">
                        <div className="font-black text-[#252923] truncate text-sm">
                          {scannedMovieData.title} ({scannedMovieData.year})
                        </div>
                        <div className="text-[#B64D36] font-semibold truncate mt-0.5">
                          {scannedMovieData.genre} {scannedMovieData.rating && `• ${scannedMovieData.rating}`} •{' '}
                          {scannedMovieData.votes} IMDb votes
                        </div>
                        <div className="text-[10px] text-[#252923] mt-1 truncate">
                          Dir: {scannedMovieData.director} • Origin: {scannedMovieData.country || 'N/A'}
                        </div>
                      </div>
                    </div>

                    {scannedWatchProviders && scannedWatchProviders.length > 0 && (
                      <div className="border-t border-[#D8D0C2]/60 pt-2 flex flex-col sm:flex-row sm:items-center gap-1.5">
                        <span className="text-[10px] font-bold text-[#B64D36]/80 uppercase tracking-widest shrink-0">
                          STREAM ON:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {scannedWatchProviders.slice(0, 4).map((provider, idx) => {
                            let providerObj = provider;
                            if (typeof provider === 'string') {
                              try { providerObj = JSON.parse(provider); } catch (e) { providerObj = { name: provider, logo: null }; }
                            }
                            const providerName = providerObj?.name || 'Platform';
                            const providerLogo = providerObj?.logo || null;

                            return (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 h-6 bg-[#F4F0E7] border border-[#D8D0C2]/60 text-[#252923] text-[10px] font-bold px-2 rounded-lg shrink-0 select-none"
                              >
                                {providerLogo ? (
                                  <img
                                    src={providerLogo}
                                    alt={providerName}
                                    className="w-3.5 h-3.5 rounded object-cover shrink-0"
                                  />
                                ) : (
                                  <span className="text-[11px]">📺</span>
                                )}
                                <span>{providerName}</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Stackable Mystery Bonuses Checkboxes */}
                <div className="bg-[#B64D36]/10 border-2 border-[#D8D0C2]/70 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#D8D0C2]/60 pb-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#252923] flex items-center gap-1.5">
                      <span>🕵️</span> AUTOMATED MYSTERY BONUSES
                    </span>
                    <span className="text-[10px] font-bold text-[#B64D36]/90">1 Base + 2 Each (+5 In Theatre)</span>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer select-none transition-all ${
                        bonusClassic ? 'bg-[#B64D36]/12 border-[#B64D36]' : 'bg-[#F4F0E7] border-[#D8D0C2]/60 hover:border-[#D8D0C2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={bonusClassic}
                          onChange={(e) => setBonusClassic(e.target.checked)}
                          className="w-4 h-4 accent-[#B64D36] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-[#252923]">
                          🎞️ Classic Cinema (Pre-1990s)
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-[#B64D36]">+2 POINTS</span>
                    </label>

                    <label
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer select-none transition-all ${
                        bonusIndian ? 'bg-[#B64D36]/12 border-[#B64D36]' : 'bg-[#F4F0E7] border-[#D8D0C2]/60 hover:border-[#D8D0C2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={bonusIndian}
                          onChange={(e) => setBonusIndian(e.target.checked)}
                          className="w-4 h-4 accent-[#B64D36] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-[#252923]">
                          🇮🇳 Indian Cinema (Any Indian Language)
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-[#B64D36]">+2 POINTS</span>
                    </label>

                    <label
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer select-none transition-all ${
                        bonusForeign ? 'bg-[#B64D36]/12 border-[#B64D36]' : 'bg-[#F4F0E7] border-[#D8D0C2]/60 hover:border-[#D8D0C2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={bonusForeign}
                          onChange={(e) => setBonusForeign(e.target.checked)}
                          className="w-4 h-4 accent-[#B64D36] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-[#252923]">
                          🌍 Foreign Cinema (Non-English & Non-Indian)
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-[#B64D36]">+2 POINTS</span>
                    </label>

                    <label
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer select-none transition-all ${
                        bonusUnderrated ? 'bg-[#B64D36]/12 border-[#B64D36]' : 'bg-[#F4F0E7] border-[#D8D0C2]/60 hover:border-[#D8D0C2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={bonusUnderrated}
                          onChange={(e) => setBonusUnderrated(e.target.checked)}
                          className="w-4 h-4 accent-[#B64D36] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-[#252923]">
                          💎 Underrated (&lt; 30,000 IMDb Votes)
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-[#B64D36]">+2 POINTS</span>
                    </label>

                    <label
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer select-none transition-all ${
                        bonusTheatre ? 'bg-[#B64D36]/12 border-[#B64D36]' : 'bg-[#F4F0E7] border-[#D8D0C2]/60 hover:border-[#D8D0C2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={bonusTheatre}
                          onChange={(e) => setBonusTheatre(e.target.checked)}
                          className="w-4 h-4 accent-[#B64D36] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-[#252923]">
                          🎟️ Watched in Theatre (Big Screen Experience)
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-[#B64D36]">+5 POINTS</span>
                    </label>
                  </div>

                  {/* Live Points Tally Summary */}
                  <div className="mt-3 p-3 rounded-xl bg-[#B64D36]/15 border border-[#B64D36] flex items-center justify-between shadow-[0_0_15px_rgba(107, 24, 32,0.2)]">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#B64D36] block">
                        Total Awarded for this Entry:
                      </span>
                      <span className="text-[11px] text-[#252923] font-semibold">
                        1 Base + {calculatedPoints - 1} Bonus Points
                      </span>
                    </div>
                    <span className="text-xl font-black text-[#B64D36] drop-shadow-[0_0_8px_#B64D36]">
                      {calculatedPoints} POINTS
                    </span>
                  </div>
                </div>

                {/* 5. MEMBER REVIEW / THOUGHTS */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B64D36] mb-1.5">
                    Review / Thoughts (Optional)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Short review or member thoughts..."
                    value={memberReview}
                    onChange={(e) => setMemberReview(e.target.value)}
                    className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-3 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                  />
                </div>

                {/* 6. CUSTOM POSTER IMAGE URL */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#252923]/80 mb-1.5">
                    Custom Poster Image URL (Optional override)
                  </label>
                  <input
                    type="url"
                    placeholder="Paste direct .jpg/.png image URL here if auto-fetch is blank..."
                    value={customPosterUrl}
                    onChange={(e) => setCustomPosterUrl(e.target.value)}
                    className="w-full bg-[#F4F0E7] border border-[#D8D0C2]/60 rounded-xl px-4 py-3 text-sm text-[#252923] focus:outline-none focus:border-[#B64D36]"
                  />
                </div>

                {/* SUBMIT BUTTON */}
                <button
                  type="submit"
                  disabled={isPublishing}
                  className="w-full bg-[#B64D36] hover:bg-[#252923] disabled:opacity-50 text-[#F4F0E7] font-black py-3.5 rounded-xl text-xs uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(107, 24, 32,0.4)] flex items-center justify-center gap-2"
                >
                  {isPublishing ? (
                    <span>⏳ Publishing Movie Entry...</span>
                  ) : (
                    <span>🕵️ Publish Movie (+{calculatedPoints} Pts)</span>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* MEMBER FILM PROFILE */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-[#252923]/90 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#252923] border-2 border-[#B64D36] rounded-2xl max-w-2xl w-full p-6 shadow-[0_0_35px_rgba(107, 24, 32,0.35)] relative max-h-[90vh] overflow-y-auto flex flex-col space-y-6">
            <div className="flex flex-col gap-4 border-b border-[#D8D0C2]/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-center gap-3.5">
                <img
                  crossOrigin="anonymous"
                  src={getMemberAvatar(selectedUser)}
                  alt={selectedUser}
                  className="w-12 h-12 rounded-full bg-[#F4F0E7] border-2 border-[#B64D36] p-0.5 object-cover"
                />
                <div>
                  <h3 className="text-xl font-black text-white">{selectedUser}</h3>
                  <p className="text-xs text-[#D8D0C2] font-bold">
                    {memberStats[selectedUser]?.points || 0} Total Points • {selectedMemberLogs.length} Film
                    {selectedMemberLogs.length !== 1 ? 's' : ''} Logged
                  </p>
                </div>
              </div>

              <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                <button
                  onClick={handleDownloadMemberImage}
                  disabled={isMemberExporting || selectedMemberLogs.length === 0}
                  className="text-xs font-black tracking-wider uppercase bg-[#B64D36] hover:bg-[#252923] text-[#F4F0E7] px-3.5 py-2 rounded-xl transition-all shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  <span>📸</span>
                  <span>{isMemberExporting ? 'Generating...' : 'Export Story Badge'}</span>
                </button>
                <button
                  onClick={() => setSelectedUser(null)}
                  className="text-[#252923]/80 hover:text-white text-lg font-bold w-8 h-8 flex items-center justify-center rounded-lg bg-[#B64D36]/12 border border-[#D8D0C2]/60"
                >
                  ✕
                </button>
              </div>
            </div>

            {(() => {
              const tier = getMemberTier(selectedMemberLogs.length);
              const isChamp = leaderboard[0] && leaderboard[0].name === selectedUser;
              return (
                <div className="flex items-center gap-2 flex-wrap">
                  {isChamp && (
                    <span className="text-xs font-black px-3 py-1 rounded-full bg-[#D8D0C2]/20 text-[#F4F0E7] border border-[#D8D0C2] flex items-center gap-1">
                      👑 CHAMPION
                    </span>
                  )}
                  <span
                    className="text-xs font-black px-3 py-1 rounded-full flex items-center gap-1.5"
                    style={{ backgroundColor: tier.bg, borderColor: tier.border, color: '#F4F0E7', borderWidth: 1 }}
                  >
                    <span>{tier.icon}</span>
                    <span>{tier.label}</span>
                  </span>
                </div>
              );
            })()}

            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-widest text-[#D8D0C2]">
                DECEMBER ENTRIES ({selectedMemberLogs.length})
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {selectedMemberLogs.map((log, idx) => (
                  <div
                    key={`${log.movie}-${idx}`}
                    className="bg-[#F4F0E7] border border-[#D8D0C2]/70 rounded-xl p-2.5 flex flex-col justify-between"
                  >
                    <MoviePoster
                      src={log.poster}
                      title={log.movie}
                      className="w-full h-36 object-cover rounded-lg mb-2"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#252923] truncate">{log.movie}</div>
                      <div className="text-[10px] text-[#B64D36] font-semibold flex items-center justify-between mt-1">
                        <span>{log.rating || '★ —'}</span>
                        <span className="text-[#252923]/80">+{log.points || 1} pts</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MEMBER PROFILE STORY EXPORTS */}
      {selectedUser && selectedMemberLogs.length > 0 && (() => {
        const pageCount = Math.ceil(selectedMemberLogs.length / 9);
        const tier = getMemberTier(selectedMemberLogs.length);
        const isChamp = leaderboard[0] && leaderboard[0].name === selectedUser;

        return Array.from({ length: pageCount }, (_, pageIndex) => {
          const pageLogs = selectedMemberLogs.slice(pageIndex * 9, (pageIndex + 1) * 9);

          return (
            <div key={`member-profile-export-${pageIndex}`} style={{ position: 'fixed', left: '-12000px', top: 0, width: '1080px', height: '1920px', pointerEvents: 'none' }}>
              <div
                ref={(node) => { memberExportCardRefs.current[pageIndex] = node; }}
                style={{
                  width: '1080px',
                  height: '1920px',
                  position: 'relative',
                  overflow: 'hidden',
                  backgroundColor: '#F4F0E7',
                  backgroundImage: "url('/images/my-newspaper-background.jpg?v=2')",
                  backgroundSize: '100% 100%',
                  backgroundPosition: 'center',
                  color: '#252923',
                  padding: '60px',
                  fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                  <div style={{ width: '100%', textAlign: 'center' }}>
                    <div style={{ fontFamily: "'Syncopate', sans-serif", fontWeight: 800, fontSize: '46px', letterSpacing: '3px', lineHeight: 1.15, color: '#252923' }}>
                      CUBBON <span style={{ color: '#B64D36' }}>MOVIE</span> CLUB
                    </div>
                    <div style={{ marginTop: '10px', fontFamily: "'Syncopate', sans-serif", fontSize: '24px', fontWeight: 700, letterSpacing: '2.5px', color: '#B64D36' }}>
                      THE FINAL LIST <span style={{ color: '#252923' }}>DECEMBER</span>
                    </div>
                  </div>
                  <div aria-hidden="true" style={{ position: 'absolute', right: 0, top: 0, width: '236px', visibility: 'hidden', textAlign: 'right', paddingTop: '6px', fontFamily: 'Georgia, serif', color: '#252923', fontSize: '15px', letterSpacing: '2px', lineHeight: 1.8 }}>
                    THE CLUB RECORD<br />
                    MEMBER FILM ARCHIVE<br />
                    EDITION {String(pageIndex + 1).padStart(2, '0')} / {String(pageCount).padStart(2, '0')}
                  </div>
                </div>

                <div style={{
                  minHeight: '190px',
                  marginTop: '24px',
                  marginBottom: '0px',
                  padding: '22px 28px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '24px',
                  boxSizing: 'border-box',
                  background: 'rgba(255, 250, 237, 0.88)',
                  border: '2px solid rgba(107, 24, 32, 0.55)',
                  boxShadow: '0 5px 16px rgba(73, 56, 45, 0.12)',
                }}>
                  <img
                    crossOrigin="anonymous"
                    src={getMemberAvatar(selectedUser)}
                    alt={selectedUser}
                    style={{ width: '132px', height: '132px', flexShrink: 0, borderRadius: '50%', backgroundColor: '#F4F0E7', border: '3px solid #D8D0C2', padding: '3px', objectFit: 'cover' }}
                  />
                  <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '16px' }}>
                    <div style={{
                      fontSize: `${Math.max(22, Math.min(48, 1440 / Math.max(selectedUser.length, 1)))}px`,
                      fontWeight: 900,
                      color: '#252923',
                      lineHeight: 1.1,
                      letterSpacing: '-0.5px',
                      whiteSpace: 'nowrap',
                    }}>
                      {selectedUser}
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#B64D36', whiteSpace: 'nowrap' }}>
                      {memberStats[selectedUser]?.points || 0} {(memberStats[selectedUser]?.points || 0) === 1 ? 'POINT' : 'POINTS'}&nbsp; · &nbsp;{selectedMemberLogs.length} {selectedMemberLogs.length === 1 ? 'FILM' : 'FILMS'} LOGGED
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginTop: '16px', marginBottom: '0px', minHeight: '58px' }}>
                  <div style={{ display: 'flex', flex: '0 0 100%', width: '100%', justifyContent: 'center', alignItems: 'center', gap: '12px', minHeight: '58px' }}>
                    {isChamp && (
                      <div style={{ padding: '12px 20px', border: '1.5px solid #D8D0C2', background: 'rgba(201,169,107,.18)', color: '#B64D36', fontSize: '19px', fontWeight: 900, letterSpacing: '1px', whiteSpace: 'nowrap' }}>
                        👑 CHAMPION
                      </div>
                    )}
                    <div style={{ padding: '12px 20px', border: `1.5px solid ${tier.border}`, background: tier.bg, color: tier.color, fontSize: '19px', fontWeight: 900, letterSpacing: '0.7px', whiteSpace: 'nowrap' }}>
                      {tier.icon} {tier.label}
                    </div>
                  </div>
                </div>

                <div style={{
                  height: '1338px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gridTemplateRows: 'repeat(3, 430px)',
                  gap: '24px',
                  width: '100%',
                  boxSizing: 'border-box',
                }}>
                  {pageLogs.map((log, idx) => (
                    <div
                      key={`${log.movie}-${pageIndex * 9 + idx}`}
                      style={{
                        background: 'rgba(255, 250, 237, 0.91)',
                        border: '1.5px solid rgba(73, 56, 45, 0.34)',
                        borderRadius: '5px',
                        padding: '16px',
                        textAlign: 'center',
                        boxSizing: 'border-box',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        height: '430px',
                        boxShadow: '0 4px 12px rgba(73, 56, 45, 0.10)',
                      }}
                    >
                      <MoviePoster
                        src={log.poster}
                        title={log.movie}
                        style={{ width: '100%', borderRadius: '3px', height: '320px', objectFit: 'contain', backgroundColor: 'rgba(20,37,31,.08)' }}
                      />
                      <div style={{
                        fontSize: '18px',
                        fontWeight: 800,
                        color: '#252923',
                        lineHeight: '1.2',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '42px',
                        overflow: 'hidden',
                        padding: '0 4px',
                      }}>
                        {log.movie}
                      </div>
                      <div style={{ fontSize: '20px', color: '#B64D36', fontWeight: 900, display: 'flex', justifyContent: 'center' }}>
                        <span>★ {log.rating || '—'}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div aria-hidden="true" style={{
                  height: '36px',
                  position: 'absolute',
                  right: '60px',
                  bottom: '28px',
                  marginTop: 0,
                  borderTop: 'none',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  textAlign: 'right',
                  fontSize: '17px',
                  fontWeight: 700,
                  fontFamily: 'Georgia, serif',
                  color: 'transparent',
                  letterSpacing: '2px',
                }}>
                  <span>&nbsp;</span>
                  <span style={{ color: '#B64D36', fontSize: '18px', letterSpacing: '2px' }}>{pageCount > 1 ? `${String(pageIndex + 1).padStart(2, '0')} / ${String(pageCount).padStart(2, '0')}` : ''}</span>
                </div>
              </div>
            </div>
          );
        });
      })()}

      
      {/* THE FINAL LIST VINTAGE NEWSPAPER LEADERBOARD EXPORTS */}
      {(() => {
        const renderLeaderboardExport = (ref, members, mode, part) => (
          <div style={{ position: 'fixed', left: '-12000px', top: 0, width: '1080px', height: '1920px', pointerEvents: 'none' }}>
            <div
              ref={ref}
              style={{
                width: '1080px',
                height: '1920px',
                position: 'relative',
                overflow: 'hidden',
                boxSizing: 'border-box',
                padding: '58px 86px 54px',
                color: '#25221d',
                fontFamily: "'Inter', system-ui, sans-serif",
                backgroundColor: '#F4F0E7',
                backgroundImage: "url('/images/my-newspaper-background.jpg?v=2')",
                backgroundSize: '100% 100%',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
                border: '1px solid #c8b99d',
              }}
            >
              
              <div style={{ position: 'relative', zIndex: 1, minHeight: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', marginBottom: '40px' }}>
                  <div style={{ fontFamily: "'Syncopate', sans-serif", fontSize: '34px', lineHeight: '1.12', fontWeight: 800, letterSpacing: '2px', textTransform: 'uppercase', color: '#252923' }}>
                    CUBBON<br/><span style={{ color: '#B64D36' }}>MOVIE</span><br/>CLUB
                  </div>
                  <div style={{ width: '2px', height: '82px', background: '#8b795c' }} />
                  <div style={{ width: '76px', height: '76px', borderRadius: '17px', background: '#e5d9bd', border: '1px solid #c4ad7c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '43px' }}>🕵️</div>
                  
                </div>

                <div style={{ fontFamily: "'Syncopate', sans-serif", fontWeight: 800, fontSize: '59px', lineHeight: 1.18, letterSpacing: '5px', textTransform: 'uppercase', color: '#B64D36', marginLeft: '8px' }}>
                  THE FINAL LIST
                </div>
                <div style={{ fontFamily: "'Syncopate', sans-serif", fontWeight: 800, fontSize: '65px', lineHeight: 1.16, letterSpacing: '5px', textTransform: 'uppercase', color: '#252923', marginLeft: '8px', marginBottom: '28px' }}>
                  LEADERBOARD
                </div>

                <div style={{ borderTop: '2px solid #252923', borderBottom: '1px solid #9f9076', padding: '15px 14px', display: 'grid', gridTemplateColumns: '72px minmax(0,1fr) 160px 135px', alignItems: 'center', fontSize: '19px', fontWeight: 800, letterSpacing: '3px', color: '#252923', textTransform: 'uppercase' }}>
                  <span>#</span><span>Member</span><span style={{ textAlign: 'center' }}>Points</span><span style={{ textAlign: 'center' }}>Films</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '17px' }}>
                  {members.map((member, idx) => {
                    const rank = (part - 1) * 5 + idx + 1;
                    return (
                      <div key={member.name} style={{
                        minHeight: '190px',
                        display: 'grid',
                        gridTemplateColumns: '72px minmax(0,1fr) 160px 135px',
                        alignItems: 'center',
                        padding: '18px 14px',
                        position: 'relative',
                        boxSizing: 'border-box',
                        background: 'rgba(255,250,237,.78)',
                        border: '1px solid transparent',
                        borderRadius: '2px',
                        boxShadow: '0 2px 4px rgba(71,52,29,.08)',
                      }}>
                        <div style={{ width: '52px', height: '52px', justifySelf: 'center', borderRadius: '8px', border: '1px solid #c9b98f', background: rank === 1 ? '#D8D0C2' : 'rgba(233,223,201,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#B64D36', fontSize: '23px', fontWeight: 800 }}>
                          {rank}
                        </div>
                        <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '20px', paddingRight: '10px' }}>
                          <img data-export-avatar="true" crossOrigin="anonymous" src={getMemberAvatarForExport(member.name)} alt={member.name} style={{ width: '108px', height: '108px', flex: '0 0 108px', borderRadius: '50%', border: '2px solid #c9b98f', padding: '2px', background: '#F4F0E7', objectFit: 'cover' }} />
                          <div title={member.name} style={{ minWidth: 0, width: '100%', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontSize: '38px', lineHeight: 1.12, fontWeight: 800, color: '#302a22', border: '1px solid transparent', padding: '14px 16px', background: 'rgba(233,223,201,.32)', letterSpacing: '1px' }}>{member.name}</div>
                        </div>
                        <div style={{ borderLeft: '1px solid rgba(177,145,96,.65)', minHeight: '126px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '31px', fontWeight: 800, color: '#B64D36', fontVariantNumeric: 'tabular-nums' }}>{member.points}</div>
                        <div style={{ borderLeft: '1px solid rgba(177,145,96,.65)', minHeight: '76px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '27px', fontWeight: 800, color: '#302a22', fontVariantNumeric: 'tabular-nums' }}>{member.count}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Parchment background supplies the archival details; keep the lower corners uncluttered. */}
              <div style={{ position: 'absolute', left: '54px', bottom: '38px', color: '#78684f', fontFamily: 'Georgia,serif', fontSize: '18px', letterSpacing: '1px' }}>
                {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
              </div>
            </div>
          </div>
        );
        return (
          <>
            {renderLeaderboardExport(exportPointsRefPart1, leaderboardByPoints.slice(0, 5), 'points', 1)}
            {renderLeaderboardExport(exportPointsRefPart2, leaderboardByPoints.slice(5, 10), 'points', 2)}
            {renderLeaderboardExport(exportPointsRefPart3, leaderboardByPoints.slice(10, 15), 'points', 3)}
            {renderLeaderboardExport(exportPointsRefPart4, leaderboardByPoints.slice(15, 20), 'points', 4)}
            {renderLeaderboardExport(exportFilmsRefPart1, leaderboardByFilms.slice(0, 5), 'films', 1)}
            {renderLeaderboardExport(exportFilmsRefPart2, leaderboardByFilms.slice(5, 10), 'films', 2)}
            {renderLeaderboardExport(exportFilmsRefPart3, leaderboardByFilms.slice(10, 15), 'films', 3)}
            {renderLeaderboardExport(exportFilmsRefPart4, leaderboardByFilms.slice(15, 20), 'films', 4)}
          </>
        );
      })()}

    </div>
  );
}