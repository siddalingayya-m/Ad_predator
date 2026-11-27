/*
 * Ad Predator — settings.
 * Every tier, threshold, comment, emoji and section title lives here. Change values here only.
 * Percentages are in percentage points (10 = 10%).
 */
(function (root) {
  const SETTINGS = {
    title: 'Ad Predator',
    titleEmoji: '🐆',
    subtitle: 'Weekly creative hunt',

    // The week: 7 complete days ending yesterday (India time).
    lookbackDays: 7,

    // One tier per creative, from ThruPlay rate = ThruPlays ÷ impressions.
    // Checked from the top: the first tier whose "min" the rate reaches wins.
    tiers: [
      { key: 'thunder', min: 10, name: 'THRUPLAY THUNDER', emoji: '⚡', comment: 'This creative is stealing the show!' },
      { key: 'surge', min: 8, name: 'THRUPLAY SURGE', emoji: '🔥', comment: 'This creative is gaining serious momentum!' },
      { key: 'spark', min: 6, name: 'THRUPLAY SPARK', emoji: '✨', comment: 'This creative is catching some attention!' },
      { key: 'drizzle', min: 4, name: 'THRUPLAY DRIZZLE', emoji: '🌬️', comment: 'A little attention, but not enough to hold the audience!' },
      { key: 'freeze', min: 0, name: 'THRUPLAY FREEZE', emoji: '🥶', comment: "The audience isn't sticking around!" },
    ],
    // Tiers that can appear in "Top of the food chain" / "Needs a rethink".
    topTiers: ['thunder', 'surge', 'spark'],
    bottomTiers: ['drizzle', 'freeze'],
    topCount: 3,
    bottomCount: 3,

    // Below this many impressions in the week, a creative gets no tier.
    minImpressions: 5000,
    tooNew: { emoji: '🌱', name: 'Too new to judge' },

    // Supporting signals (chips on each creative card).
    hook: { strong: 20, weak: 10 }, // 3-sec views ÷ impressions: > 20 strong · 10–20 okay · < 10 weak
    hold: { strong: 4, weak: 2 },   // 75% views ÷ 3-sec views:   > 4 strong · 2–4 okay · < 2 weak
    signalWords: { strong: 'strong', okay: 'okay', weak: 'weak' },
    signalDots: { strong: '🟢', okay: '🟡', weak: '🔴' },

    sections: {
      top: { emoji: '🏆', title: 'TOP OF THE FOOD CHAIN' },
      bottom: { emoji: '🧊', title: 'NEEDS A RETHINK' },
      tierCount: { emoji: '📊', title: 'TIER COUNT' },
      creators: { emoji: '👤', title: 'BY CREATOR', note: 'cheapest ThruPlay first' },
      campaigns: { emoji: '📦', title: 'BY CAMPAIGN', note: 'biggest spend first' },
    },
    emptyTop: 'No creative reached SPARK or better this week.',
    emptyBottom: 'Nothing in DRIZZLE or FREEZE this week. 🎉',
    dateEmoji: '🗓️',
    warnEmoji: '⚠️',
    footer:
      'ℹ️ 🟢 strong · 🟡 okay · 🔴 weak\n' +
      'Hook rate = 3-sec video views ÷ impressions\n' +
      'True hold rate = 75% video views ÷ 3-sec video views\n' +
      'Deep hold rate = 95% video views ÷ 3-sec video views',

    // Layout marks (reader-friendly message).
    divider: '▬▬▬▬▬▬▬▬▬▬▬▬',
    bullet: '▸',
    rankMarks: ['🥇', '🥈', '🥉'],

    // Meta creators, as shown in the message. (Meta only: no Google or YouTube rows.)
    creatorNames: { CreatorA: 'Creator A', CreatorB: 'Creator B', CreatorC: 'Creator C' },
    unknownCreator: 'Unmapped',

    indent: ' ', // em space: Discord keeps it, so card lines sit under the name

    // Posting.
    maxMessageLength: 2000, // Discord limit
    retryDelayMs: 5000,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = SETTINGS;
  else root.AP_SETTINGS = SETTINGS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
