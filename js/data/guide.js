/* @ts-check */
/* ==========================================================================
   ধাপ ২ — data/guide.js — “How to use” গাইডের বিষয়বস্তু (শুধু ডেটা)
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { $, show } from "../lib/dom.js";
import { SCREEN_OK, days, load, score, level, safe } from "../reports/store.js";
import { say } from "../reports/backup.js";

export const gdRow = (ic, name, txt) =>
  `<li><span class="gd-ri">${ic}</span><div><b>${name}</b><span class="gd-d">${txt}</span></div></li>`;
export const gdList = (rows) =>
  `<ul class="gd-list">${rows.map((r) => gdRow(r[0], r[1], r[2])).join("")}</ul>`;
export const gdPt = (name, sub, pts) =>
  `<div><span>${name}<small>${sub}</small></span><b>${pts}</b></div>`;

export const GUIDE = [
  {
    id: "start",
    nav: "🌱 Start",
    t: "🌱 Welcome to your garden",
    h: `<p>Life Garden turns your daily habits into a living village garden. Pray, study, read, do good, keep your screen time low and rest well — and watch the garden flourish.</p>
      <div class="gd-steps3">
        <div><b>1</b>Set up your profile</div>
        <div><b>2</b>Check in once a day</div>
        <div><b>3</b>Watch your garden grow</div>
      </div>
      <p class="gd-note">🔒 Everything is saved on this phone. No sign-up is needed.</p>`,
  },
  {
    id: "profile",
    nav: "👤 Profile",
    t: "👤 Set up your profile",
    h: `<p>The first time you open the app it asks for your name, date of birth and gender. You can change them any time with the 👤 button in the top bar.</p>
      ${gdList([
        [
          "🙋🏻‍♂️",
          "Your name",
          "Used in your greeting, for example “Good Morning, Muktadir”.",
        ],
        [
          "🎂",
          "Date of birth",
          "Sets your daily sleep goal for your age, and you get a birthday wish on your day. 🎉",
        ],
      ])}
      <button type="button" class="gd-go" data-profile="1">👤 Edit my profile</button>`,
  },
  {
    id: "checkin",
    nav: "✅ Check-in",
    t: "✅ Your daily check-in",
    h: `<p>Tap <b>Check-in</b> at the top. Everything saves by itself, so there is no Save button. Missed a day? Change the date and fill it in. Future dates are not allowed.</p>
      ${gdList([
        [
          "📅",
          "Date",
          "Choose which day you are filling in. It starts on today.",
        ],
        [
          "🕌",
          "Salah",
          "Tap each prayer you prayed: 🌅 Fajr, ☀️ Dhuhr, 🌤️ Asr, 🌇 Maghrib, 🌙 Isha. Tap again to undo. If you are excused from prayer, switch on 🌸 Rest day below the chips (shown for Female and Prefer not to say profiles): prayer is skipped, the rest of the day is scored out of 100, and your streak is not broken.",
        ],
        [
          "📚",
          "Study / reading",
          "Slide to the hours you studied, from 0 to 12 h in steps of 15 minutes.",
        ],
        [
          "📵",
          "Screen time",
          "Slide to your phone and screen hours, from 0 to 14 h. The hint below shows how the garden will react.",
        ],
        [
          "📖",
          "Quran recitation",
          "Slide to the number of Quran pages you recited, from 0 to 40.",
        ],
        [
          "📕",
          "Other books · pages",
          "Type the pages you read, or use −, + and +10. The Quran is not included here.",
        ],
        [
          "😴",
          "Sleep",
          "Pick Bedtime and Woke up with AM/PM. The total appears below, with a bar showing how close you are to your goal. Sleeping past midnight is handled, and the night is saved on the day you woke up.",
        ],
        [
          "🍎",
          "Good deeds / charity",
          "Use − and + to count your good deeds. Add a short note if you like.",
        ],
      ])}
      <a class="gd-go" href="#/admin" data-go="1">Open Check-in →</a>`,
  },
  {
    id: "garden",
    nav: "🌳 Garden",
    t: "🌳 Read your garden",
    h: `<p>The Garden page shows a village that changes with your habits. The sun, moon and sky follow the real time.</p>
      ${gdList([
        [
          "🌸",
          "Flower beds",
          "Each bed is one day. Use 7d, 14d or 30d at the top right of the garden to see more days. Hover or tap a bed to see that day. Today's bed glows softly.",
        ],
        [
          "🕌",
          "Five prayers, five flowers",
          "🌷 Fajr tulip · 🌻 Dhuhr sunflower · 🌼 Asr marigold · 🌹 Maghrib rose · 🌙 Isha moon-flower, which glows at night. A missed prayer stays as bare soil.",
        ],
        [
          "🌳",
          "Knowledge Tree",
          "Your total study hours grow its trunk and branches, from Seedling to Mighty tree. Recent daily study makes the leaves fuller.",
        ],
        ["🍎", "Good deeds", "Every good deed hangs a fruit on the tree."],
        [
          "🌊",
          "Quran River",
          "Quran pages enrich the river with more fish and water lilies. Recite today and blessed rain falls on the tree 💧",
        ],
        [
          "📵",
          "Screen time",
          `A day over ${SCREEN_OK} h grows weeds in that day's bed, and well beyond that its flowers wilt. If your recent days are heavy, leaves turn brown and fall and the clouds turn grey. Low screen time brings butterflies and lush grass 🦋`,
        ],
        [
          "🕒",
          "Time slider",
          "Drag the slider under the garden to preview any hour. Tap Live to return to now. By day cows graze. At night foxes, civets, bats, owls and fireflies appear, and the boat lights its lantern 🏮",
        ],
        [
          "🌱",
          "Sample garden",
          "Until you log your first day, a sample garden is shown so you can see how yours will look.",
        ],
      ])}
      <a class="gd-go" href="#/" data-go="1">Open the Garden →</a>`,
  },
  {
    id: "score",
    nav: "💯 Score",
    t: "💯 How your score works",
    h: `<p>Every day can earn up to <b>100 points</b>.</p>
      <div class="gd-pts">
        ${gdPt("🕌 Each prayer", "up to 50 for all five", "+10")}
        ${gdPt("📚 Study", "10 per hour, full at 2 hours", "up to +20")}
        ${gdPt("📖 Quran", "any pages at all", "+10")}
        ${gdPt("🍎 Good deeds", "at least one", "+10")}
        ${gdPt(`📵 Screen time within ${SCREEN_OK} h`, "only on days you did something", "+10")}
      </div>
      <p>A day with no check-in scores 0. On a 🌸 Rest day prayer is skipped and the rest is scaled to 100. <b>Garden health</b>and the <b>Weekly score</b> are the average of the last 7 days.</p>
      <p class="gd-note">😴 Sleep and 📕 book pages are tracked in your reports, but they are not part of the score.</p>`,
  },
  {
    id: "reports",
    nav: "📋 Reports",
    t: "📋 Reports and progress",
    h: `<p>Scroll down on the Garden page to find your reports.</p>
      ${gdList([
        [
          "📊",
          "Top cards",
          "Garden health ring, prayers today, full-salah streak, study this week, average screen time, good deeds, Quran pages and your Knowledge Tree level.",
        ],
        [
          "🟩",
          "Salah · last 14 days",
          "One coloured square per prayer per day. Grey squares are missed prayers.",
        ],
        [
          "📕",
          "Reading",
          "Bars of pages read per day, for other books. Switch between 7d, 14d and 30d. 🌸 means you beat the day before, and the dashed line is your 7-day average.",
        ],
        [
          "😴",
          "Sleep",
          "Shows your goal for your age, last night's sleep, and a bedtime suggestion for the wake-up time you choose. Ages 6–12 need 9–12 h, 13–17 need 8–10 h, 18–64 need 7–9 h and 65+ need 7–8 h. General guidance, not medical advice.",
        ],
        [
          "📋",
          "Weekly report card",
          "Compares the last 7 days with the 7 before. ▲ and ▼ show the change, green is good and red needs attention. It also shows your best day and a sleep summary: average sleep, sleep debt (hours short of your goal), bedtime steadiness, goal nights, average wake-up and longest night. Tap Copy report to share it as text. Every 7 days the app reminds you when a new report is ready, until you open it.",
        ],
        [
          "🌿",
          "Year in the garden",
          "One dot per day of the year. A darker green dot is a stronger day, and a grey dot means nothing logged. The gold pulsing dot is today, and a ring marks the 1st of each month. Tap or hover a dot to see that day, including your sleep.",
        ],
      ])}`,
  },
  {
    id: "data",
    nav: "💾 Backup",
    t: "💾 Keep your data safe",
    h: `${gdList([
      [
        "📱",
        "Saved on this phone",
        "Every change is saved automatically in this browser. Uninstalling the app or clearing site data erases it.",
      ],
      [
        "⬇️",
        "Export backup",
        "Use the Backup card at the bottom of Check-in. It saves a file to your Downloads folder. The card tells you when it is time for a new one.",
      ],
      [
        "⬆️",
        "Import backup",
        "Pick a backup file to restore it. Days you already have are kept unless the backup has a newer version.",
      ],
      [
        "🗑️",
        "Reset all data",
        "Deletes everything on this phone and cannot be undone. Export a backup first.",
      ],
      [
        "📴",
        "Works offline",
        "After the first load, the app opens without internet.",
      ],
    ])}`,
  },
  {
    id: "install",
    nav: "📲 Install",
    t: "📲 Install it on your phone",
    h: `${gdList([
      [
        "🤖",
        "Android (Chrome)",
        "Open the ⋮ menu, then choose Add to Home screen or Install app.",
      ],
      [
        "📱",
        "iPhone (Safari)",
        "Tap the Share button, then Add to Home Screen.",
      ],
      [
        "💻",
        "Computer",
        "In Chrome or Edge, click the install icon in the address bar.",
      ],
      ["🌙", "Dark mode", "Tap 🌙 or ☀️ in the top bar to switch the look."],
      [
        "⏱️",
        "A daily habit",
        "Check in once at the end of the day. It takes about a minute.",
      ],
    ])}`,
  },
];
