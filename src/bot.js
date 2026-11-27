/*
 * Ad Predator — core logic.
 * Pure functions: no network, no files. Runs in the browser (demo feed) and in Node / jsc (weekly post, tests).
 */
(function (root) {
  const DEFAULT_SETTINGS =
    typeof module !== 'undefined' && module.exports ? require('./settings.js') : root.AP_SETTINGS;

  /* ---------- Reading the files ---------- */

  const normHeader = (h) => String(h).trim().toLowerCase().replace(/\s+/g, '_');

  // Small CSV reader for the tidy dataset (no quoted commas in these files). Headers are matched case-insensitively.
  function parseCsv(text) {
    const lines = String(text || '').replace(/^﻿/, '').replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
    if (lines.length === 0) return { headers: [], rows: [] };
    const headers = lines[0].split(',').map(normHeader);
    const rows = lines.slice(1).map((line) => {
      const cells = line.split(',');
      const row = {};
      headers.forEach((h, i) => (row[h] = (cells[i] ?? '').trim()));
      return row;
    });
    return { headers, rows };
  }

  // Only the columns this bot actually uses. Every missing one is listed, not just the first.
  const REQUIRED = {
    meta: ['date', 'tracking_code', 'spend', 'impressions', 'reach', 'thruplays', 'video_3s', 'video_75', 'video_95'],
    codes: ['tracking_code', 'campaign_name', 'adset_name', 'ad_name', 'creator'],
  };

  function missingColumns(headers, fileKey) {
    return REQUIRED[fileKey].filter((c) => !headers.includes(c));
  }

  function num(raw) {
    if (raw === null || raw === undefined) return 0;
    const s = String(raw).replace(/[₹,\s]/g, '');
    if (s === '' || !/^-?\d+(\.\d+)?$/.test(s)) return 0;
    return parseFloat(s);
  }

  // "CreatorA" / "creatora" → one key; shown with the name from settings.
  function creatorLabel(raw, S) {
    const key = String(raw || '').trim();
    if (!key) return S.unknownCreator;
    const hit = Object.keys(S.creatorNames).find((k) => k.toLowerCase() === key.toLowerCase());
    return hit ? S.creatorNames[hit] : key;
  }

  /*
   * Meta only (by design): YouTube and Google rows are never read.
   * Turn the two CSV texts into one list of ad × day rows.
   * Returns { rows, errors }. errors lists every missing column per file.
   */
  function loadRows(files, S = DEFAULT_SETTINGS) {
    const errors = [];
    const parsed = {};
    for (const key of ['meta', 'codes']) {
      parsed[key] = parseCsv(files[key]);
      const miss = files[key] ? missingColumns(parsed[key].headers, key) : REQUIRED[key];
      if (miss.length) errors.push(`${key} file is missing: ${miss.join(', ')}`);
    }
    if (errors.length) return { rows: [], errors };

    const codes = new Map(parsed.codes.rows.map((c) => [c.tracking_code.toUpperCase(), c]));
    const rows = [];
    parsed.meta.rows.forEach((r) => {
      const code = r.tracking_code.toUpperCase();
      const c = codes.get(code);
      rows.push({
        date: r.date,
        code,
        campaign: c ? c.campaign_name : 'Unmapped',
        adset: c ? c.adset_name : '',
        ad: c && c.ad_name ? c.ad_name : code,
        creator: creatorLabel(c && c.creator, S),
        spend: num(r.spend),
        impressions: num(r.impressions),
        reach: num(r.reach),
        thruplays: num(r.thruplays),
        v3: num(r.video_3s),
        v75: num(r.video_75),
        v95: num(r.video_95),
      });
    });
    return { rows, errors };
  }

  /* ---------- Dates ---------- */

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function addDays(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }

  // Run on runDate → the 7 complete days ending the day before.
  function weekWindow(runDate, S = DEFAULT_SETTINGS) {
    const end = addDays(runDate, -1);
    return { start: addDays(end, -(S.lookbackDays - 1)), end };
  }

  const dayMonth = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

  // 13–19 Oct 2026 · 28 Sep – 4 Oct 2026 · 29 Dec 2025 – 4 Jan 2026
  function formatRange(start, end) {
    const [ys, ye] = [start.slice(0, 4), end.slice(0, 4)];
    if (ys !== ye) return `${dayMonth(start)} ${ys} – ${dayMonth(end)} ${ye}`;
    if (start.slice(5, 7) !== end.slice(5, 7)) return `${dayMonth(start)} – ${dayMonth(end)} ${ye}`;
    return `${Number(start.slice(8, 10))}–${dayMonth(end)} ${ye}`;
  }

  /* ---------- Numbers ---------- */

  // Indian grouping: 1234567 → 12,34,567
  function formatLakh(n) {
    const neg = n < 0;
    const s = String(Math.round(Math.abs(n)));
    let out = s;
    if (s.length > 3) {
      const head = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
      out = `${head},${s.slice(-3)}`;
    }
    return (neg ? '-' : '') + out;
  }
  const rupees = (n) => '₹' + formatLakh(n);
  const rupeesDec = (n) => (n === null ? '–' : '₹' + n.toFixed(2));

  // Rate as a percent with `dec` decimals, but one more decimal if rounding would cross a tier/band edge.
  function formatPct(value, dec, edges = []) {
    if (value === null) return '–';
    let d = dec;
    while (d < dec + 2 && edges.some((e) => (value < e) !== (Number(value.toFixed(d)) < e))) d++;
    return value.toFixed(d) + '%';
  }

  const ratePct = (a, b) => (b > 0 ? Math.round((a / b) * 100 * 1e6) / 1e6 : null);

  /* ---------- Labels ---------- */

  function tierFor(rate, impressions, S = DEFAULT_SETTINGS) {
    if (!(impressions >= S.minImpressions) || rate === null) return null;
    return S.tiers.find((t) => rate >= t.min) || S.tiers[S.tiers.length - 1];
  }

  // Strong above the top edge, weak below the bottom edge, okay in between (edges count as okay).
  function band(value, edges, S = DEFAULT_SETTINGS) {
    if (value === null) return null;
    if (value > edges.strong) return S.signalWords.strong;
    if (value < edges.weak) return S.signalWords.weak;
    return S.signalWords.okay;
  }

  /* ---------- Adding up ---------- */

  function emptyTotals() {
    return { spend: 0, impressions: 0, reach: 0, reachImpressions: 0, thruplays: 0, v3: 0, v75: 0, v95: 0, days: new Set() };
  }
  function addTo(t, r) {
    t.spend += r.spend;
    t.impressions += r.impressions;
    t.thruplays += r.thruplays;
    t.v3 += r.v3;
    t.v75 += r.v75;
    t.v95 += r.v95;
    t.reach += r.reach;
    t.reachImpressions += r.impressions;
    t.days.add(r.date);
  }
  function metrics(t) {
    return {
      spend: t.spend,
      impressions: t.impressions,
      thruplays: t.thruplays,
      costPerThruplay: t.thruplays > 0 ? t.spend / t.thruplays : null,
      thruplayRate: ratePct(t.thruplays, t.impressions),
      hook: ratePct(t.v3, t.impressions),
      hold: ratePct(t.v75, t.v3),
      deepHold: ratePct(t.v95, t.v3),
      // Reach isn't additive across days: this is impressions ÷ reach of each ad-day, i.e. average daily frequency.
      avgDailyFrequency: t.reach > 0 ? t.reachImpressions / t.reach : null,
      activeDays: t.days.size,
    };
  }

  const shortAd = (ad) => ad.replace(/^C\d+_AS\d+_/i, '');

  /*
   * Build the weekly report object (everything the message and the demo feed need).
   * rows: from loadRows. start/end: YYYY-MM-DD, both counted.
   */
  function buildReport(rows, start, end, S = DEFAULT_SETTINGS) {
    const inWeek = rows.filter((r) => r.date >= start && r.date <= end);
    const lastDataDate = inWeek.reduce((m, r) => (r.date > m ? r.date : m), '');

    const creatives = new Map();
    const creators = new Map();
    const campaigns = new Map();
    const bucket = (map, key, extra) => {
      if (!map.has(key)) map.set(key, Object.assign({ totals: emptyTotals() }, extra));
      return map.get(key);
    };
    for (const r of inWeek) {
      const campKey = r.campaign.toLowerCase();
      addTo(bucket(creatives, `${campKey}|${r.ad.toLowerCase()}`, { name: r.ad, campaign: r.campaign, creator: r.creator }).totals, r);
      addTo(bucket(creators, r.creator.toLowerCase(), { name: r.creator }).totals, r);
      addTo(bucket(campaigns, campKey, { name: r.campaign }).totals, r);
    }

    const tierIndex = (key) => S.tiers.findIndex((t) => t.key === key);
    const creativeList = [...creatives.values()].map((c) => {
      const m = metrics(c.totals);
      const tier = tierFor(m.thruplayRate, m.impressions, S);
      return {
        name: c.name,
        short: shortAd(c.name),
        campaign: c.campaign,
        creator: c.creator,
        ...m,
        tier: tier ? tier.key : null,
        hookBand: band(m.hook, S.hook, S),
        holdBand: band(m.hold, S.hold, S),
      };
    });

    // Best first: tier, then ThruPlay rate, then spend. Too-new creatives go last.
    const byStrength = (a, b) =>
      (a.tier === null) - (b.tier === null) ||
      tierIndex(a.tier) - tierIndex(b.tier) ||
      b.thruplayRate - a.thruplayRate ||
      b.spend - a.spend ||
      a.name.localeCompare(b.name);
    creativeList.sort(byStrength);

    const top = creativeList.filter((c) => S.topTiers.includes(c.tier)).slice(0, S.topCount);
    const bottom = creativeList
      .filter((c) => S.bottomTiers.includes(c.tier))
      .sort((a, b) => b.spend - a.spend || a.thruplayRate - b.thruplayRate || a.name.localeCompare(b.name))
      .slice(0, S.bottomCount);

    const tierCounts = {};
    S.tiers.forEach((t) => (tierCounts[t.key] = 0));
    let tooNew = 0;
    creativeList.forEach((c) => (c.tier ? tierCounts[c.tier]++ : tooNew++));

    // The tier holding the most spend among a group's judged creatives.
    const dominantTier = (list) => {
      const spendByTier = {};
      list.filter((c) => c.tier).forEach((c) => (spendByTier[c.tier] = (spendByTier[c.tier] || 0) + c.spend));
      const keys = Object.keys(spendByTier);
      if (!keys.length) return null;
      return keys.sort((a, b) => spendByTier[b] - spendByTier[a] || tierIndex(a) - tierIndex(b))[0];
    };

    const creatorList = [...creators.values()]
      .map((c) => {
        const mine = creativeList.filter((x) => x.creator.toLowerCase() === c.name.toLowerCase());
        return { name: c.name, ...metrics(c.totals), creatives: mine.length, mostlyTier: dominantTier(mine) };
      })
      .sort((a, b) => (a.costPerThruplay === null) - (b.costPerThruplay === null) || a.costPerThruplay - b.costPerThruplay || a.name.localeCompare(b.name));

    const campaignList = [...campaigns.values()]
      .map((c) => {
        const mine = creativeList.filter((x) => x.campaign.toLowerCase() === c.name.toLowerCase());
        const best = mine.find((x) => x.tier) || null; // mine is already sorted best first
        return { name: c.name, ...metrics(c.totals), creatives: mine.length, best: best ? best.short : null, bestTier: best ? best.tier : null };
      })
      .sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name));

    const total = metrics(inWeek.reduce((t, r) => (addTo(t, r), t), emptyTotals()));

    return {
      start,
      end,
      empty: inWeek.length === 0,
      complete: lastDataDate === end,
      lastDataDate: lastDataDate || null,
      total,
      creatives: creativeList,
      top,
      bottom,
      tierCounts,
      tooNew,
      creators: creatorList,
      campaigns: campaignList,
    };
  }

  /* ---------- The message ---------- */

  function buildMessage(report, S = DEFAULT_SETTINGS) {
    const range = formatRange(report.start, report.end);
    const head = `${S.titleEmoji} **${S.title}**`;
    if (report.empty) return `${head} · no creative data for ${range}.`;

    const tierOf = (key) => S.tiers.find((t) => t.key === key);
    const tierEdges = S.tiers.map((t) => t.min).filter((m) => m > 0);
    const I = S.indent;
    const name = (s) => '`' + s + '`'; // code style: stands out, and underscores in names can't break the formatting
    const dot = (b) => (b ? S.signalDots[b] : '');

    const intro = [`${head} · ${S.subtitle}`, `${S.dateEmoji} ${range} · ${report.creatives.length} creatives · ${rupees(report.total.spend)} spent`];
    if (!report.complete) intro.push(`${S.warnEmoji} Data incomplete: last day with data is ${dayMonth(report.lastDataDate)}.`);

    // One creative = one small card, with a blank line between cards.
    const card = (c, i) => {
      const t = tierOf(c.tier);
      return [
        `**#${i + 1}** ${name(c.name)}`,
        `${t.emoji} **${t.name}** — ${t.comment}`,
        `${I}${S.bullet} ThruPlay **${formatPct(c.thruplayRate, 1, tierEdges)}** · ${rupeesDec(c.costPerThruplay)} per ThruPlay`,
        `${I}${S.bullet} Hook ${formatPct(c.hook, 0, [S.hook.weak, S.hook.strong])} ${dot(c.hookBand)} · ` +
          `True hold ${formatPct(c.hold, 1, [S.hold.weak, S.hold.strong])} ${dot(c.holdBand)} · Deep hold ${formatPct(c.deepHold, 1)}`,
      ].join('\n');
    };
    // Section = divider + title, then its items. Items are split by blank lines so long messages break between them.
    const section = (sec, items) =>
      `${S.divider}\n${sec.emoji} **${sec.title}**${sec.note ? `  (${sec.note})` : ''}\n` + items.join('\n\n');

    const blocks = [intro.join('\n')];
    blocks.push(section(S.sections.top, report.top.length ? report.top.map(card) : [S.emptyTop]));
    blocks.push(section(S.sections.bottom, report.bottom.length ? report.bottom.map(card) : [S.emptyBottom]));

    const counts = S.tiers.map((t) => `${t.emoji} ${report.tierCounts[t.key]}`);
    if (report.tooNew) counts.push(`${S.tooNew.emoji} ${report.tooNew}`);
    blocks.push(section(S.sections.tierCount, [counts.join('   ')]));

    const mostly = (key) => (key ? `mostly ${tierOf(key).emoji}` : `${S.tooNew.emoji} too new`);
    const rank = (i) => S.rankMarks[i] || `${i + 1}.`;
    blocks.push(
      section(S.sections.creators, [
        report.creators
          .map((c, i) =>
            `${rank(i)} **${c.name}** · ${rupeesDec(c.costPerThruplay)} per ThruPlay · ${mostly(c.mostlyTier)}\n` +
            `${I}${I}${rupees(c.spend)} spent · ${formatLakh(c.thruplays)} ThruPlays`)
          .join('\n'),
      ])
    );
    blocks.push(
      section(S.sections.campaigns, [
        report.campaigns
          .map((c) => {
            const line2 = [`${rupees(c.spend)} spent`];
            if (c.avgDailyFrequency !== null) line2.push(`avg daily freq ${c.avgDailyFrequency.toFixed(2)}`);
            line2.push(c.best ? `best ${name(c.best)} ${tierOf(c.bestTier).emoji}` : `${S.tooNew.emoji} too new`);
            return `${S.bullet} ${name(c.name)} · ${rupeesDec(c.costPerThruplay)} per ThruPlay\n${I}${I}${line2.join(' · ')}`;
          })
          .join('\n'),
      ])
    );
    blocks.push(`${S.divider}\n${S.footer}`);
    return blocks.join('\n\n');
  }

  // Split a long message into parts under the limit: at blank lines (between cards / sections) first,
  // then at line ends, and only cut a line if a single line is longer than the limit.
  function splitMessage(text, max = DEFAULT_SETTINGS.maxMessageLength) {
    if (text.length <= max) return [text];
    const pieces = []; // { text, sep }: sep = what joins it to the piece before
    for (const block of text.split('\n\n')) {
      if (block.length <= max) {
        pieces.push({ text: block, sep: '\n\n' });
        continue;
      }
      block.split('\n').forEach((line, i) => {
        for (let j = 0; j < Math.max(line.length, 1); j += max) {
          pieces.push({ text: line.slice(j, j + max), sep: i === 0 && j === 0 ? '\n\n' : '\n' });
        }
      });
    }
    const parts = [];
    let cur = null;
    for (const p of pieces) {
      if (cur !== null && cur.length + p.sep.length + p.text.length <= max) cur += p.sep + p.text;
      else {
        if (cur !== null) parts.push(cur);
        cur = p.text;
      }
    }
    if (cur !== null) parts.push(cur);
    return parts;
  }

  // Parts ready to post: part 2+ start with a small title so each Discord message reads on its own.
  function messageParts(text, S = DEFAULT_SETTINGS) {
    const titleFor = (i, n) => `${S.titleEmoji} **${S.title}** · part ${i}/${n}\n`;
    const room = S.maxMessageLength - titleFor(9, 9).length;
    const parts = splitMessage(text, room);
    return parts.map((p, i) => (i === 0 ? p : titleFor(i + 1, parts.length) + p));
  }

  // Discord gets the text as-is (no @mentions can fire). Slack uses *bold*, so ** becomes *.
  function webhookPayload(url, content) {
    if (/hooks\.slack\.com/i.test(url)) return { text: content.replace(/\*\*/g, '*') };
    return { content, allowed_mentions: { parse: [] } };
  }

  const api = {
    DEFAULT_SETTINGS,
    REQUIRED,
    parseCsv,
    missingColumns,
    loadRows,
    addDays,
    weekWindow,
    formatRange,
    formatLakh,
    formatPct,
    tierFor,
    band,
    buildReport,
    buildMessage,
    splitMessage,
    messageParts,
    webhookPayload,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AdPredator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
