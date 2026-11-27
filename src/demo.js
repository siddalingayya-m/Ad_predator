/*
 * Demo helpers (pure, no network or files).
 * The dummy data ends on a fixed date, so the weekly demo replays the same calendar week
 * from the most recent year in the data.
 */
(function (root) {
  const B = typeof module !== 'undefined' && module.exports ? require('./bot.js') : root.AdPredator;
  const S = B.DEFAULT_SETTINGS;

  function isRealDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  // A run day whose whole week sits inside the data.
  const weekFits = (runIso, first, last) => {
    const w = B.weekWindow(runIso, S);
    return w.start >= first && w.end <= last;
  };

  // Real run day 2026-12-01 with data Nov 2024 – Oct 2026 → 2025-12-01 (week 24–30 Nov 2025).
  // 29 Feb falls back to 28 Feb. If nothing fits, the last full week in the data.
  function demoRunDateFor(realRunIso, first, last) {
    let monthDay = realRunIso.slice(5);
    for (let y = Number(last.slice(0, 4)); y >= Number(first.slice(0, 4)); y--) {
      let cand = `${y}-${monthDay}`;
      if (!isRealDate(cand) && monthDay === '02-29') cand = `${y}-02-28`;
      if (isRealDate(cand) && weekFits(cand, first, last)) return cand;
    }
    return B.addDays(last, 1);
  }

  // Every Tuesday run whose week sits inside the data, newest first (for the week picker).
  function tuesdayRuns(first, last) {
    const out = [];
    let d = B.addDays(last, 1);
    while (new Date(d + 'T00:00:00Z').getUTCDay() !== 2) d = B.addDays(d, -1);
    for (; weekFits(d, first, last); d = B.addDays(d, -7)) out.push(d);
    return out;
  }

  // Today's date in India (the team's time zone), as YYYY-MM-DD.
  function todayInIndia(now = new Date()) {
    return new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  }

  // Newest first, keep the last `max` entries (one year of weekly posts).
  function addToFeed(feed, entry, max = 52) {
    const posts = feed && Array.isArray(feed.posts) ? feed.posts : [];
    return { updated: entry.postedAt, posts: [entry, ...posts].slice(0, max) };
  }

  const api = { isRealDate, demoRunDateFor, tuesdayRuns, todayInIndia, addToFeed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.APDemo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
