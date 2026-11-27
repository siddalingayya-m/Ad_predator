/*
 * Local look-review: print the message for one week, from the shared dummy data.
 * jsc src/settings.js src/bot.js scripts/preview_week.js -- 2026-10-20
 * (argument = the run day; the week is the 7 days before it)
 */
const CLI_ARGS = typeof arguments !== "undefined" ? arguments : [];
(function () {
  const B = AdPredator;
  const runDate = CLI_ARGS[0] || '2026-10-20';
  const dir = '../data/clean/';
  const { rows, errors } = B.loadRows({
    meta: readFile(dir + 'meta_daily.csv'),
    codes: readFile(dir + 'dim_tracking_codes.csv'),
  });
  if (errors.length) { print('ERRORS: ' + errors.join(' | ')); return; }
  const w = B.weekWindow(runDate);
  const report = B.buildReport(rows, w.start, w.end);
  const msg = B.buildMessage(report);
  const parts = B.messageParts(msg);
  parts.forEach((p, i) => print(`----- part ${i + 1}/${parts.length} (${p.length} chars) -----\n${p}`));
})();
