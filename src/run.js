#!/usr/bin/env node
/*
 * Weekly run (GitHub Actions, Node 18+).
 * 1. Build the creative hunt for the demo week.  2. Post it to Discord or Slack (each part retried once).
 * 3. Save it to feed/feed.json for the demo feed page.
 *
 * Environment:
 *   DISCORD_WEBHOOK_URL  Discord (or Slack) webhook, kept as a GitHub secret. If empty, nothing is posted (dry run).
 *   DEMO_DATE            optional YYYY-MM-DD run day to replay; the week is the 7 days before it.
 */
const fs = require('fs');
const path = require('path');
const B = require('./bot.js');
const S = require('./settings.js');
const Demo = require('./demo.js');

const ROOT = path.join(__dirname, '..');
const FEED_FILE = path.join(ROOT, 'feed', 'feed.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadRows() {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'data', f), 'utf8');
  const { rows, errors } = B.loadRows({ meta: read('meta_daily.csv'), codes: read('dim_tracking_codes.csv') });
  if (errors.length) throw new Error('Data check failed: ' + errors.join(' | '));
  return rows;
}

async function postOnce(url, content) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(B.webhookPayload(url, content)),
  });
  if (res.status === 429) {
    const body = await res.json().catch(() => ({}));
    await sleep(Math.ceil((body.retry_after || 2) * 1000));
    throw new Error('rate limited (429)');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// Post every part in order. Each part gets one retry; a second failure stops the run.
async function postAll(url, parts) {
  for (let i = 0; i < parts.length; i++) {
    try {
      await postOnce(url, parts[i]);
    } catch (first) {
      console.log(`Part ${i + 1} failed (${first.message}), retrying once…`);
      await sleep(S.retryDelayMs);
      try {
        await postOnce(url, parts[i]);
      } catch (second) {
        throw new Error(`part ${i + 1} of ${parts.length}: ${second.message}`);
      }
    }
    if (i < parts.length - 1) await sleep(1000); // keep the parts in order
  }
}

function readFeed() {
  try {
    return JSON.parse(fs.readFileSync(FEED_FILE, 'utf8'));
  } catch {
    return { posts: [] };
  }
}

async function main() {
  const rows = loadRows();
  const dates = rows.map((r) => r.date).sort();
  const [first, last] = [dates[0], dates[dates.length - 1]];
  const runDate = (process.env.DEMO_DATE || '').trim() || Demo.demoRunDateFor(Demo.todayInIndia(), first, last);
  if (!Demo.isRealDate(runDate)) throw new Error('DEMO_DATE must be a real date, YYYY-MM-DD');

  const w = B.weekWindow(runDate);
  const report = B.buildReport(rows, w.start, w.end);
  const parts = B.messageParts(B.buildMessage(report));
  parts.forEach((p, i) => console.log(`\n--- message ${i + 1}/${parts.length} (${p.length} chars) ---\n${p}`));

  const url = (process.env.DISCORD_WEBHOOK_URL || '').trim();
  const entry = { postedAt: new Date().toISOString(), runDate, weekStart: w.start, weekEnd: w.end, status: 'sent', parts };
  let failed = false;
  if (!url) {
    entry.status = 'dry-run';
    console.log('\nNo DISCORD_WEBHOOK_URL set: dry run, nothing posted.');
  } else {
    try {
      await postAll(url, parts);
      console.log('\nPosted.');
    } catch (err) {
      failed = true;
      entry.status = 'failed';
      entry.error = `Post failed after one retry (${err.message}).`;
      console.error('\n' + entry.error);
    }
  }

  fs.mkdirSync(path.dirname(FEED_FILE), { recursive: true });
  fs.writeFileSync(FEED_FILE, JSON.stringify(Demo.addToFeed(readFeed(), entry), null, 2) + '\n');
  if (failed) process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
