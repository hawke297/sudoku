// Persistente Speicherung (Session, Highscores, Sudoku-Sammlung) über localStorage + JSON Export/Import

import { DIFFICULTY_NAMES } from "./solver.js";

const KEY_SESSION = "sudoku3_session_v1";
const KEY_HIGHSCORES = "sudoku3_highscores_v1";
const KEY_LIBRARY = "sudoku3_library_v1";
const MAX_ENTRIES = 50;

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function formatNowGerman() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}.${yyyy} ${hh}:${mi}`;
}

export function todayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isoToGermanDate(iso) {
  const [y, m, d] = (iso || "").split("-");
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(KEY_SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(data) {
  try {
    localStorage.setItem(KEY_SESSION, JSON.stringify(data));
  } catch {
    // Quota oder Private Mode ignorieren
  }
}

export function loadHighscores() {
  const base = {
    lastPlayerName: "Spieler",
    single: Object.fromEntries(DIFFICULTY_NAMES.map((d) => [d, []])),
    streaks: [],
  };
  try {
    const raw = localStorage.getItem(KEY_HIGHSCORES);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (typeof parsed.lastPlayerName === "string" && parsed.lastPlayerName.trim()) {
      base.lastPlayerName = parsed.lastPlayerName.trim();
    }
    for (const d of DIFFICULTY_NAMES) {
      if (Array.isArray(parsed.single?.[d])) base.single[d] = parsed.single[d].slice(0, MAX_ENTRIES);
    }
    if (Array.isArray(parsed.streaks)) base.streaks = parsed.streaks.slice(0, MAX_ENTRIES);
  } catch {
    return base;
  }
  return base;
}

export function saveHighscores(hs) {
  try {
    localStorage.setItem(KEY_HIGHSCORES, JSON.stringify(hs));
  } catch {}
}

export function addSingleScore(hs, { name, difficulty, seconds, helpsUsed, errors }) {
  const cleanName = (name || "").trim() || hs.lastPlayerName || "Spieler";
  hs.lastPlayerName = cleanName;
  const entry = {
    name: cleanName,
    difficulty,
    seconds: Math.max(0, Math.floor(seconds)),
    timestamp: formatNowGerman(),
    helpsUsed: Math.max(0, Math.floor(helpsUsed)),
    errors: Math.max(0, Math.floor(errors)),
  };
  const list = [...(hs.single[difficulty] || []), entry];
  list.sort((a, b) => a.seconds - b.seconds || a.errors - b.errors || a.helpsUsed - b.helpsUsed);
  hs.single[difficulty] = list.slice(0, MAX_ENTRIES);
  saveHighscores(hs);
  return entry;
}

export function addStreakScore(hs, { name, counts, totalSeconds, helpsUsed }) {
  const cleanName = (name || "").trim() || hs.lastPlayerName || "Spieler";
  hs.lastPlayerName = cleanName;
  const easy = counts.Easy || 0;
  const medium = counts.Medium || 0;
  const hard = counts.Hard || 0;
  const veryHard = counts["Very Hard"] || 0;
  const entry = {
    name: cleanName,
    timestamp: formatNowGerman(),
    totalSolved: easy + medium + hard + veryHard,
    easy,
    medium,
    hard,
    veryHard,
    totalSeconds: Math.max(0, Math.floor(totalSeconds)),
    helpsUsed: Math.max(0, Math.floor(helpsUsed)),
  };
  const list = [...(hs.streaks || []), entry];
  list.sort(
    (a, b) =>
      b.totalSolved - a.totalSolved ||
      (b.veryHard || 0) - (a.veryHard || 0) ||
      b.hard - a.hard ||
      b.medium - a.medium ||
      a.helpsUsed - b.helpsUsed ||
      a.totalSeconds - b.totalSeconds
  );
  hs.streaks = list.slice(0, MAX_ENTRIES);
  saveHighscores(hs);
  return entry;
}

export function loadLibrary() {
  try {
    const raw = localStorage.getItem(KEY_LIBRARY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.entries) ? parsed.entries : [];
  } catch {
    return [];
  }
}

export function saveLibrary(entries) {
  try {
    localStorage.setItem(KEY_LIBRARY, JSON.stringify({ entries }));
  } catch {}
}

export function upsertLibraryEntry(entries, data) {
  const nowStr = formatNowGerman();
  const cleanComment = (data.comment || "").trim() || `Sudoku (${data.difficulty || "Ohne Titel"})`;
  if (data.id) {
    const idx = entries.findIndex((e) => e.id === data.id);
    if (idx >= 0) {
      entries[idx] = {
        ...entries[idx],
        ...data,
        comment: cleanComment,
        createdAt: entries[idx].createdAt || nowStr,
      };
      saveLibrary(entries);
      return entries[idx];
    }
  }
  const entry = {
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    comment: cleanComment,
    createdAt: nowStr,
    puzzle: data.puzzle.slice(),
    solution: data.solution && data.solution.length === 81 ? data.solution.slice() : new Array(81).fill(0),
    difficulty: data.difficulty || "",
    difficultyIndex: data.difficultyIndex ?? 1,
    progress: data.progress ? data.progress.slice() : null,
    manualNotes: data.manualNotes ? data.manualNotes.map((r) => r.slice()) : null,
    autoExcluded: data.autoExcluded ? data.autoExcluded.map((r) => r.slice()) : null,
    elapsedSeconds: Math.max(0, Math.floor(data.elapsedSeconds || 0)),
    status: data.status || "Neu",
  };
  entries.unshift(entry);
  saveLibrary(entries);
  return entry;
}
