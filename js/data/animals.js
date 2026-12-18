/* @ts-check */
/* ==========================================================================
   ধাপ ২ — data/animals.js — প্রাণী/জীবের তালিকা (সংখ্যা, অবস্থান, গতি, রঙ)
   এখান থেকেই বদলান: নতুন যোগ করলে সরাসরি এই ফাইলে লিখুন, কোড ছড়িয়ে দিতে হবে না।
   ========================================================================== */

import { hash } from "../lib/util.js";

/**
 * বাগানের সব প্রাণী/জীব তৈরি করে ফেরত দেয়।
 * নতুন প্রাণী যোগ করতে এখানে একটি কী যোগ করুন + আলাদা draw মেথড লিখুন।
 * @returns {Record<string, any>}
 */
export function spawnAnimals() {
    // Fish swimming in the river (varied colors, sizes, speeds, vertical bobbing)
    const fishColors = [
      { body: "#ff7b39", fin: "#ffb36b", belly: "#ffe3c4" }, // goldfish orange
      { body: "#f5b82e", fin: "#ffe07d", belly: "#fff5d1" }, // golden carp
      { body: "#e85d75", fin: "#ff9eb0", belly: "#ffd6de" }, // coral rohu
      { body: "#4ea8de", fin: "#90e0ef", belly: "#caf0f8" }, // silver-blue minnow
      { body: "#f28482", fin: "#f5cac3", belly: "#fff1e6" }, // salmon
      { body: "#52b788", fin: "#95d5b2", belly: "#d8f3dc" }, // river emerald
    ];



    const duckColors = [
      { body: "#fbfbf6", wing: "#e1e6ea", head: "#fbfbf6" }, // white duck
      { body: "#b9a88f", wing: "#8a7761", head: "#2f7d5b" }, // mallard
      { body: "#f4ecd8", wing: "#ddd1b4", head: "#f4ecd8" }, // cream duck
    ];



  return {
    fishes: Array.from({ length: 12 }, (_, i) => ({
      x: hash(i, 91),
      y: 0.22 + hash(i, 92) * 0.58, // relative depth inside river
      dir: i % 2 === 0 ? 1 : -1,
      v: 0.022 + hash(i, 93) * 0.038,
      s: 0.55 + hash(i, 94) * 0.85, // different sizes
      p: hash(i, 95) * 6.28,
      bobAmp: 1.8 + hash(i, 96) * 2.8,
      bobSpd: 1.6 + hash(i, 97) * 1.6,
      col: fishColors[i % fishColors.length],
    })),

    // Ducks floating on the river surface (daytime only)
    ducks: Array.from({ length: 3 }, (_, i) => ({
      x: 0.3 + i * 0.22 + hash(i, 111) * 0.06,
      y: 0.5 + hash(i, 112) * 0.28, // relative depth inside river
      dir: i % 2 === 0 ? 1 : -1,
      face: i % 2 === 0 ? 1 : -1,
      v: 0.012 + hash(i, 113) * 0.01,
      s: 0.85 + hash(i, 114) * 0.3,
      p: hash(i, 115) * 6.28,
      bobSpd: 1.1 + hash(i, 116) * 0.8,
      col: duckColors[i],
    })),

    // Village cows roaming & grazing in the meadow (দিনের বেলা)
    cows: [
      {
        id: 0,
        x: 0.26,
        y: 0.305,
        dir: 1,
        v: 0.022,
        s: 0.92,
        state: "graze",
        timer: 3.5,
        walkP: 0,
        headDown: 1,
        coat: "#b55d35",
        spot: "#f7f3eb",
        isSpotted: false,
      },
      {
        id: 1,
        x: 0.74,
        y: 0.315,
        dir: -1,
        v: 0.02,
        s: 0.98,
        state: "walk",
        timer: 4.2,
        walkP: 1.7,
        headDown: 0,
        coat: "#f7f4ed",
        spot: "#3d352e",
        isSpotted: true,
      },
      {
        id: 2,
        x: 0.86,
        y: 0.285,
        dir: -1,
        v: 0.025,
        s: 0.74,
        state: "idle",
        timer: 2.4,
        walkP: 3.1,
        headDown: 0,
        coat: "#d99b52",
        spot: "#fffaf0",
        isSpotted: false,
      },
    ],

    // Night visitors: শেয়াল (fox) ও গন্ধগোকুল (civet) — রাতে মাঠে ঘোরে
    // এখানে সংখ্যা/রঙ/গতি বদলানো যায়। x,y = শুরুর অবস্থান, v = গতি, s = আকার
    nocturnals: [
      {
        id: 10,
        kind: "fox",
        x: 0.22,
        y: 0.365,
        dir: 1,
        face: 1,
        v: 0.04,
        s: 1.0,
        coat: "#c8642b",
        belly: "#f4e6d2",
        tip: "#fbf3e6",
        sniffRot: 0.8,
        sniffDrop: 4,
      },
      {
        id: 11,
        kind: "fox",
        x: 0.7,
        y: 0.3,
        dir: -1,
        face: -1,
        v: 0.046,
        s: 0.92,
        coat: "#b9561f",
        belly: "#f1dfc8",
        tip: "#f8efe0",
        sniffRot: 0.8,
        sniffDrop: 4,
      },
      {
        id: 12,
        kind: "fox",
        x: 0.46,
        y: 0.4,
        dir: 1,
        face: 1,
        v: 0.052,
        s: 0.72,
        coat: "#d3763a",
        belly: "#f6e9d6",
        tip: "#fbf3e6",
        sniffRot: 0.8,
        sniffDrop: 4,
      }, // বাচ্চা শেয়াল
      {
        id: 13,
        kind: "civet",
        x: 0.84,
        y: 0.385,
        dir: -1,
        face: -1,
        v: 0.028,
        s: 0.95,
        coat: "#8a8174",
        sniffRot: 0.55,
        sniffDrop: 1.5,
      },
      {
        id: 14,
        kind: "civet",
        x: 0.12,
        y: 0.295,
        dir: 1,
        face: 1,
        v: 0.032,
        s: 0.85,
        coat: "#7d756a",
        sniffRot: 0.55,
        sniffDrop: 1.5,
      },
    ].map((a, i) => ({
      state: "walk",
      timer: 2 + i * 0.9,
      walkP: i * 1.9,
      head: 0.1,
      drop: 0,
      gone: true,
      goAt: 0,
      comeAt: 0,
      flipAt: 0,
      flipped: false,
      ...a,
    })),

    // Goats & hens in the meadow (daytime only, same day/night rules as the cows)
    goats: [
      {
        id: 20,
        x: 0.4,
        y: 0.345,
        dir: 1,
        v: 0.024,
        s: 0.8,
        state: "graze",
        timer: 3,
        walkP: 0,
        headDown: 1,
        coat: "#efe8da",
        mark: "#8a6a4a",
      },
      {
        id: 21,
        x: 0.64,
        y: 0.355,
        dir: -1,
        v: 0.027,
        s: 0.7,
        state: "walk",
        timer: 3.5,
        walkP: 1.3,
        headDown: 0,
        coat: "#4b3e34",
        mark: "#d9cdb8",
      },
    ],

    hens: [
      {
        id: 30,
        x: 0.3,
        y: 0.38,
        dir: 1,
        v: 0.03,
        s: 1.0,
        state: "peck",
        timer: 2,
        walkP: 0,
        headDown: 1,
        body: "#f4efe4",
        wing: "#d9d0bd",
        tail: "#cfc6b3",
        comb: "#d9363e",
      },
      {
        id: 31,
        x: 0.56,
        y: 0.39,
        dir: -1,
        v: 0.033,
        s: 1.05,
        state: "walk",
        timer: 2.5,
        walkP: 1.1,
        headDown: 0,
        body: "#a8582a",
        wing: "#8a4420",
        tail: "#3b2a20",
        comb: "#d9363e",
      },
      {
        id: 32,
        x: 0.78,
        y: 0.4,
        dir: -1,
        v: 0.028,
        s: 0.95,
        state: "idle",
        timer: 1.5,
        walkP: 2.2,
        headDown: 0,
        body: "#7a6452",
        wing: "#5d4a3a",
        tail: "#2c2420",
        comb: "#d9363e",
      },
    ],
  };
}

