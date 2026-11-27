/*
 * Tests for Ad Predator.
 * Node:    node tests/tests.js
 * Mac:     jsc src/settings.js src/bot.js src/demo.js tests/tests.js   (macOS built-in engine, run from the tool folder)
 * Browser: open tests/run.html
 */
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const B = isNode ? require('../src/bot.js') : root.AdPredator;
  const Dm = isNode ? require('../src/demo.js') : root.APDemo;
  const S = B.DEFAULT_SETTINGS;

  const results = [];
  function eq(name, actual, expected) {
    results.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }

  /* ---------- Tiny made-up dataset builder ---------- */
  const META_HEAD = 'date,tracking_code,spend,impressions,reach,clicks,results,result_type,video_3s,video_75,video_95,thruplays';
  const CODES_HEAD = 'tracking_code,level,platform,campaign_name,adset_name,ad_name,creator';
  // ad: [code, campaign, ad name, creator]; day: [date, code, spend, impressions, reach, v3, v75, v95, thruplays]
  function dataset(ads, days) {
    return {
      codes: [CODES_HEAD, ...ads.map(([c, camp, ad, cr]) => `${c},ad,Meta,${camp},${ad.split('_').slice(0, 2).join('_')},${ad},${cr}`)].join('\n'),
      meta: [META_HEAD, ...days.map(([d, c, sp, im, re, v3, v75, v95, tp]) => `${d},${c},${sp},${im},${re},0,0,Lead,${v3},${v75},${v95},${tp}`)].join('\n'),
    };
  }
  const reportFor = (ads, days, start = '2026-10-13', end = '2026-10-19') => {
    const { rows, errors } = B.loadRows(dataset(ads, days));
    if (errors.length) throw new Error(errors.join('; '));
    return B.buildReport(rows, start, end);
  };

  /* ---------- Tier boundaries (ThruPlay rate = ThruPlays ÷ impressions) ---------- */
  const tierAt = (rate) => (B.tierFor(rate, 10000) || {}).key;
  eq('exactly 10% is THUNDER', tierAt(10), 'thunder');
  eq('9.99% is SURGE', tierAt(9.99), 'surge');
  eq('exactly 8% is SURGE', tierAt(8), 'surge');
  eq('7.99% is SPARK', tierAt(7.99), 'spark');
  eq('exactly 6% is SPARK', tierAt(6), 'spark');
  eq('5.99% is DRIZZLE', tierAt(5.99), 'drizzle');
  eq('exactly 4% is DRIZZLE', tierAt(4), 'drizzle');
  eq('3.99% is FREEZE', tierAt(3.99), 'freeze');
  eq('0% is FREEZE', tierAt(0), 'freeze');

  // Same edges, worked out from real counts (no floating-point slip at the edge).
  const edgeAds = [10, 8, 6, 4].map((p, i) => [`CM0000${i}`, 'Meta_Leadgen_P1_C01', `C01_AS01_CreatorA_Ad0${i}`, 'CreatorA']);
  const edgeDays = [10, 8, 6, 4].map((p, i) => ['2026-10-15', `CM0000${i}`, 100, 7000, 6000, 1400, 50, 20, 7000 * p / 100]);
  const edgeRep = reportFor(edgeAds, edgeDays);
  eq('counts at 10 / 8 / 6 / 4% land in the upper tier', edgeRep.creatives.map((c) => c.tier), ['thunder', 'surge', 'spark', 'drizzle']);

  /* ---------- Minimum volume ---------- */
  eq('4,999 impressions: too new', B.tierFor(20, 4999), null);
  eq('5,000 impressions: judged', B.tierFor(20, 5000).key, 'thunder');
  const newRep = reportFor([['CM00001', 'Meta_Leadgen_P1_C01', 'C01_AS01_CreatorB_Ad01', 'CreatorB']], [['2026-10-14', 'CM00001', 50, 4999, 4000, 900, 30, 10, 900]]);
  eq('too-new creative is counted as 🌱', [newRep.tooNew, newRep.creatives[0].tier], [1, null]);
  eq('too-new creative never in top or bottom', [newRep.top.length, newRep.bottom.length], [0, 0]);

  /* ---------- Hook / True hold bands (edges count as okay) ---------- */
  eq('hook 20.01 strong', B.band(20.01, S.hook), 'strong');
  eq('hook exactly 20 okay', B.band(20, S.hook), 'okay');
  eq('hook exactly 10 okay', B.band(10, S.hook), 'okay');
  eq('hook 9.99 weak', B.band(9.99, S.hook), 'weak');
  eq('hold 4.01 strong', B.band(4.01, S.hold), 'strong');
  eq('hold 1.99 weak', B.band(1.99, S.hold), 'weak');
  eq('blank hold has no band', B.band(null, S.hold), null);

  /* ---------- Ranking ---------- */
  // rate %, spend
  const mix = [[12, 100], [15, 50], [9, 80], [7, 70], [5, 900], [3, 400], [2, 50], [11, 60]];
  const mixAds = mix.map((m, i) => [`CM1000${i}`, 'Meta_Sales_P1_C07', `C07_AS01_CreatorC_Ad0${i}`, 'CreatorC']);
  const mixDays = mix.map(([r, sp], i) => ['2026-10-16', `CM1000${i}`, sp, 10000, 9000, 2000, 60, 30, r * 100]);
  const mixRep = reportFor(mixAds, mixDays);
  eq('top 3: THUNDER first, then by ThruPlay rate', mixRep.top.map((c) => c.thruplayRate), [15, 12, 11]);
  eq('bottom 3: DRIZZLE / FREEZE with most spend first', mixRep.bottom.map((c) => c.spend), [900, 400, 50]);
  eq('tier count', mixRep.tierCounts, { thunder: 3, surge: 1, spark: 1, drizzle: 1, freeze: 2 });
  const onlyFreeze = reportFor([mixAds[5]], [mixDays[5]]);
  eq('top never shows a FREEZE creative', onlyFreeze.top.length, 0);
  eq('empty top shows its own line', B.buildMessage(onlyFreeze).includes(S.emptyTop), true);
  const onlyThunder = reportFor([mixAds[0]], [mixDays[0]]);
  eq('empty bottom shows its own line', B.buildMessage(onlyThunder).includes(S.emptyBottom), true);

  /* ---------- Creators, campaigns, metrics ---------- */
  const grpAds = [
    ['CM20001', 'Meta_Leadgen_P1_C10', 'C10_AS01_CreatorA_Ad01', 'CreatorA'],
    ['cm20002', 'Meta_Leadgen_P1_C10', 'C10_AS01_CreatorA_Ad02', 'creatora'],
    ['CM20003', 'Meta_Sales_P2_C12', 'C12_AS01_CreatorB_Ad01', 'CreatorB'],
  ];
  const grpDays = [
    ['2026-10-13', 'CM20001', 1000, 10000, 8000, 2500, 100, 40, 1200],
    ['2026-10-14', 'CM20001', 1000, 10000, 8000, 2500, 100, 40, 1000],
    ['2026-10-14', 'CM20002', 500, 6000, 5000, 900, 0, 0, 300],
    ['2026-10-19', 'CM20003', 900, 8000, 6400, 0, 0, 0, 300],
    ['2026-10-12', 'CM20003', 99999, 99999, 9999, 9, 9, 9, 9], // the day before the week: ignored
    ['2026-10-20', 'CM20003', 99999, 99999, 9999, 9, 9, 9, 9], // today: ignored
  ];
  const grp = reportFor(grpAds, grpDays);
  const creatorA = grp.creators.find((c) => c.name === 'Creator A');
  eq('creator names match ignoring case ("creatora" = "CreatorA")', grp.creators.length, 2);
  eq('codes match ignoring case', creatorA.spend, 2500);
  eq('only the 7 days count', grp.total.spend, 3400);
  eq('cost per ThruPlay from totals', Math.round(creatorA.costPerThruplay * 1000) / 1000, 1);
  eq('creators ranked cheapest ThruPlay first', grp.creators.map((c) => c.name), ['Creator A', 'Creator B']);
  eq('campaigns ranked by spend', grp.campaigns.map((c) => c.name), ['Meta_Leadgen_P1_C10', 'Meta_Sales_P2_C12']);
  const c10 = grp.campaigns[0];
  eq('avg daily frequency = impressions ÷ reach of each ad-day', Math.round(c10.avgDailyFrequency * 1000) / 1000, Math.round((26000 / 21000) * 1000) / 1000);
  eq('campaign best creative (short name)', c10.best, 'CreatorA_Ad01');
  const creative1 = grp.creatives.find((c) => c.name === 'C10_AS01_CreatorA_Ad01');
  eq('hook = 3-sec ÷ impressions', creative1.hook, 25);
  eq('hold = 75% ÷ 3-sec', creative1.hold, 4);
  eq('deep hold = 95% ÷ 3-sec', creative1.deepHold, 1.6);
  const noViews = grp.creatives.find((c) => c.name === 'C12_AS01_CreatorB_Ad01');
  eq('no 3-sec views: hold left blank, not 0', [noViews.hold, noViews.holdBand], [null, null]);
  eq('blank hold shown as –', B.buildMessage(grp).includes('True hold – '), true);
  eq('mostly tier = tier with the most spend', creatorA.mostlyTier, 'thunder');

  const unmapped = B.loadRows(dataset([], [['2026-10-15', 'CM99999', 10, 6000, 5000, 600, 10, 5, 300]])).rows[0];
  eq('unknown code → Unmapped, ad name = code', [unmapped.creator, unmapped.campaign, unmapped.ad], ['Unmapped', 'Unmapped', 'CM99999']);

  /* ---------- Columns ---------- */
  const broken = B.loadRows({ meta: 'date,tracking_code,spend\n2026-10-15,CM1,5', codes: CODES_HEAD });
  eq('every missing column is listed', broken.errors, ['meta file is missing: impressions, reach, thruplays, video_3s, video_75, video_95']);
  eq('missing file is reported', B.loadRows({ meta: META_HEAD }).errors, ['codes file is missing: tracking_code, campaign_name, adset_name, ad_name, creator']);
  const upper = B.loadRows(dataset(grpAds, grpDays));
  const shouty = B.loadRows({ meta: dataset(grpAds, grpDays).meta.replace('date,tracking_code', 'Date, Tracking_Code'), codes: dataset(grpAds, grpDays).codes });
  eq('headers match ignoring case and spaces', [shouty.errors.length, shouty.rows.length], [0, upper.rows.length]);

  /* ---------- Empty and partial weeks ---------- */
  const empty = reportFor(grpAds, [['2026-09-01', 'CM20001', 1, 1, 1, 1, 1, 1, 1]]);
  eq('empty week message', B.buildMessage(empty), '🐆 **Ad Predator** · no creative data for 13–19 Oct 2026.');
  const partial = reportFor(grpAds, grpDays.slice(0, 3));
  eq('partial week is flagged', [partial.complete, partial.lastDataDate], [false, '2026-10-14']);
  eq('partial week line', B.buildMessage(partial).includes('⚠️ Data incomplete: last day with data is 14 Oct.'), true);
  eq('full week has no warning', [grp.complete, B.buildMessage(grp).includes('Data incomplete')], [true, false]);

  /* ---------- Dates ---------- */
  eq('Tuesday run → previous Tuesday to Monday', B.weekWindow('2026-10-20'), { start: '2026-10-13', end: '2026-10-19' });
  eq('week across a month end', B.weekWindow('2026-10-06'), { start: '2026-09-29', end: '2026-10-05' });
  eq('range same month', B.formatRange('2026-10-13', '2026-10-19'), '13–19 Oct 2026');
  eq('range across months', B.formatRange('2026-09-28', '2026-10-04'), '28 Sep – 4 Oct 2026');
  eq('range across years', B.formatRange('2025-12-29', '2026-01-04'), '29 Dec 2025 – 4 Jan 2026');

  /* ---------- Number formats ---------- */
  eq('lakh: 0', B.formatLakh(0), '0');
  eq('lakh: 999', B.formatLakh(999), '999');
  eq('lakh: 1,000', B.formatLakh(1000), '1,000');
  eq('lakh: 1,00,000', B.formatLakh(100000), '1,00,000');
  eq('lakh: 6,10,028', B.formatLakh(610028), '6,10,028');
  eq('lakh: 1,23,45,678', B.formatLakh(12345678), '1,23,45,678');
  eq('lakh: rounds', B.formatLakh(2499.6), '2,500');
  eq('lakh: negative', B.formatLakh(-150000), '-1,50,000');
  eq('percent: 1 decimal', B.formatPct(12.44, 1, [10]), '12.4%');
  eq('percent: 9.96% not shown as 10.0% (edge)', B.formatPct(9.96, 1, [4, 6, 8, 10]), '9.96%');
  eq('percent: 3.999% keeps enough decimals', B.formatPct(3.999, 1, [4]), '3.999%');
  eq('percent: blank', B.formatPct(null, 1), '–');

  /* ---------- Message splitting ---------- */
  const manyAds = [], manyDays = [];
  for (let i = 0; i < 60; i++) {
    const code = `CM3${String(i).padStart(4, '0')}`;
    manyAds.push([code, `Meta_Leadgen_P1_C${10 + (i % 9)}`, `C${10 + (i % 9)}_AS0${i % 4}_CreatorA_Ad${i}`, ['CreatorA', 'CreatorB', 'CreatorC'][i % 3]]);
    manyDays.push(['2026-10-15', code, 100 + i, 10000, 9000, 2000, 60, 30, (i % 14) * 100]);
  }
  const bigMsg = B.buildMessage(reportFor(manyAds, manyDays));
  const parts = B.messageParts(bigMsg);
  eq('split: every part fits Discord (2,000)', parts.every((p) => p.length <= 2000), true);
  eq('split: part 2 has a title', /^🐆 \*\*Ad Predator\*\* · part 2\/\d/.test(parts[1] || ''), true);
  const cardsWhole = parts.every((p) => !/^ ?▸|^ ▸/.test(p.split('\n').filter((l) => !/part \d/.test(l))[0] || ''));
  eq('split: no card cut in half', cardsWhole, true);
  eq('split: nothing lost', parts.map((p, i) => (i ? p.slice(p.indexOf('\n') + 1) : p)).join('\n\n'), bigMsg);
  eq('split: short message stays one part', B.messageParts('short').length, 1);
  const huge = B.splitMessage('z'.repeat(5000), 2000);
  eq('split: one huge line is cut under the limit', [huge.length, huge.every((p) => p.length <= 2000)], [3, true]);

  /* ---------- Webhook payloads ---------- */
  eq('Discord payload', B.webhookPayload('https://discord.com/api/webhooks/1/abc', '**Hi**').content, '**Hi**');
  eq('Discord blocks @mentions', B.webhookPayload('https://discord.com/api/webhooks/1/abc', 'x').allowed_mentions, { parse: [] });
  eq('Slack payload uses *bold*', B.webhookPayload('https://hooks.slack.com/services/T/B/x', '**Hi**'), { text: '*Hi*' });

  /* ---------- Demo helpers ---------- */
  const F = '2024-11-01', L = '2026-10-31';
  eq('demo: Dec 2026 run replays Dec 2025', Dm.demoRunDateFor('2026-12-01', F, L), '2025-12-01');
  eq('demo: run inside the data stays', Dm.demoRunDateFor('2026-10-27', F, L), '2026-10-27');
  eq('demo: week past the data end goes back a year', Dm.demoRunDateFor('2026-11-03', F, L), '2025-11-03');
  eq('demo: week before the data start goes forward', Dm.demoRunDateFor('2024-11-05', F, L), '2025-11-05');
  eq('demo: 29 Feb falls back to 28 Feb', Dm.demoRunDateFor('2028-02-29', F, L), '2026-02-28');
  const runs = Dm.tuesdayRuns(F, L);
  eq('week picker: newest is Tue 27 Oct 2026', runs[0], '2026-10-27');
  eq('week picker: oldest is Tue 12 Nov 2024', runs[runs.length - 1], '2024-11-12');
  eq('week picker: all Tuesdays, 7 days apart', runs.every((d, i) => new Date(d + 'T00:00:00Z').getUTCDay() === 2 && (i === 0 || B.addDays(d, 7) === runs[i - 1])), true);
  eq('India date rolls over at 18:30 UTC', Dm.todayInIndia(new Date('2026-11-26T18:45:00Z')), '2026-11-27');
  let feed = { posts: [] };
  for (let i = 0; i < 60; i++) feed = Dm.addToFeed(feed, { postedAt: 't' + i });
  eq('feed keeps 52, newest first', [feed.posts.length, feed.posts[0].postedAt], [52, 't59']);
  eq('feed survives a broken file', Dm.addToFeed(null, { postedAt: 'x' }).posts.length, 1);

  /* ---------- Bundled dummy data (checked by hand on 27 Nov 2026) ---------- */
  let readText = null;
  if (isNode) {
    const fs = require('fs'), path = require('path');
    readText = (f) => fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8');
  } else if (typeof root.readFile === 'function') readText = (f) => root.readFile('data/' + f);
  if (readText) {
    const real = B.loadRows({ meta: readText('meta_daily.csv'), codes: readText('dim_tracking_codes.csv') });
    eq('bundled data loads with no errors', real.errors, []);
    const wk = B.buildReport(real.rows, '2026-10-13', '2026-10-19');
    const top1 = wk.top[0];
    eq('13–19 Oct 2026: spend ₹6,10,028 and 43 creatives', [Math.round(wk.total.spend), wk.creatives.length], [610028, 43]);
    eq('13–19 Oct 2026: #1 creative and its rates', [top1.name, top1.thruplayRate.toFixed(2), top1.hook.toFixed(1), top1.hold.toFixed(2), top1.costPerThruplay.toFixed(2)],
      ['C12_AS01_CreatorA_Ad03', '15.04', '33.2', '4.82', '1.90']);
    const a = wk.creators.find((c) => c.name === 'Creator A');
    eq('13–19 Oct 2026: Creator A ₹2,04,373 · 72,830 ThruPlays', [Math.round(a.spend), a.thruplays], [204373, 72830]);
    eq('bundled data is Meta only (no YouTube / Google codes)', real.rows.every((r) => r.creator.startsWith('Creator')), true);
  }

  const passed = results.filter((r) => r.ok).length;
  const summary = { passed, failed: results.length - passed, total: results.length, failures: results.filter((r) => !r.ok) };
  const log = isNode ? console.log : root.print || console.log;
  if (isNode || typeof root.print === 'function') {
    for (const f of summary.failures) log('FAIL ' + f.name + ' got ' + JSON.stringify(f.actual) + ' expected ' + JSON.stringify(f.expected));
    log(`${passed}/${results.length} tests passed`);
    if (isNode && summary.failed) process.exit(1);
  }
  root.AP_TEST_RESULTS = summary;
})(typeof globalThis !== 'undefined' ? globalThis : this);
