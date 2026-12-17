const fs = require("fs");
const path = require("path");
const glob = require("glob");
const crypto = require("crypto");
const { BrowserWindow } = require("electron");
const {
  loadCache,
  writeCache,
  loadOrParseGame,
  extractIdentity,
  matchesPlayerTag,
  characterName,
  stages,
  stageSlug,
} = require("./gameIndex");

const LEGAL_STAGE_IDS = new Set([2, 3, 8, 28, 31, 32]);

function sendProgress(processed, total, phase = "scan") {
  const win = BrowserWindow.getAllWindows()[0];
  if (win && !win.isDestroyed()) {
    win.webContents.send("year-wrap-progress", { processed, total, phase });
  }
}

function yearFromStartAt(startAt) {
  if (!startAt) return null;
  const d = new Date(startAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear();
}

function yearFromFileName(filePath) {
  const base = path.basename(filePath);
  const m = base.match(/Game_(\d{4})\d{4}T/i) || base.match(/(20\d{2})\d{4}/);
  return m ? Number(m[1]) : null;
}

function getReplayYear(gameData, filePath) {
  return (
    yearFromStartAt(gameData?.metadata?.startAt) ||
    yearFromFileName(filePath) ||
    null
  );
}

function shortCharacterName(name) {
  if (name === "Mr. Game & Watch") return "Mr. G&W";
  if (name === "Captain Falcon") return "Cpt. Falcon";
  if (name === "Dream Land N64") return "Dreamland";
  return name;
}

function ratioOrNull(value) {
  if (value == null || Number.isNaN(Number(value))) return null;
  return Number(value);
}

function avg(arr) {
  if (!arr.length) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function pct(wins, games) {
  if (!games) return 0;
  return (wins / games) * 100;
}

function topN(mapObj, n, sortKey = "games") {
  return Object.values(mapObj)
    .sort((a, b) => b[sortKey] - a[sortKey] || b.wins - a.wins)
    .slice(0, n);
}

function bump(map, key, didWin, extra = {}) {
  if (!key) return;
  if (!map[key]) {
    map[key] = { key, games: 0, wins: 0, ...extra };
  }
  map[key].games += 1;
  if (didWin) map[key].wins += 1;
  Object.assign(map[key], extra);
}

function fingerprintYearFiles(files) {
  const parts = files.map((f) => {
    try {
      const st = fs.statSync(f);
      return `${f}|${st.size}|${Math.floor(st.mtimeMs)}`;
    } catch {
      return `${f}|0|0`;
    }
  });
  parts.sort();
  return crypto.createHash("sha1").update(parts.join("\n")).digest("hex");
}

function wrapCachePath(folderPath, year) {
  return path.join(folderPath, `yearWrapCache_${year}.json`);
}

function loadWrapCache(folderPath, year) {
  try {
    const raw = fs.readFileSync(wrapCachePath(folderPath, year), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveWrapCache(folderPath, year, payload) {
  fs.writeFileSync(wrapCachePath(folderPath, year), JSON.stringify(payload));
}

function displayNameFromTag(playerTag) {
  if (!playerTag) return "Player";
  const beforeHash = String(playerTag).split("#")[0].trim();
  return beforeHash || playerTag;
}

function buildWrapResult({
  year,
  playerTag,
  playerDisplayName,
  totals,
  characterMap,
  opponentCharMap,
  stageMap,
  opponentMap,
  fromCache,
}) {
  const totalGames = totals.games;
  const winRate = pct(totals.wins, totalGames);
  const hours = totals.seconds / 3600;
  const frames = Math.round(totals.seconds * 60);

  const topCharacters = topN(characterMap, 5).map((c) => ({
    name: c.key,
    shortName: shortCharacterName(c.key),
    games: c.games,
    winRate: pct(c.wins, c.games),
  }));

  const topMatchups = topN(opponentCharMap, 5).map((c) => ({
    name: c.key,
    shortName: shortCharacterName(c.key),
    games: c.games,
    winRate: pct(c.wins, c.games),
  }));

  const topStages = topN(stageMap, 6).map((s) => ({
    name: s.key,
    shortName: shortCharacterName(s.key),
    slug: stageSlug(s.key),
    games: s.games,
    winRate: pct(s.wins, s.games),
  }));

  const uniqueOpponents = Object.keys(opponentMap).length;
  const topOpponents = topN(opponentMap, 5).map((o) => ({
    name: o.displayName || o.key,
    code: o.connectCode || "",
    games: o.games,
    winRate: pct(o.wins, o.games),
  }));

  const avgIpm = avg(totals.ipmSamples);
  const avgNeutral = avg(totals.neutralSamples);
  const avgDpo = avg(totals.dpoSamples);
  const avgOpk = avg(totals.opkSamples);

  const mostPlayed = topCharacters[0] || null;
  const greatestOpponent = topOpponents[0] || null;

  return {
    year,
    playerTag,
    playerDisplayName,
    fromCache: !!fromCache,
    generatedAt: new Date().toISOString(),
    overview: {
      games: totalGames,
      frames,
      hours: Math.round(hours),
      hoursExact: hours,
      winRate,
      encouragement:
        winRate >= 55
          ? "You're cooking! 🔥"
          : winRate >= 45
            ? "Solid year. Keep climbing! 💪"
            : "Don't give up! 🚀",
    },
    details: {
      avgIpm: avgIpm != null ? Math.round(avgIpm) : null,
      neutralWinPct: avgNeutral != null ? avgNeutral * 100 : null,
      damagePerOpening: avgDpo != null ? Math.round(avgDpo) : null,
      openingsPerKill: avgOpk != null ? Number(avgOpk.toFixed(1)) : null,
      totalKills: totals.kills,
      ipmFlavor: avgIpm != null && avgIpm >= 350 ? "Insane hands! 🦈" : "Not bad at all! 🦈",
    },
    topCharacters,
    topMatchups,
    topStages,
    opponents: {
      uniqueCount: uniqueOpponents,
      top: topOpponents,
    },
    summary: {
      games: totalGames,
      hours: Math.round(hours),
      openingsPerKill: avgOpk != null ? Number(avgOpk.toFixed(1)) : null,
      totalKills: totals.kills,
      winRate,
      mostPlayedCharacter: mostPlayed
        ? {
            name: mostPlayed.name,
            shortName: mostPlayed.shortName,
            games: mostPlayed.games,
            winRate: mostPlayed.winRate,
          }
        : null,
      greatestOpponent: greatestOpponent
        ? {
            name: greatestOpponent.name,
            games: greatestOpponent.games,
            winRate: greatestOpponent.winRate,
          }
        : null,
    },
  };
}

async function computeYearWrap(folderPath, playerTag = "", options = {}) {
  const year = options.year || new Date().getFullYear();
  const force = !!options.force;

  if (!folderPath || !fs.existsSync(folderPath)) {
    throw new Error("Replay folder not found");
  }
  if (!playerTag || !String(playerTag).trim()) {
    throw new Error("Enter your player tag before generating Year Wrap");
  }

  const pattern = path.join(folderPath, "**/*.slp").replace(/\\/g, "/");
  const allFiles = glob.sync(pattern, { nodir: true, absolute: true });

  // Cheap year prefilter via filename when possible; still verify via metadata later.
  const candidateFiles = allFiles.filter((f) => {
    const y = yearFromFileName(f);
    return y == null || y === year;
  });

  const fingerprint = fingerprintYearFiles(candidateFiles);
  const existing = loadWrapCache(folderPath, year);
  if (
    !force &&
    existing &&
    existing.fingerprint === fingerprint &&
    existing.playerTag === String(playerTag).trim() &&
    existing.result
  ) {
    sendProgress(candidateFiles.length, candidateFiles.length, "cache");
    return { ...existing.result, fromCache: true };
  }

  const replayCachePath = path.join(folderPath, "replayCache.json");
  const replayCache = loadCache(replayCachePath);
  let wroteReplayCache = false;

  const totals = {
    games: 0,
    wins: 0,
    seconds: 0,
    kills: 0,
    ipmSamples: [],
    neutralSamples: [],
    dpoSamples: [],
    opkSamples: [],
  };
  const characterMap = {};
  const opponentCharMap = {};
  const stageMap = {};
  const opponentMap = {};

  let playerDisplayName = displayNameFromTag(playerTag);
  const yearFilesUsed = [];

  for (let i = 0; i < candidateFiles.length; i++) {
    sendProgress(i, candidateFiles.length, "scan");
    const file = candidateFiles[i];

    try {
      const { gameData, fromCache } = loadOrParseGame(file, replayCache);
      if (!fromCache) wroteReplayCache = true;

      const settings = gameData.settings;
      if (!settings?.players || settings.players.length < 2) continue;

      const replayYear = getReplayYear(gameData, file);
      if (replayYear !== year) continue;

      const playersMeta = gameData.metadata?.players || [];
      const p0 = extractIdentity(playersMeta[0]);
      const p1 = extractIdentity(playersMeta[1]);
      const p0You = matchesPlayerTag(p0, playerTag);
      const p1You = matchesPlayerTag(p1, playerTag);

      let youIndex = null;
      if (p0You && !p1You) youIndex = 0;
      else if (p1You && !p0You) youIndex = 1;
      else continue;

      const oppIndex = 1 - youIndex;
      const youId = extractIdentity(playersMeta[youIndex]);
      const oppId = extractIdentity(playersMeta[oppIndex]);
      if (youId.displayName) playerDisplayName = youId.displayName;

      const stats = gameData.stats;
      const youKills = stats?.overall?.[youIndex]?.killCount || 0;
      const oppKills = stats?.overall?.[oppIndex]?.killCount || 0;
      const gameSeconds = Math.floor(gameData.total_seconds || 0);
      if (gameSeconds < 30) continue;
      if (youKills === 0 && oppKills === 0) continue;

      const percYou = gameData.latestFramePercents?.[youIndex] ?? 999;
      const percOpp = gameData.latestFramePercents?.[oppIndex] ?? 999;
      const didWin =
        youKills > oppKills ||
        (youKills === oppKills && percYou < percOpp);

      const youChar = characterName(settings.players[youIndex]?.characterId);
      const oppChar = characterName(settings.players[oppIndex]?.characterId);

      let stageId = Number(settings.stageId);
      if (Number.isNaN(stageId) || stageId < 0 || stageId >= stages.length) stageId = null;
      const stageName = stageId != null ? stages[stageId] || null : null;

      const overall = stats?.overall?.[youIndex] || {};
      const ipm = ratioOrNull(overall.inputsPerMinute?.ratio);
      const neutral = ratioOrNull(overall.neutralWinRatio?.ratio);
      const dpo = ratioOrNull(overall.damagePerOpening?.ratio);
      const opk = ratioOrNull(overall.openingsPerKill?.ratio);

      totals.games += 1;
      if (didWin) totals.wins += 1;
      totals.seconds += gameSeconds;
      totals.kills += youKills;
      if (ipm != null) totals.ipmSamples.push(ipm);
      if (neutral != null) totals.neutralSamples.push(neutral);
      if (dpo != null) totals.dpoSamples.push(dpo);
      if (opk != null) totals.opkSamples.push(opk);

      bump(characterMap, youChar, didWin, { name: youChar });
      bump(opponentCharMap, oppChar, didWin, { name: oppChar });
      if (stageName && LEGAL_STAGE_IDS.has(stageId)) {
        bump(stageMap, stageName, didWin, { name: stageName, stageId });
      }

      const oppKey =
        (oppId.connectCode || "").toLowerCase() ||
        (oppId.displayName || "").toLowerCase() ||
        "unknown";
      bump(opponentMap, oppKey, didWin, {
        displayName: oppId.displayName || oppId.connectCode || "Unknown",
        connectCode: oppId.connectCode || "",
      });

      yearFilesUsed.push(file);
    } catch (err) {
      console.warn(`Year wrap skip ${file}:`, err.message);
    }

    if (i % 5 === 0) {
      await new Promise((r) => setImmediate(r));
    }
  }

  sendProgress(candidateFiles.length, candidateFiles.length, "done");

  if (wroteReplayCache) {
    try {
      writeCache(replayCachePath, replayCache);
    } catch (err) {
      console.warn("Failed to write replay cache:", err.message);
    }
  }

  if (totals.games === 0) {
    return {
      year,
      playerTag,
      playerDisplayName,
      fromCache: false,
      empty: true,
      message: `No games found for ${year} with your tag.`,
    };
  }

  // Prefer fingerprint of files that actually counted for the year when possible.
  const usedFingerprint = fingerprintYearFiles(
    yearFilesUsed.length ? yearFilesUsed : candidateFiles
  );

  const result = buildWrapResult({
    year,
    playerTag: String(playerTag).trim(),
    playerDisplayName,
    totals,
    characterMap,
    opponentCharMap,
    stageMap,
    opponentMap,
    fromCache: false,
  });

  try {
    saveWrapCache(folderPath, year, {
      year,
      playerTag: String(playerTag).trim(),
      fingerprint: usedFingerprint,
      // Also store candidate fingerprint so quick path works when filenames encode year.
      candidateFingerprint: fingerprint,
      result,
      savedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("Failed to save year wrap cache:", err.message);
  }

  return result;
}

async function getYearWrap(folderPath, playerTag = "", options = {}) {
  const year = options.year || new Date().getFullYear();
  const force = !!options.force;

  if (!force) {
    const existing = loadWrapCache(folderPath, year);
    if (existing?.result && existing.playerTag === String(playerTag || "").trim()) {
      // Fast invalidation: compare candidate fingerprint without full parse.
      const pattern = path.join(folderPath, "**/*.slp").replace(/\\/g, "/");
      const allFiles = glob.sync(pattern, { nodir: true, absolute: true });
      const candidateFiles = allFiles.filter((f) => {
        const y = yearFromFileName(f);
        return y == null || y === year;
      });
      const fingerprint = fingerprintYearFiles(candidateFiles);
      if (
        existing.fingerprint === fingerprint ||
        existing.candidateFingerprint === fingerprint
      ) {
        sendProgress(1, 1, "cache");
        return { ...existing.result, fromCache: true };
      }
    }
  }

  return computeYearWrap(folderPath, playerTag, { year, force });
}

module.exports = {
  getYearWrap,
  computeYearWrap,
};
