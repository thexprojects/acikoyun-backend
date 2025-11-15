const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());

const UPDATE_INTERVAL_MS = 10000;
const HOT_RTP_MIN = 98.2;
const HOT_RTP_MAX = 99.8;
const COLD_RTP_MIN = 82.0;
const COLD_RTP_MAX = 85.3;
const MAX_TREND_POINTS = 30;

const games = [
  { id: "bigger-bass", name: "Bigger Bass Bonanza", provider: "Pragmatic", type: "hot", baseRtp: 96.71, maxWinMultiplier: 730 },
  { id: "big-bass", name: "Big Bass Bonanza", provider: "Pragmatic", type: "hot", baseRtp: 96.71, maxWinMultiplier: 950 },
  { id: "sugar-rush", name: "Sugar Rush", provider: "Pragmatic", type: "hot", baseRtp: 96.50, maxWinMultiplier: 1275 },
  { id: "starlight-princess", name: "Starlight Princess", provider: "Pragmatic", type: "hot", baseRtp: 96.50, maxWinMultiplier: 1900 },
  { id: "fruit-party-2", name: "Fruit Party 2", provider: "Pragmatic", type: "hot", baseRtp: 96.50, maxWinMultiplier: 1500 },
  { id: "dog-house", name: "The Dog House", provider: "Pragmatic", type: "hot", baseRtp: 96.51, maxWinMultiplier: 840 },
  { id: "santa-gifts", name: "Santa's Great Gifts 1000", provider: "Pragmatic", type: "hot", baseRtp: 96.25, maxWinMultiplier: 1600 },
  { id: "egt-burning-hot", name: "Burning Hot 40", provider: "EGTD", type: "hot", baseRtp: 96.15, maxWinMultiplier: 400 },
  { id: "egt-20-super-hot", name: "20 Super Hot", provider: "EGTD", type: "hot", baseRtp: 96.10, maxWinMultiplier: 400 },
  { id: "egt-40-lucky-king", name: "40 Lucky King", provider: "EGTD", type: "hot", baseRtp: 96.10, maxWinMultiplier: 400 },
  { id: "chaos-crew-2", name: "Chaos Crew 2", provider: "Hacksaw", type: "hot", baseRtp: 96.65, maxWinMultiplier: 5200 },
  { id: "starburst", name: "Starburst", provider: "NetEnt", type: "hot", baseRtp: 96.09, maxWinMultiplier: 500 },
  { id: "shining-crown", name: "Shining Crown", provider: "Amusnet", type: "hot", baseRtp: 96.10, maxWinMultiplier: 400 },
  { id: "book-of-santa", name: "Book of Santa", provider: "Endorphina", type: "hot", baseRtp: 96.00, maxWinMultiplier: 3000 },

  // COLD GAMES
  { id: "fruit-party", name: "Fruit Party", provider: "Pragmatic", type: "cold", baseRtp: 96.50, maxWinMultiplier: 1100 },
  { id: "deadwood", name: "Deadwood", provider: "Nolimit City", type: "cold", baseRtp: 96.03, maxWinMultiplier: 2200 },
  { id: "hand-anubis", name: "Hand of Anubis", provider: "Hacksaw", type: "cold", baseRtp: 96.24, maxWinMultiplier: 2600 },
  { id: "wanted-dead", name: "Wanted Dead or a Wild", provider: "Hacksaw", type: "cold", baseRtp: 96.22, maxWinMultiplier: 4800 },
  { id: "book-dead", name: "Book of Dead", provider: "Play'n GO", type: "cold", baseRtp: 96.21, maxWinMultiplier: 1700 },
  { id: "sweet-bonanza", name: "Sweet Bonanza", provider: "Pragmatic", type: "cold", baseRtp: 96.51, maxWinMultiplier: 620 },
  { id: "mental", name: "Mental", provider: "Nolimit City", type: "cold", baseRtp: 96.08, maxWinMultiplier: 3000 },
  { id: "razor-shark", name: "Razor Shark", provider: "Push Gaming", type: "cold", baseRtp: 96.70, maxWinMultiplier: 1500 },
  { id: "money-train-4", name: "Money Train 4", provider: "Relax Gaming", type: "cold", baseRtp: 96.50, maxWinMultiplier: 8400 },
  { id: "tombstone-rip", name: "Tombstone RIP", provider: "Nolimit City", type: "cold", baseRtp: 96.10, maxWinMultiplier: 12000 },
  { id: "volt-dragon", name: "Dragon Voltage", provider: "VoltEnt", type: "cold", baseRtp: 96.20, maxWinMultiplier: 3000 },
  { id: "fugaso-diamond", name: "Diamond Blitz", provider: "Fugaso", type: "cold", baseRtp: 96.00, maxWinMultiplier: 2000 }
];

const gameById = {};
games.forEach(g => gameById[g.id] = g);

let orderHot = [];
let orderCold = [];

function randRange(min, max) { return min + Math.random() * (max - min); }
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

function pickInitialDirection(type) {
  const r = Math.random();
  if (type === "hot") {
    if (r < 0.55) return "up";
    if (r < 0.80) return "flat";
    return "down";
  } else {
    if (r < 0.55) return "down";
    if (r < 0.80) return "flat";
    return "up";
  }
}

function computeDeltaFromTrend(g) {
  if (!g.trend || g.trend.length < 2) return 0;
  const first = g.trend[0];
  const last = g.trend[g.trend.length - 1];
  return +(last - first).toFixed(2);
}

function computeScore(g) {
  const noise = randRange(-0.2, 0.2);
  if (g.type === "hot") return g.heat + noise;
  return 120 - g.heat + noise;
}

function computeTrendDirection(arr) {
  if (!arr || arr.length < 2) return "flat";
  const first = arr[0];
  const last = arr[arr.length - 1];
  const diff = last - first;
  if (diff > 0.18) return "up-strong";
  if (diff > 0.04) return "up";
  if (diff < -0.18) return "down-strong";
  if (diff < -0.04) return "down";
  return "flat";
}

function updateOrderWithInertia(order, type) {
  const threshold = 0.3;
  for (let i = 0; i < order.length - 1; i++) {
    const g1 = gameById[order[i]];
    const g2 = gameById[order[i + 1]];
    if (g2.score > g1.score + threshold) {
      const tmp = order[i];
      order[i] = order[i + 1];
      order[i + 1] = tmp;
    }
  }
  return order;
}

function initGameState() {
  games.forEach((g) => {
    const isHot = g.type === "hot";
    const min = isHot ? HOT_RTP_MIN : COLD_RTP_MIN;
    const max = isHot ? HOT_RTP_MAX : COLD_RTP_MAX;

    const dir = pickInitialDirection(g.type);

    g.trend = [];
    let current = randRange(min + 0.4, max - 0.4);

    for (let i = 0; i < MAX_TREND_POINTS; i++) {
      if (dir === "up") current += randRange(0.01, 0.05);
      else if (dir === "down") current -= randRange(0.01, 0.05);
      else current += randRange(-0.02, 0.02);
      current = clamp(current, min, max);
      g.trend.push(current);
    }

    g.rtp = g.trend[g.trend.length - 1];
    g.deltaRtp = computeDeltaFromTrend(g);
    g.trendDirection = computeTrendDirection(g.trend);
    g.heat = isHot ? Math.round(randRange(80, 98)) : Math.round(randRange(20, 55));
    g.lastMaxWinMinutes = randRange(3, 60);
    g.score = computeScore(g);
  });

  orderHot = games.filter(g => g.type === "hot").sort((a, b) => b.heat - a.heat).map(g => g.id);
  orderCold = games.filter(g => g.type === "cold").sort((a, b) => a.heat - b.heat).map(g => g.id);
}

function updateGames() {
  games.forEach((g) => {
    const isHot = g.type === "hot";
    const min = isHot ? HOT_RTP_MIN : COLD_RTP_MIN;
    const max = isHot ? HOT_RTP_MAX : COLD_RTP_MAX;

    g.rtp = clamp(g.rtp + randRange(-0.08, 0.08), min, max);
    g.heat = clamp(g.heat + (Math.random() < 0.5 ? 1 : -1), isHot ? 80 : 10, isHot ? 98 : 60);
    g.lastMaxWinMinutes += UPDATE_INTERVAL_MS / 60000;
    g.trend.push(g.rtp);
    if (g.trend.length > MAX_TREND_POINTS) g.trend.shift();

    g.deltaRtp = computeDeltaFromTrend(g);
    g.trendDirection = computeTrendDirection(g.trend);
    g.score = computeScore(g);
  });

  updateOrderWithInertia(orderHot, "hot");
  updateOrderWithInertia(orderCold, "cold");
}

initGameState();
setInterval(updateGames, UPDATE_INTERVAL_MS);

app.get("/api/state", (req, res) => {
  res.json({
    updatedAt: Date.now(),
    games,
    orderHot,
    orderCold
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Backend running on port " + PORT));
