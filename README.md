# 🐆 Ad Predator

**A weekly chat message that ranks every Meta video creative by how well it holds attention, so ad budget moves to the videos people actually watch.**

> Demo with made-up data. Every creator, campaign, number and name here is invented.
> **Live demo feed:** https://ad-predator.vercel.app

## The problem
Brands now run creator (influencer) videos next to their own ads, often 40 to 50 creatives at a time on Meta. A cheap cost per lead can hide a video that people scroll past in two seconds. Someone has to work out each week which creatives hold attention and which ones lose people. Done by hand, that means exporting Meta data, building pivot tables and comparing rates, so it happens late or not at all, and money keeps flowing to tired videos.

## What it does
Every Tuesday the bot posts **one short message** to the team's chat (Discord or Slack) about the last 7 full days:

- **Top of the food chain:** the 3 creatives that held attention best.
- **Needs a rethink:** the 3 weak creatives that spent the most money, because those waste the most budget.
- **Tier count:** how many creatives landed in each tier.
- **By creator:** each creator ranked by cost per ThruPlay (cheapest first), with the tier most of their spend sits in.
- **By campaign:** spend, average daily frequency, cost per ThruPlay and the best creative in each campaign.

Each creative gets **one tier** from its **ThruPlay rate** (ThruPlays ÷ impressions):

| Tier | Comment | ThruPlay rate |
|---|---|---|
| ⚡ **THRUPLAY THUNDER** | This creative is stealing the show! | 10% or more |
| 🔥 **THRUPLAY SURGE** | This creative is gaining serious momentum! | 8% to under 10% |
| ✨ **THRUPLAY SPARK** | This creative is catching some attention! | 6% to under 8% |
| 🌬️ **THRUPLAY DRIZZLE** | A little attention, but not enough to hold the audience! | 4% to under 6% |
| 🥶 **THRUPLAY FREEZE** | The audience isn't sticking around! | under 4% |

A creative with fewer than 5,000 impressions in the week shows as 🌱 **Too new to judge**, so one lucky day can't make it a winner.

Two signals on each card explain *why* a creative won or lost:

| Signal | Formula | 🟢 strong | 🟡 okay | 🔴 weak |
|---|---|---|---|---|
| **Hook rate** (did the first seconds stop the scroll?) | 3-sec video views ÷ impressions | over 20% | 10–20% | under 10% |
| **True hold rate** (did the story keep them?) | 75% video views ÷ 3-sec video views | over 4% | 2–4% | under 2% |

**Deep hold rate** (95% video views ÷ 3-sec video views) is shown as a number: how many watched almost to the end.

### Sample message (13–19 Oct 2026, made-up data)
```text
🐆 Ad Predator · Weekly creative hunt
🗓️ 13–19 Oct 2026 · 43 creatives · ₹6,10,028 spent

▬▬▬▬▬▬▬▬▬▬▬▬
🏆 TOP OF THE FOOD CHAIN
#1 C12_AS01_CreatorA_Ad03
⚡ THRUPLAY THUNDER — This creative is stealing the show!
  ▸ ThruPlay 15.0% · ₹1.90 per ThruPlay
  ▸ Hook 33% 🟢 · True hold 4.8% 🟢 · Deep hold 3.1%
…

▬▬▬▬▬▬▬▬▬▬▬▬
🧊 NEEDS A RETHINK
#1 C17_AS01_CreatorC_Ad04
🥶 THRUPLAY FREEZE — The audience isn't sticking around!
  ▸ ThruPlay 2.6% · ₹8.28 per ThruPlay
  ▸ Hook 8% 🔴 · True hold 1.5% 🔴 · Deep hold 1.1%
…

▬▬▬▬▬▬▬▬▬▬▬▬
📊 TIER COUNT
⚡ 4   🔥 6   ✨ 12   🌬️ 11   🥶 9   🌱 1

▬▬▬▬▬▬▬▬▬▬▬▬
👤 BY CREATOR  (cheapest ThruPlay first)
🥇 Creator A · ₹2.81 per ThruPlay · mostly ✨
    ₹2,04,373 spent · 72,830 ThruPlays
…
```
The full list of every creative is on the demo feed page, not in the chat, so the message stays short.

## How it works (simple version)
1. **GitHub Actions** runs the bot every Tuesday at 11:00 India time. It's free and needs no server.
2. The bot adds up the last 7 full days of Meta data for each creative, creator and campaign, gives each creative its tier and writes the message.
3. It posts to a Discord channel through a webhook, kept as a GitHub secret. Each part of the message is **retried once**. If it still fails, the run is marked failed and the failure shows on the demo feed, so nothing fails silently.
4. A copy of each post is saved to the **demo feed** page. There you can also **replay any week** from the two years of demo data and sort or filter the full creative list.

The demo data ends in October 2026, so the weekly run replays the same calendar week from the data. For example, a run on 1 Dec 2026 shows 24–30 Nov 2025.

### Details that make it reliable
- Every rate is worked out from **weekly totals**, not by averaging daily rates.
- One clear base for retention: True hold and Deep hold are always measured against 3-second video views (stated in the message).
- Reach can't be added up across days, so frequency is shown as **average daily frequency**.
- A rate with no base (for example, no 3-second views) is left blank, never shown as 0%.
- If the data stops early, the message says **"Data incomplete"** and names the last day with data.
- Before a run, the bot checks every column it needs and lists **all** missing ones, not just the first.
- Names match regardless of capital letters ("CreatorA" = "creatora").
- When rounding would put a number in the wrong tier, it shows an extra decimal: "9.96%", not "10.0%".
- Long messages split between cards, never in the middle of one, to stay under Discord's 2,000-character limit.
- Indian number format (₹6,10,028). Every tier, threshold, comment and emoji lives in one settings file.

## Project layout
| Path | What |
|---|---|
| `src/settings.js` | Every tier, threshold, comment, emoji and section title in one place |
| `src/bot.js` | The logic: read and check data, add up the week, tiers, ranking, message, splitting |
| `src/run.js` | Weekly run: build, post, retry, save to feed |
| `src/demo.js` | Demo helpers (which week to replay, week list, feed) |
| `index.html` | Demo feed page (replay any week, full creative table, recent posts) |
| `data/` | Made-up Meta ad data used by the demo |
| `feed/feed.json` | Recent weekly posts (written by the weekly run) |
| `tests/` | 91 automated checks (tier edges, minimum volume, ranking, empty and partial weeks, number formats, splitting) |
| `scripts/build.rb` | Refreshes `data/` and builds an offline copy of the demo page |

### Set it up yourself
1. Fork the repo. In your own Discord server, open **Channel settings → Integrations → Webhooks → New webhook** and copy the URL.
2. In GitHub go to **Settings → Secrets and variables → Actions → New secret**. Name it `DISCORD_WEBHOOK_URL` and paste the URL. A Slack webhook URL also works.
3. Open **Actions → Weekly Ad Predator hunt → Run workflow** to test it. You can type a run day (for example `2026-10-20`) to replay a specific week.
4. Deploy the repo folder as a static site (for example on Vercel) to get the demo feed page.

Run the tests locally with `node tests/tests.js`, or open `tests/run.html` in a browser.

## Built with Claude
I'm a performance marketer, not a developer. I decided what the bot measures, the tiers and thresholds, and how the message reads; Claude helped me build and test it. I first built this idea for my own team at work; this public version is designed and built from scratch with made-up data.
