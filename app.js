// Sudoku 3 Web-App – Hauptcontroller (Spiel, Eigener Löser, Sudoku-Schule, Sammlung, Highscores, Drucken)

import {
  DIFFICULTY_NAMES,
  PEERS,
  SCHOOL_LESSONS,
  analyzePuzzle,
  bit,
  computeCandidateMasks,
  dailySeedForDate,
  findConflicts,
  findNextStep,
  findStepOfKind,
  generatePuzzle,
  generateSchoolExercise,
  ratePuzzleSE,
  solveGrid,
} from "./solver.js";
import {
  addSingleScore,
  addStreakScore,
  formatDuration,
  isoToGermanDate,
  loadHighscores,
  loadLibrary,
  loadSession,
  saveLibrary,
  saveSession,
  todayIsoDate,
  upsertLibraryEntry,
} from "./storage.js";

// ======================================================================
// DOM-Referenzen
// ======================================================================
const $ = (id) => document.getElementById(id);

const dom = {
  appTitle: $("app-title"),
  timerBadge: $("timer-badge"),
  navGame: $("nav-game"),
  navSolver: $("nav-solver"),
  navSchool: $("nav-school"),
  btnDaily: $("btn-daily"),
  btnSaveTop: $("btn-save-top"),
  btnLibrary: $("btn-library"),
  btnHighscores: $("btn-highscores"),
  btnPrint: $("btn-print"),
  btnOptions: $("btn-options"),
  btnTheme: $("btn-theme"),

  board: $("board"),
  bannerPause: $("banner-pause"),
  bannerDone: $("banner-done"),
  bannerLose: $("banner-lose"),
  bannerBusy: $("banner-busy"),

  statusGame: $("status-game"),
  lblStreak: $("lbl-streak"),
  livesBox: $("lives-box"),
  lblModeBadge: $("lbl-mode-badge"),

  statusSolver: $("status-solver"),
  lblSolverLeft: $("lbl-solver-left"),
  lblSolverRight: $("lbl-solver-right"),

  statusSchool: $("status-school"),
  lblSchoolLeft: $("lbl-school-left"),
  lblSchoolRight: $("lbl-school-right"),

  numRow: $("num-row"),

  controlsGame: $("controls-game"),
  btnNewGame: $("btn-new-game"),
  btnPause: $("btn-pause"),
  btnHelp: $("btn-help"),
  selDifficulty: $("sel-difficulty"),
  btnUndo: $("btn-undo"),
  btnNotes: $("btn-notes"),
  btnPencil: $("btn-pencil"),
  btnSaveGame: $("btn-save-game"),

  controlsSolver: $("controls-solver"),
  btnSolverSolve: $("btn-solver-solve"),
  btnSolverStep: $("btn-solver-step"),
  btnSolverReset: $("btn-solver-reset"),
  btnSolverClear: $("btn-solver-clear"),
  btnSolverSave: $("btn-solver-save"),
  btnSolverUndo: $("btn-solver-undo"),
  btnSolverNotes: $("btn-solver-notes"),
  btnSolverPencil: $("btn-solver-pencil"),
  btnSolverPlay: $("btn-solver-play"),
  btnSolverExit: $("btn-solver-exit"),

  controlsSchool: $("controls-school"),
  selLesson: $("sel-lesson"),
  selSchoolDifficulty: $("sel-school-difficulty"),
  btnSchoolNew: $("btn-school-new"),
  btnSchoolStep: $("btn-school-step"),
  btnSchoolRule: $("btn-school-rule"),
  btnSchoolSolve: $("btn-school-solve"),
  btnSchoolUndo: $("btn-school-undo"),
  btnSchoolNotes: $("btn-school-notes"),
  btnSchoolPencil: $("btn-school-pencil"),

  lblHint: $("lbl-hint"),

  modalBackdrop: $("modal-backdrop"),
  modalTitle: $("modal-title"),
  modalClose: $("modal-close"),
  modalBody: $("modal-body"),
  modalFooter: $("modal-footer"),

  printArea: $("print-area"),
};

// ======================================================================
// Globaler App-Zustand
// ======================================================================
const empty81 = () => new Array(81).fill(0);
const emptyNoteSets = () => Array.from({ length: 81 }, () => new Set());
const cloneNoteSets = (sets) => sets.map((s) => new Set(s));
const serializeNoteSets = (sets) => sets.map((s) => [...s].sort((a, b) => a - b));
const deserializeNoteSets = (arr) =>
  Array.isArray(arr) && arr.length === 81
    ? arr.map((r) => new Set(Array.isArray(r) ? r.filter((d) => d >= 1 && d <= 9) : []))
    : emptyNoteSets();

const state = {
  mode: "game", // "game" | "solver" | "school"
  theme: "dark", // "dark" | "light"
  notesMode: "auto", // "off" | "manual" | "auto"
  directErrorCheck: true, // true = 5-Leben-Modus, false = Freier Modus
  conflictHighlight: true,
  soundEnabled: true,
  pencilMode: false,
  seLabel: "",

  selectedIndex: -1,
  errorIndex: -1,
  errorTimer: null,

  // Aktives Brett (wird je nach Modus befüllt)
  givens: empty81(),
  grid: empty81(),
  solution: empty81(),
  manualNotes: emptyNoteSets(),
  autoExcluded: emptyNoteSets(),
  undoStack: [],
  redoStack: [],

  // Spielmodus-Zustand
  difficulty: 1, // 0..3
  gameActive: false,
  gameWon: false,
  gameLost: false,
  isPaused: false,
  isDaily: false,
  dailyDate: "",
  isCustomGame: false,
  activeLibraryId: null,
  activeLibraryComment: "",
  helpsLeft: 3,
  helpsUsed: 0,
  errorsCount: 0,
  elapsedSeconds: 0,

  // 5-Leben-Serie
  streakCounts: { Easy: 0, Medium: 0, Hard: 0, "Very Hard": 0 },
  streakSeconds: 0,
  streakHelps: 0,

  // Zwischengespeichertes Spiel beim Wechsel in Löser/Schule
  stashedGame: null,

  // Eigener Löser
  solver: {
    givens: empty81(),
    grid: empty81(),
    solution: null,
    analysis: null,
    autoExcluded: emptyNoteSets(),
    notesOn: true,
    undoStack: [],
    stepIndex: -1,
    focusCells: [],
    elimDigits: new Map(), // idx -> Set(digits)
    lastExplanation: "",
    activeLibraryId: null,
    activeLibraryComment: "",
  },

  // Sudoku-Schule
  school: {
    lessonId: "naked_single",
    difficultyPref: -1, // -1 = Auto, 0..3 = Easy..Very Hard
    givens: empty81(),
    grid: empty81(),
    solution: empty81(),
    autoExcluded: emptyNoteSets(),
    notesOn: true,
    undoStack: [],
    difficultyLabel: "",
    seLabel: "",
    solvedCount: 0,
    targetStep: null,
    hintStage: 0, // 0..3
    stepIndex: -1,
    focusCells: [],
    elimDigits: new Map(),
    statusText: "",
    statusClass: "",
    activeLibraryId: null,
    activeLibraryComment: "",
  },

  // Persistente Daten
  highscores: loadHighscores(),
  library: loadLibrary(),

  // Druck-Zwischenspeicher für inkrementelles Generieren
  printBatch: {
    difficulty: "1",
    items: [],
  },
};

let cellEls = [];
let numBtnEls = [];
let timerInterval = null;
let currentModalCloseCb = null;
const loseAudio = typeof Audio !== "undefined" ? new Audio("./lose.mp3") : null;
if (loseAudio) loseAudio.preload = "auto";

function playLoseSound() {
  if (!state.soundEnabled || !loseAudio) return;
  try {
    loseAudio.currentTime = 0;
    const p = loseAudio.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch {}
}

function fmtDiffSE(diff, se) {
  if (diff && se) return `${diff} · ${se}`;
  return diff || se || "";
}

// ======================================================================
// Hilfsfunktionen
// ======================================================================
function excludedSetsToMasks(sets) {
  const masks = new Int32Array(81);
  for (let i = 0; i < 81; i++) {
    let m = 0;
    for (const d of sets[i]) m |= bit(d);
    masks[i] = m;
  }
  return masks;
}

function getEffectiveNotesMode() {
  if (state.mode === "game") return state.notesMode;
  if (state.mode === "solver") return state.solver.notesOn ? "auto" : "off";
  return state.school.notesOn ? "auto" : "off";
}

function getCurrentGrid() {
  if (state.mode === "solver") return state.solver.grid;
  if (state.mode === "school") return state.school.grid;
  return state.grid;
}

function getCurrentGivens() {
  if (state.mode === "solver") return state.solver.givens;
  if (state.mode === "school") return state.school.givens;
  return state.givens;
}

function getCurrentAutoExcluded() {
  if (state.mode === "solver") return state.solver.autoExcluded;
  if (state.mode === "school") return state.school.autoExcluded;
  return state.autoExcluded;
}

function setHint(text, cls = "") {
  dom.lblHint.textContent = text;
  dom.lblHint.className = "hint-bar" + (cls ? ` ${cls}` : "");
}

function defaultHintForMode() {
  if (state.mode === "solver") {
    return "Eigener Löser: Vorgaben eintippen • ⌫ Löschen • Nächster Schritt erklärt 6 Logik-Techniken • ✎ Stift streicht Kandidaten rot";
  }
  if (state.mode === "school") {
    const lesson = SCHOOL_LESSONS.find((l) => l.id === state.school.lessonId) || SCHOOL_LESSONS[0];
    return `${lesson.title}: ${lesson.taskPrompt}`;
  }
  return "Klick / 1–9: Zahl • ⌫ / Entf: Löschen • ✎ Stift / N / Rechtsklick: Kandidat rot streichen • Strg+Z: Zurück";
}

function clearErrorFlash() {
  if (state.errorTimer) {
    clearTimeout(state.errorTimer);
    state.errorTimer = null;
  }
  state.errorIndex = -1;
}

function showBusy(text, workFn) {
  dom.bannerBusy.textContent = text;
  dom.bannerBusy.classList.remove("hidden");
  setTimeout(() => {
    try {
      workFn();
    } finally {
      dom.bannerBusy.classList.add("hidden");
    }
  }, 20);
}

function streakTotal() {
  const c = state.streakCounts;
  return (c.Easy || 0) + (c.Medium || 0) + (c.Hard || 0) + (c["Very Hard"] || 0);
}

function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "dark" ? "#0F172A" : "#F0F0F0");
  dom.btnTheme.textContent = state.theme === "dark" ? "☀️" : "🌙";
  dom.btnTheme.title = state.theme === "dark" ? "Helles Design aktivieren" : "Dunkles Design aktivieren";
}

// ======================================================================
// Initiales DOM-Gerüst (81 Zellen + 10 Zifferntasten)
// ======================================================================
function buildBoardDOM() {
  dom.board.innerHTML = "";
  cellEls = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const el = document.createElement("div");
    el.className = "cell";
    el.dataset.idx = String(i);
    el.dataset.r = String(r);
    el.dataset.c = String(c);
    el.setAttribute("role", "gridcell");
    el.addEventListener("click", () => onCellClicked(i));
    dom.board.appendChild(el);
    cellEls.push(el);
  }
}

function buildNumRowDOM() {
  dom.numRow.innerHTML = "";
  numBtnEls = [];
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement("button");
    btn.className = "num-btn";
    btn.textContent = String(d);
    btn.dataset.digit = String(d);
    btn.title = `Ziffer ${d} (Rechtsklick: Kandidat streichen/setzen)`;
    btn.addEventListener("click", (e) => onDigitButton(d, e.shiftKey || state.pencilMode));
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      onDigitButton(d, true);
    });
    dom.numRow.appendChild(btn);
    numBtnEls.push(btn);
  }
  const eraseBtn = document.createElement("button");
  eraseBtn.className = "num-btn erase";
  eraseBtn.textContent = "⌫";
  eraseBtn.title = "Feld leeren / rote Markierung entfernen (Entf / Backspace)";
  eraseBtn.addEventListener("click", () => onEraseAction());
  dom.numRow.appendChild(eraseBtn);
  numBtnEls.push(eraseBtn);
}

function populateSchoolLessons() {
  dom.selLesson.innerHTML = "";
  for (const lesson of SCHOOL_LESSONS) {
    const opt = document.createElement("option");
    opt.value = lesson.id;
    opt.textContent = lesson.shortName;
    dom.selLesson.appendChild(opt);
  }
}

// ======================================================================
// Rendering (Brett, Ziffernreihe, Status, Bedienleiste, Titel)
// ======================================================================
function renderAll() {
  renderTopbarAndMode();
  renderBoard();
  renderNumRow();
  renderStatusAndControls();
  persistSession();
}

function renderTopbarAndMode() {
  dom.navGame.classList.toggle("active", state.mode === "game");
  dom.navSolver.classList.toggle("active", state.mode === "solver");
  dom.navSchool.classList.toggle("active", state.mode === "school");

  dom.statusGame.classList.toggle("hidden", state.mode !== "game");
  dom.statusSolver.classList.toggle("hidden", state.mode !== "solver");
  dom.statusSchool.classList.toggle("hidden", state.mode !== "school");

  dom.controlsGame.classList.toggle("hidden", state.mode !== "game");
  dom.controlsSolver.classList.toggle("hidden", state.mode !== "solver");
  dom.controlsSchool.classList.toggle("hidden", state.mode !== "school");

  dom.timerBadge.classList.toggle("hidden", state.mode !== "game");
  dom.timerBadge.textContent = formatDuration(state.elapsedSeconds);

  let title = "Sudoku 3";
  if (state.mode === "game") {
    const diff = DIFFICULTY_NAMES[state.difficulty] || "Medium";
    const ds = fmtDiffSE(diff, state.seLabel);
    if (state.isDaily) title = `Sudoku 3 · Tag (${ds})`;
    else if (state.activeLibraryComment) title = state.seLabel ? `Sudoku 3 · ${state.activeLibraryComment} (${state.seLabel})` : `Sudoku 3 · ${state.activeLibraryComment}`;
    else title = `Sudoku 3 · ${ds}`;
  } else if (state.mode === "solver") {
    const ds = fmtDiffSE(state.solver.analysis?.difficultyLabel, state.solver.analysis?.seLabel);
    title = ds ? `Sudoku 3 · Löser (${ds})` : "Sudoku 3 · Löser";
  } else {
    const ds = fmtDiffSE(state.school.difficultyLabel, state.school.seLabel);
    title = ds ? `Sudoku 3 · Schule (${ds})` : "Sudoku 3 · Schule";
  }
  dom.appTitle.textContent = title;
  document.title = title;

  // Overlays
  dom.bannerPause.classList.toggle("hidden", !(state.mode === "game" && state.isPaused));
  dom.bannerDone.classList.toggle("hidden", !(state.mode === "game" && state.gameWon && !dom.bannerDone.dataset.dismissed));
  dom.bannerLose.classList.toggle("hidden", !(state.mode === "game" && state.gameLost && !dom.bannerLose.dataset.dismissed));
}

function renderBoard() {
  const hideBoard = state.mode === "game" && state.isPaused;
  const grid = getCurrentGrid();
  const givens = getCurrentGivens();
  const autoExcl = getCurrentAutoExcluded();
  const notesMode = getEffectiveNotesMode();
  const autoMasks = notesMode === "auto" && !hideBoard ? computeCandidateMasks(grid) : null;
  const conflicts = state.conflictHighlight && !hideBoard ? findConflicts(grid) : new Set();

  const sel = hideBoard ? -1 : state.selectedIndex;
  const selR = sel >= 0 ? Math.floor(sel / 9) : -1;
  const selC = sel >= 0 ? sel % 9 : -1;
  const selB = sel >= 0 ? Math.floor(selR / 3) * 3 + Math.floor(selC / 3) : -1;
  const selDigit = sel >= 0 && grid[sel] !== 0 ? grid[sel] : 0;

  let stepIdx = -1;
  let focusSet = new Set();
  let elimMap = new Map();
  if (state.mode === "solver") {
    stepIdx = state.solver.stepIndex;
    focusSet = new Set(state.solver.focusCells);
    elimMap = state.solver.elimDigits;
  } else if (state.mode === "school") {
    stepIdx = state.school.stepIndex;
    focusSet = new Set(state.school.focusCells);
    elimMap = state.school.elimDigits;
  }

  for (let i = 0; i < 81; i++) {
    const el = cellEls[i];
    el.className = "cell";
    if (hideBoard) {
      el.textContent = "";
      continue;
    }

    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    const val = grid[i];
    const isGiven = givens[i] !== 0;

    if (isGiven) el.classList.add("given");
    else if ((state.mode === "solver" || state.mode === "school") && val !== 0) {
      el.classList.add("solved");
    }

    if (sel >= 0 && (r === selR || c === selC || b === selB)) {
      el.classList.add("cross");
    }

    if (val !== 0 && selDigit !== 0 && val === selDigit) {
      el.classList.add("highlight");
    }

    if (focusSet.has(i) && stepIdx !== i) {
      el.classList.add("pair");
    }
    if (elimMap.has(i) && stepIdx !== i) {
      el.classList.add("elim");
    }
    if (stepIdx === i) {
      el.classList.add("step");
    }

    if (conflicts.has(i)) {
      el.classList.add("conflict");
    }
    if (state.mode === "game" && state.errorIndex === i) {
      el.classList.add("error");
    }
    if (sel === i) {
      el.classList.add("selected");
    }

    if (val !== 0) {
      el.textContent = String(val);
    } else if (notesMode === "auto" && autoMasks) {
      const m = autoMasks[i];
      const excl = autoExcl[i];
      const stepElims = elimMap.get(i);
      if (m === 0) {
        el.textContent = "";
      } else {
        const wrap = document.createElement("div");
        wrap.className = "notes-grid";
        for (let d = 1; d <= 9; d++) {
          const item = document.createElement("span");
          item.className = "note-item";
          if (m & bit(d)) {
            item.textContent = String(d);
            const isStruck = excl.has(d) || (stepElims && stepElims.has(d));
            if (isStruck) item.classList.add("struck");
            else if (selDigit === d) item.classList.add("hl");
          }
          wrap.appendChild(item);
        }
        el.textContent = "";
        el.appendChild(wrap);
      }
    } else if (notesMode === "manual" && state.mode === "game") {
      const manual = state.manualNotes[i];
      if (!manual || manual.size === 0) {
        el.textContent = "";
      } else {
        const wrap = document.createElement("div");
        wrap.className = "notes-grid";
        for (let d = 1; d <= 9; d++) {
          const item = document.createElement("span");
          item.className = "note-item manual";
          if (manual.has(d)) {
            item.textContent = String(d);
            if (selDigit === d) item.classList.add("hl");
          }
          wrap.appendChild(item);
        }
        el.textContent = "";
        el.appendChild(wrap);
      }
    } else {
      el.textContent = "";
    }
  }
}

function renderNumRow() {
  const grid = getCurrentGrid();
  const hideCompleted =
    state.mode === "game" && state.gameActive && !state.isPaused && state.directErrorCheck;
  const counts = new Array(10).fill(0);
  if (hideCompleted) {
    for (let i = 0; i < 81; i++) {
      if (grid[i] >= 1 && grid[i] <= 9 && grid[i] === state.solution[i]) {
        counts[grid[i]]++;
      }
    }
  }

  for (let d = 1; d <= 9; d++) {
    const btn = numBtnEls[d - 1];
    btn.classList.toggle("pencil", state.pencilMode);
    btn.classList.toggle("done-hidden", hideCompleted && counts[d] >= 9);
  }
}

function renderStatusAndControls() {
  // Stift-Tasten synchron halten
  for (const btn of [dom.btnPencil, dom.btnSolverPencil, dom.btnSchoolPencil]) {
    btn.setAttribute("aria-pressed", state.pencilMode ? "true" : "false");
    btn.innerHTML = state.pencilMode ? "✎ Stift:<br />An" : "✎ Stift:<br />Aus";
  }

  if (state.mode === "game") {
    dom.lblStreak.textContent = `Serie: ${streakTotal()}`;
    dom.livesBox.classList.toggle("invisible", !state.directErrorCheck || state.isCustomGame);
    const xEls = dom.livesBox.querySelectorAll(".life-x");
    xEls.forEach((el, idx) => el.classList.toggle("active", idx < state.errorsCount));

    const seSuffix = state.seLabel ? ` · ${state.seLabel}` : "";
    if (state.isDaily) {
      dom.lblModeBadge.textContent = `Tages-Sudoku (${isoToGermanDate(state.dailyDate)})${seSuffix}`;
    } else if (state.isCustomGame) {
      dom.lblModeBadge.textContent = `${state.activeLibraryComment || "Eigenes Sudoku"}${seSuffix}`;
    } else if (!state.directErrorCheck) {
      dom.lblModeBadge.textContent = `Freier Modus${seSuffix}`;
    } else {
      dom.lblModeBadge.textContent = `${DIFFICULTY_NAMES[state.difficulty]}${seSuffix}`;
    }

    dom.selDifficulty.value = String(state.difficulty);
    dom.btnPause.disabled = !state.gameActive || state.gameWon || state.gameLost;
    dom.btnPause.textContent = state.isPaused ? "Weiter" : "Pause";
    dom.btnHelp.disabled =
      !state.gameActive || state.isPaused || state.gameWon || state.gameLost || state.helpsLeft <= 0;
    dom.btnHelp.textContent = `Hilfe (${state.helpsLeft})`;
    dom.btnUndo.disabled = state.undoStack.length === 0 || state.isPaused;

    const noteLbl =
      state.notesMode === "auto" ? "Notizen:<br />Auto" : state.notesMode === "manual" ? "Notizen:<br />Manuell" : "Notizen:<br />Aus";
    dom.btnNotes.innerHTML = noteLbl;
  } else if (state.mode === "solver") {
    const a = state.solver.analysis;
    const givensCount = state.solver.givens.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0);
    if (a && a.difficultyLabel) {
      const sePart = a.seLabel ? ` · ${a.seLabel}` : "";
      dom.lblSolverLeft.textContent = `Vorgaben: ${givensCount} · ${a.difficultyLabel}${sePart}`;
    } else {
      dom.lblSolverLeft.textContent = `Vorgaben: ${givensCount}`;
    }

    if (!a || givensCount === 0) {
      dom.lblSolverRight.textContent = "Zahlen eingeben…";
      dom.lblSolverRight.style.color = "var(--muted-fg)";
    } else if (!a.valid) {
      dom.lblSolverRight.textContent = "Konflikt in Vorgaben!";
      dom.lblSolverRight.style.color = "var(--status-err)";
    } else if (a.solutionCount === 0) {
      dom.lblSolverRight.textContent = "Keine Lösung möglich";
      dom.lblSolverRight.style.color = "var(--status-err)";
    } else if (a.solutionCount === 1) {
      dom.lblSolverRight.textContent = "Eindeutig lösbar ✓";
      dom.lblSolverRight.style.color = "var(--status-ok)";
    } else {
      dom.lblSolverRight.textContent = "Mehrere Lösungen";
      dom.lblSolverRight.style.color = "var(--status-warn)";
    }

    const canSolve = !!(a && a.valid && a.solutionCount >= 1);
    const hasEmpty = state.solver.grid.includes(0);
    const hasAdded = state.solver.grid.some((v, i) => v !== 0 && state.solver.givens[i] === 0);
    dom.btnSolverSolve.disabled = !canSolve || !hasEmpty;
    dom.btnSolverStep.disabled = !canSolve || !hasEmpty;
    dom.btnSolverReset.disabled = !hasAdded && state.solver.autoExcluded.every((s) => s.size === 0);
    dom.btnSolverPlay.disabled = !canSolve;
    dom.btnSolverUndo.disabled = state.solver.undoStack.length === 0;
    dom.btnSolverNotes.innerHTML = state.solver.notesOn ? "Notizen:<br />Auto" : "Notizen:<br />Aus";
  } else if (state.mode === "school") {
    dom.selLesson.value = state.school.lessonId;
    dom.selSchoolDifficulty.value = String(state.school.difficultyPref);
    const ds = fmtDiffSE(state.school.difficultyLabel, state.school.seLabel);
    const diffPart = ds ? ` · ${ds}` : "";
    dom.lblSchoolLeft.textContent = `Schule${diffPart} · Gelöst: ${state.school.solvedCount}`;
    dom.lblSchoolRight.textContent = state.school.statusText;
    dom.lblSchoolRight.style.color =
      state.school.statusClass === "ok"
        ? "var(--status-ok)"
        : state.school.statusClass === "err"
        ? "var(--status-err)"
        : state.school.statusClass === "pair"
        ? "var(--pair-border)"
        : "var(--muted-fg)";

    dom.btnSchoolStep.disabled = !state.school.grid.includes(0);
    dom.btnSchoolSolve.disabled = !state.school.grid.includes(0);
    dom.btnSchoolUndo.disabled = state.school.undoStack.length === 0;
    dom.btnSchoolNotes.innerHTML = state.school.notesOn ? "Notizen:<br />Auto" : "Notizen:<br />Aus";
  }
}

// ======================================================================
// Timer & Session-Persistenz
// ======================================================================
function startTimerLoop() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (
      state.mode === "game" &&
      state.gameActive &&
      !state.isPaused &&
      !state.gameWon &&
      !state.gameLost &&
      dom.modalBackdrop.classList.contains("hidden")
    ) {
      state.elapsedSeconds++;
      dom.timerBadge.textContent = formatDuration(state.elapsedSeconds);
      if (state.elapsedSeconds % 5 === 0) persistSession();
    }
  }, 1000);
}

function persistSession() {
  const gameSnap = state.stashedGame
    ? state.stashedGame
    : {
        givens: state.givens.slice(),
        grid: state.grid.slice(),
        solution: state.solution.slice(),
        manualNotes: serializeNoteSets(state.manualNotes),
        autoExcluded: serializeNoteSets(state.autoExcluded),
        difficulty: state.difficulty,
        gameActive: state.gameActive,
        gameWon: state.gameWon,
        gameLost: state.gameLost,
        isDaily: state.isDaily,
        dailyDate: state.dailyDate,
        isCustomGame: state.isCustomGame,
        activeLibraryId: state.activeLibraryId,
        activeLibraryComment: state.activeLibraryComment,
        helpsLeft: state.helpsLeft,
        helpsUsed: state.helpsUsed,
        errorsCount: state.errorsCount,
        elapsedSeconds: state.elapsedSeconds,
      };
  saveSession({
    theme: state.theme,
    notesMode: state.notesMode,
    directErrorCheck: state.directErrorCheck,
    conflictHighlight: state.conflictHighlight,
    soundEnabled: state.soundEnabled,
    streakCounts: state.streakCounts,
    streakSeconds: state.streakSeconds,
    streakHelps: state.streakHelps,
    schoolSolvedCount: state.school.solvedCount,
    game: gameSnap,
  });
}

function restoreSession() {
  const s = loadSession();
  if (!s) {
    applyTheme("dark");
    startNewGame(1);
    return;
  }
  applyTheme(s.theme || "dark");
  if (["off", "manual", "auto"].includes(s.notesMode)) state.notesMode = s.notesMode;
  if (typeof s.directErrorCheck === "boolean") state.directErrorCheck = s.directErrorCheck;
  if (typeof s.conflictHighlight === "boolean") state.conflictHighlight = s.conflictHighlight;
  if (typeof s.soundEnabled === "boolean") state.soundEnabled = s.soundEnabled;
  if (s.streakCounts) {
    state.streakCounts = {
      Easy: s.streakCounts.Easy || 0,
      Medium: s.streakCounts.Medium || 0,
      Hard: s.streakCounts.Hard || 0,
      "Very Hard": s.streakCounts["Very Hard"] || 0,
    };
  }
  state.streakSeconds = s.streakSeconds || 0;
  state.streakHelps = s.streakHelps || 0;
  state.school.solvedCount = s.schoolSolvedCount || 0;

  const g = s.game;
  if (g && Array.isArray(g.givens) && g.givens.length === 81 && g.solution?.length === 81 && g.solution.some((v) => v > 0)) {
    state.givens = g.givens.slice();
    state.grid = g.grid.slice();
    state.solution = g.solution.slice();
    state.manualNotes = deserializeNoteSets(g.manualNotes);
    state.autoExcluded = deserializeNoteSets(g.autoExcluded);
    state.difficulty = g.difficulty ?? 1;
    state.gameActive = !!g.gameActive;
    state.gameWon = !!g.gameWon;
    state.gameLost = !!g.gameLost;
    state.isPaused = state.gameActive && !state.gameWon && !state.gameLost;
    state.isDaily = !!g.isDaily;
    state.dailyDate = g.dailyDate || "";
    state.isCustomGame = !!g.isCustomGame;
    state.activeLibraryId = g.activeLibraryId || null;
    state.activeLibraryComment = g.activeLibraryComment || "";
    state.helpsLeft = g.helpsLeft ?? 3;
    state.helpsUsed = g.helpsUsed ?? 0;
    state.errorsCount = g.errorsCount ?? 0;
    state.elapsedSeconds = g.elapsedSeconds ?? 0;
    const se = ratePuzzleSE(state.givens, state.solution);
    state.seLabel = `SE ${se.rating.toFixed(1)}`;
    renderAll();
    setHint(state.isPaused ? "Gespeichertes Spiel pausiert geladen – klicke auf „Weiter“." : defaultHintForMode());
  } else {
    startNewGame(1);
  }
}

// ======================================================================
// Moduswechsel (Spiel / Löser / Schule) mit Spiel-Stash
// ======================================================================
function stashCurrentGameIfNeeded() {
  if (state.mode !== "game" || state.stashedGame) return;
  if (!state.gameActive && !state.grid.some((v) => v > 0)) return;
  state.stashedGame = {
    givens: state.givens.slice(),
    grid: state.grid.slice(),
    solution: state.solution.slice(),
    manualNotes: serializeNoteSets(state.manualNotes),
    autoExcluded: serializeNoteSets(state.autoExcluded),
    difficulty: state.difficulty,
    gameActive: state.gameActive,
    gameWon: state.gameWon,
    gameLost: state.gameLost,
    isDaily: state.isDaily,
    dailyDate: state.dailyDate,
    isCustomGame: state.isCustomGame,
    activeLibraryId: state.activeLibraryId,
    activeLibraryComment: state.activeLibraryComment,
    helpsLeft: state.helpsLeft,
    helpsUsed: state.helpsUsed,
    errorsCount: state.errorsCount,
    elapsedSeconds: state.elapsedSeconds,
  };
}

function restoreStashedGame() {
  const g = state.stashedGame;
  state.stashedGame = null;
  if (!g) return;
  state.givens = g.givens.slice();
  state.grid = g.grid.slice();
  state.solution = g.solution.slice();
  state.manualNotes = deserializeNoteSets(g.manualNotes);
  state.autoExcluded = deserializeNoteSets(g.autoExcluded);
  state.difficulty = g.difficulty;
  state.gameActive = g.gameActive;
  state.gameWon = g.gameWon;
  state.gameLost = g.gameLost;
  state.isPaused = g.gameActive && !g.gameWon && !g.gameLost;
  state.isDaily = g.isDaily;
  state.dailyDate = g.dailyDate;
  state.isCustomGame = g.isCustomGame;
  state.activeLibraryId = g.activeLibraryId;
  state.activeLibraryComment = g.activeLibraryComment;
  state.helpsLeft = g.helpsLeft;
  state.helpsUsed = g.helpsUsed;
  state.errorsCount = g.errorsCount;
  state.elapsedSeconds = g.elapsedSeconds;
  state.undoStack = [];
  state.redoStack = [];
}

function switchMode(newMode) {
  if (state.mode === newMode) return;
  clearErrorFlash();
  if (state.mode === "game") {
    stashCurrentGameIfNeeded();
  }
  state.mode = newMode;
  state.selectedIndex = -1;
  state.pencilMode = false;

  if (newMode === "game") {
    restoreStashedGame();
    setHint(state.isPaused ? "Laufendes Spiel pausiert wiederhergestellt – klicke auf „Weiter“." : defaultHintForMode());
    renderAll();
  } else if (newMode === "solver") {
    reanalyzeSolver();
    setHint(state.solver.lastExplanation || defaultHintForMode());
    renderAll();
  } else if (newMode === "school") {
    if (!state.school.grid.some((v) => v > 0)) {
      generateNewSchoolExercise(state.school.lessonId);
    } else {
      refreshSchoolTargetStep(false);
      setHint(defaultHintForMode());
      renderAll();
    }
  }
}

// ======================================================================
// SPIELMODUS
// ======================================================================
function startNewGame(difficulty, opts = {}) {
  const diff = Math.max(0, Math.min(3, Number(difficulty)));
  showBusy(`Generiere ${DIFFICULTY_NAMES[diff]}-Sudoku…`, () => {
    const seed = opts.seed ?? null;
    const { puzzle, solution } = opts.puzzle
      ? { puzzle: opts.puzzle.slice(), solution: opts.solution.slice() }
      : generatePuzzle(diff, seed);

    state.stashedGame = null;
    state.mode = "game";
    state.difficulty = diff;
    state.givens = puzzle.slice();
    state.grid = opts.progress ? opts.progress.slice() : puzzle.slice();
    state.solution = solution.slice();
    state.manualNotes = opts.manualNotes ? deserializeNoteSets(opts.manualNotes) : emptyNoteSets();
    state.autoExcluded = opts.autoExcluded ? deserializeNoteSets(opts.autoExcluded) : emptyNoteSets();
    state.undoStack = [];
    state.redoStack = [];
    state.selectedIndex = -1;
    clearErrorFlash();
    state.pencilMode = false;

    state.gameActive = true;
    state.gameWon = false;
    state.gameLost = false;
    state.isPaused = false;
    state.isDaily = !!opts.isDaily;
    state.dailyDate = opts.dailyDate || "";
    state.isCustomGame = !!opts.isCustomGame;
    state.activeLibraryId = opts.libraryId || null;
    state.activeLibraryComment = opts.libraryComment || "";
    state.helpsLeft = 3;
    state.helpsUsed = 0;
    state.errorsCount = 0;
    state.elapsedSeconds = opts.elapsedSeconds || 0;
    const se = ratePuzzleSE(state.givens, state.solution);
    state.seLabel = `SE ${se.rating.toFixed(1)}`;
    delete dom.bannerDone.dataset.dismissed;
    delete dom.bannerLose.dataset.dismissed;

    setHint(defaultHintForMode());
    renderAll();
  });
}

function pushGameUndo() {
  state.undoStack.push({
    grid: state.grid.slice(),
    manualNotes: cloneNoteSets(state.manualNotes),
    autoExcluded: cloneNoteSets(state.autoExcluded),
  });
  if (state.undoStack.length > 150) state.undoStack.shift();
  state.redoStack = [];
}

function gameUndo() {
  if (state.mode !== "game" || state.isPaused || state.undoStack.length === 0) return;
  state.redoStack.push({
    grid: state.grid.slice(),
    manualNotes: cloneNoteSets(state.manualNotes),
    autoExcluded: cloneNoteSets(state.autoExcluded),
  });
  const snap = state.undoStack.pop();
  state.grid = snap.grid;
  state.manualNotes = snap.manualNotes;
  state.autoExcluded = snap.autoExcluded;
  clearErrorFlash();
  renderAll();
}

function gameRedo() {
  if (state.mode !== "game" || state.isPaused || state.redoStack.length === 0) return;
  state.undoStack.push({
    grid: state.grid.slice(),
    manualNotes: cloneNoteSets(state.manualNotes),
    autoExcluded: cloneNoteSets(state.autoExcluded),
  });
  const snap = state.redoStack.pop();
  state.grid = snap.grid;
  state.manualNotes = snap.manualNotes;
  state.autoExcluded = snap.autoExcluded;
  clearErrorFlash();
  renderAll();
}

function cleanupPeerNotesAfterPlace(idx, digit) {
  for (const p of PEERS[idx]) {
    state.manualNotes[p].delete(digit);
  }
}

function gameEnterDigit(digit, asNote) {
  if (!state.gameActive || state.isPaused || state.gameWon || state.gameLost) return;
  const idx = state.selectedIndex;
  if (idx < 0) {
    setHint("Bitte zuerst ein Feld auswählen.");
    return;
  }
  if (state.givens[idx] !== 0) return;

  if (asNote) {
    if (state.grid[idx] !== 0) return;
    if (state.notesMode === "off") state.notesMode = "manual";
    pushGameUndo();
    if (state.notesMode === "auto") {
      if (state.autoExcluded[idx].has(digit)) state.autoExcluded[idx].delete(digit);
      else state.autoExcluded[idx].add(digit);
    } else {
      if (state.manualNotes[idx].has(digit)) state.manualNotes[idx].delete(digit);
      else state.manualNotes[idx].add(digit);
    }
    renderAll();
    return;
  }

  // Direkt-Fehlerprüfung (5-Leben-Modus)
  if (state.directErrorCheck && !state.isCustomGame) {
    if (digit !== state.solution[idx]) {
      state.errorsCount++;
      clearErrorFlash();
      state.errorIndex = idx;
      state.errorTimer = setTimeout(() => {
        state.errorIndex = -1;
        renderBoard();
      }, 5000);

      if (state.errorsCount >= 5) {
        triggerGameLose();
      } else {
        setHint(`Falsche Zahl (${digit}) – noch ${5 - state.errorsCount} Leben übrig.`, "hint-warn");
        renderAll();
      }
      return;
    }
  } else if (state.directErrorCheck && state.isCustomGame && state.solution[idx] > 0) {
    // Auch bei eigenen Sudokus direkt prüfen, aber ohne Highscore/Serie
    if (digit !== state.solution[idx]) {
      clearErrorFlash();
      state.errorIndex = idx;
      state.errorTimer = setTimeout(() => {
        state.errorIndex = -1;
        renderBoard();
      }, 5000);
      setHint(`Passt nicht zur Lösung (${digit}).`, "hint-warn");
      renderAll();
      return;
    }
  }

  clearErrorFlash();
  pushGameUndo();
  state.grid[idx] = digit;
  state.manualNotes[idx].clear();
  state.autoExcluded[idx].clear();
  cleanupPeerNotesAfterPlace(idx, digit);
  checkGameWin();
  renderAll();
}

function gameEraseCell() {
  if (!state.gameActive || state.isPaused || state.gameWon || state.gameLost) return;
  const idx = state.selectedIndex;
  if (idx < 0) return;

  if (state.errorIndex === idx) {
    clearErrorFlash();
    renderBoard();
    return;
  }
  if (state.givens[idx] !== 0) return;

  if (state.grid[idx] !== 0 || state.manualNotes[idx].size > 0 || state.autoExcluded[idx].size > 0) {
    pushGameUndo();
    state.grid[idx] = 0;
    state.manualNotes[idx].clear();
    state.autoExcluded[idx].clear();
    renderAll();
  }
}

function gameUseHelp() {
  if (!state.gameActive || state.isPaused || state.gameWon || state.gameLost || state.helpsLeft <= 0) return;
  let idx = state.selectedIndex;
  if (idx < 0 || state.grid[idx] !== 0) {
    const empties = [];
    for (let i = 0; i < 81; i++) if (state.grid[i] === 0) empties.push(i);
    if (empties.length === 0) return;
    idx = empties[Math.floor(Math.random() * empties.length)];
    state.selectedIndex = idx;
  }
  pushGameUndo();
  const digit = state.solution[idx];
  state.grid[idx] = digit;
  state.manualNotes[idx].clear();
  state.autoExcluded[idx].clear();
  cleanupPeerNotesAfterPlace(idx, digit);
  state.helpsLeft--;
  state.helpsUsed++;
  setHint(`Hilfe genutzt: Z${Math.floor(idx / 9) + 1} S${(idx % 9) + 1} = ${digit}.`, "hint-ok");
  checkGameWin();
  renderAll();
}

function checkGameWin() {
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0) return;
  }
  if (findConflicts(state.grid).size > 0) {
    setHint("Alle Felder voll, aber es gibt noch Konflikte!", "hint-warn");
    return;
  }

  state.gameWon = true;
  state.gameActive = false;
  delete dom.bannerDone.dataset.dismissed;

  // Gespeichertes Bibliotheks-Sudoku automatisch als „Gelöst“ markieren
  if (state.activeLibraryId) {
    const entry = state.library.find((e) => e.id === state.activeLibraryId);
    if (entry) {
      entry.status = "Gelöst";
      entry.progress = state.grid.slice();
      entry.elapsedSeconds = state.elapsedSeconds;
      saveLibrary(state.library);
    }
  }

  if (!state.isCustomGame) {
    const diffName = DIFFICULTY_NAMES[state.difficulty];
    if (state.directErrorCheck) {
      state.streakCounts[diffName] = (state.streakCounts[diffName] || 0) + 1;
      state.streakSeconds += state.elapsedSeconds;
      state.streakHelps += state.helpsUsed;
    }
    renderAll();
    promptSingleHighscore(diffName);
  } else {
    setHint("Sudoku gelöst! 🎉", "hint-ok");
  }
}

function triggerGameLose(reasonText = "5 Fehler erreicht – YOU LOSE.") {
  state.gameLost = true;
  state.gameActive = false;
  state.isPaused = false;
  delete dom.bannerLose.dataset.dismissed;
  playLoseSound();
  setHint(reasonText, "hint-warn");
  renderAll();

  if (!state.isCustomGame && state.directErrorCheck && streakTotal() > 0) {
    promptStreakHighscore();
  } else {
    resetStreak();
  }
}

function resetStreak() {
  state.streakCounts = { Easy: 0, Medium: 0, Hard: 0, "Very Hard": 0 };
  state.streakSeconds = 0;
  state.streakHelps = 0;
}

// ======================================================================
// EIGENER LÖSER
// ======================================================================
function reanalyzeSolver() {
  const sv = state.solver;
  const hasAny = sv.givens.some((v) => v !== 0);
  if (!hasAny) {
    sv.analysis = null;
    sv.solution = null;
    return;
  }
  sv.analysis = analyzePuzzle(sv.givens);
  sv.solution = sv.analysis.solution;
}

function pushSolverUndo() {
  const sv = state.solver;
  sv.undoStack.push({
    givens: sv.givens.slice(),
    grid: sv.grid.slice(),
    autoExcluded: cloneNoteSets(sv.autoExcluded),
  });
  if (sv.undoStack.length > 150) sv.undoStack.shift();
}

function solverUndo() {
  const sv = state.solver;
  if (sv.undoStack.length === 0) return;
  const snap = sv.undoStack.pop();
  sv.givens = snap.givens;
  sv.grid = snap.grid;
  sv.autoExcluded = snap.autoExcluded;
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  reanalyzeSolver();
  renderAll();
}

function solverEnterDigit(digit, asNote) {
  const sv = state.solver;
  const idx = state.selectedIndex;
  if (idx < 0) {
    setHint("Bitte zuerst ein Feld im Löser auswählen.");
    return;
  }

  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();

  if (asNote) {
    if (sv.grid[idx] !== 0) return;
    if (!sv.notesOn) sv.notesOn = true;
    pushSolverUndo();
    if (sv.autoExcluded[idx].has(digit)) sv.autoExcluded[idx].delete(digit);
    else sv.autoExcluded[idx].add(digit);
    renderAll();
    return;
  }

  pushSolverUndo();
  // Gleiche Ziffer erneut antippen löscht sie (praktisch am Touchscreen)
  if (sv.givens[idx] === digit) {
    sv.givens[idx] = 0;
    sv.grid[idx] = 0;
  } else {
    sv.givens[idx] = digit;
    sv.grid[idx] = digit;
    sv.autoExcluded[idx].clear();
  }
  // Eventuelle alte Lösungseinträge neu auf Vorgaben zurücksetzen, falls Vorgaben geändert wurden
  for (let i = 0; i < 81; i++) {
    if (sv.givens[i] === 0 && sv.grid[i] !== 0 && sv.grid[i] === digit && PEERS[idx].includes(i)) {
      sv.grid[i] = 0;
    }
  }
  reanalyzeSolver();
  sv.lastExplanation = "";
  setHint(defaultHintForMode());
  renderAll();
}

function solverEraseCell() {
  const sv = state.solver;
  const idx = state.selectedIndex;
  if (idx < 0) return;
  if (sv.givens[idx] === 0 && sv.grid[idx] === 0 && sv.autoExcluded[idx].size === 0) return;
  pushSolverUndo();
  sv.givens[idx] = 0;
  sv.grid[idx] = 0;
  sv.autoExcluded[idx].clear();
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  reanalyzeSolver();
  renderAll();
}

function solverNextStep() {
  const sv = state.solver;
  if (!sv.analysis || !sv.analysis.valid || sv.analysis.solutionCount === 0) return;
  if (!sv.grid.includes(0)) return;

  const exclMasks = excludedSetsToMasks(sv.autoExcluded);
  let step = findNextStep(sv.grid, sv.solution, exclMasks);
  if (!step) {
    // Fallback ohne benutzerdefinierte Streichungen (falls zu viel gestrichen wurde)
    step = findNextStep(sv.grid, sv.solution, null);
  }
  if (!step) {
    setHint("Kein weiterer Schritt gefunden – prüfe ggf. gestrichene Kandidaten.", "hint-warn");
    return;
  }

  pushSolverUndo();
  sv.focusCells = step.focusCells || [];
  sv.elimDigits = new Map();

  if (step.eliminations && step.eliminations.length > 0) {
    sv.stepIndex = -1;
    sv.notesOn = true;
    for (const [cellIdx, d] of step.eliminations) {
      sv.autoExcluded[cellIdx].add(d);
      if (!sv.elimDigits.has(cellIdx)) sv.elimDigits.set(cellIdx, new Set());
      sv.elimDigits.get(cellIdx).add(d);
    }
    sv.lastExplanation = `${step.technique}: ${step.explanation}`;
    setHint(sv.lastExplanation, "hint-pair");
  } else if (step.index >= 0 && step.digit > 0) {
    sv.grid[step.index] = step.digit;
    sv.autoExcluded[step.index].clear();
    sv.stepIndex = step.index;
    state.selectedIndex = step.index;
    sv.lastExplanation = `${step.technique}: ${step.explanation}`;
    setHint(sv.lastExplanation, "hint-ok");
  }
  renderAll();
}

function solverSolveAll() {
  const sv = state.solver;
  if (!sv.analysis || !sv.analysis.valid || sv.analysis.solutionCount === 0) return;
  const res = solveGrid(sv.grid, 1);
  const sol = res.solution || sv.solution;
  if (!sol) return;
  pushSolverUndo();
  sv.grid = sol.slice();
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  sv.lastExplanation = "Sudoku komplett gelöst ✓";
  setHint(sv.lastExplanation, "hint-ok");
  renderAll();
}

function solverResetSolution() {
  const sv = state.solver;
  pushSolverUndo();
  sv.grid = sv.givens.slice();
  sv.autoExcluded = emptyNoteSets();
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  sv.lastExplanation = "Gelöste Felder und Streichungen zurückgesetzt.";
  setHint(sv.lastExplanation);
  renderAll();
}

function solverClearBoard() {
  const sv = state.solver;
  pushSolverUndo();
  sv.givens = empty81();
  sv.grid = empty81();
  sv.solution = null;
  sv.analysis = null;
  sv.autoExcluded = emptyNoteSets();
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  sv.activeLibraryId = null;
  sv.activeLibraryComment = "";
  sv.lastExplanation = "Brett geleert – gib ein neues Sudoku ein.";
  setHint(sv.lastExplanation);
  renderAll();
}

function solverPlayOwn() {
  const sv = state.solver;
  if (!sv.analysis || !sv.analysis.valid || sv.analysis.solutionCount === 0 || !sv.solution) return;
  startNewGame(sv.analysis.difficultyIndex ?? 1, {
    puzzle: sv.givens.slice(),
    solution: sv.solution.slice(),
    isCustomGame: true,
    libraryId: sv.activeLibraryId,
    libraryComment: sv.activeLibraryComment || "Eigenes Sudoku",
  });
}

function loadPuzzleIntoSolver(puzzle, opts = {}) {
  if (state.mode === "game") stashCurrentGameIfNeeded();
  const sv = state.solver;
  sv.givens = puzzle.slice();
  sv.grid = opts.progress ? opts.progress.slice() : puzzle.slice();
  sv.autoExcluded = opts.autoExcluded ? deserializeNoteSets(opts.autoExcluded) : emptyNoteSets();
  sv.undoStack = [];
  sv.stepIndex = -1;
  sv.focusCells = [];
  sv.elimDigits = new Map();
  sv.activeLibraryId = opts.libraryId || null;
  sv.activeLibraryComment = opts.libraryComment || "";
  state.mode = "solver";
  state.selectedIndex = -1;
  state.pencilMode = false;
  reanalyzeSolver();
  sv.lastExplanation = opts.libraryComment ? `Geladen: ${opts.libraryComment}` : defaultHintForMode();
  setHint(sv.lastExplanation);
  renderAll();
}

// ======================================================================
// SUDOKU-SCHULE
// ======================================================================
function updateSchoolDifficulty() {
  const sc = state.school;
  const a = analyzePuzzle(sc.givens);
  if (a.difficultyLabel) {
    sc.difficultyLabel = a.difficultyLabel;
    sc.seLabel = a.seLabel || "";
  } else {
    const a2 = analyzePuzzle(sc.grid);
    sc.difficultyLabel = a2.difficultyLabel || "";
    sc.seLabel = a2.seLabel || "";
  }
}

function generateNewSchoolExercise(lessonId) {
  const lesson = SCHOOL_LESSONS.find((l) => l.id === lessonId) || SCHOOL_LESSONS[0];
  const diffPref = state.school.difficultyPref;
  const diffTxt = diffPref >= 0 ? ` (${DIFFICULTY_NAMES[diffPref]})` : "";
  showBusy(`Erstelle Übung: ${lesson.shortName}${diffTxt}…`, () => {
    const ex = generateSchoolExercise(lesson.id, diffPref);
    const sc = state.school;
    sc.lessonId = lesson.id;
    sc.givens = ex.puzzle.slice();
    sc.grid = ex.puzzle.slice();
    sc.solution = ex.solution.slice();
    sc.autoExcluded = emptyNoteSets();
    sc.undoStack = [];
    sc.notesOn = true;
    sc.targetStep = ex.targetStep;
    sc.hintStage = 0;
    sc.stepIndex = -1;
    sc.focusCells = [];
    sc.elimDigits = new Map();
    sc.activeLibraryId = null;
    sc.activeLibraryComment = "";
    updateSchoolDifficulty();

    sc.statusText = lesson.taskPrompt;
    sc.statusClass = "";
    state.selectedIndex = -1;
    state.pencilMode = lesson.isElimination;
    setHint(`${lesson.title}: ${lesson.taskPrompt}`);
    renderAll();
  });
}

function refreshSchoolTargetStep(announceMissing = true) {
  const sc = state.school;
  const lesson = SCHOOL_LESSONS.find((l) => l.id === sc.lessonId) || SCHOOL_LESSONS[0];
  const exclMasks = excludedSetsToMasks(sc.autoExcluded);

  if (!sc.grid.includes(0)) {
    sc.targetStep = null;
    sc.statusText = "Sudoku komplett gelöst! 🎉";
    sc.statusClass = "ok";
    return;
  }

  let st =
    lesson.id === "mixed"
      ? findNextStep(sc.grid, sc.solution, exclMasks)
      : findStepOfKind(sc.grid, lesson.id, sc.solution, exclMasks);

  sc.targetStep = st;
  sc.hintStage = 0;
  if (st) {
    sc.statusText = lesson.taskPrompt;
    sc.statusClass = "";
  } else if (announceMissing) {
    sc.statusText = `Aktuell kein „${lesson.shortName}“ offen – weiterlösen oder „Neue Übung“.`;
    sc.statusClass = "";
  }
}

function onSchoolLessonChanged(newLessonId) {
  // WICHTIG: Bestehendes Brett behalten! Nur bei „Neue Übung“ neu generieren.
  const sc = state.school;
  sc.lessonId = newLessonId;
  sc.hintStage = 0;
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();
  const lesson = SCHOOL_LESSONS.find((l) => l.id === newLessonId) || SCHOOL_LESSONS[0];
  state.pencilMode = lesson.isElimination;

  if (!sc.grid.some((v) => v > 0)) {
    generateNewSchoolExercise(newLessonId);
    return;
  }

  refreshSchoolTargetStep(true);
  if (sc.targetStep) {
    setHint(`${lesson.title}: ${lesson.taskPrompt}`);
  } else {
    setHint(
      `Auf dem aktuellen Brett ist gerade kein „${lesson.shortName}“ direkt sichtbar – löse weiter oder klicke auf „Neue Übung“.`
    );
  }
  renderAll();
}

function pushSchoolUndo() {
  const sc = state.school;
  sc.undoStack.push({
    grid: sc.grid.slice(),
    autoExcluded: cloneNoteSets(sc.autoExcluded),
  });
  if (sc.undoStack.length > 150) sc.undoStack.shift();
}

function schoolUndo() {
  const sc = state.school;
  if (sc.undoStack.length === 0) return;
  const snap = sc.undoStack.pop();
  sc.grid = snap.grid;
  sc.autoExcluded = snap.autoExcluded;
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();
  refreshSchoolTargetStep(false);
  renderAll();
}

function schoolEnterDigit(digit, asNote) {
  const sc = state.school;
  const idx = state.selectedIndex;
  if (idx < 0) {
    setHint("Bitte zuerst ein Feld auswählen.");
    return;
  }
  if (sc.givens[idx] !== 0) return;

  // Grüne Schritt-Markierung bei eigener Eingabe immer sofort aufräumen
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();

  if (asNote) {
    if (sc.grid[idx] !== 0) return;
    if (!sc.notesOn) sc.notesOn = true;

    const alreadyStruck = sc.autoExcluded[idx].has(digit);
    if (!alreadyStruck && sc.solution[idx] === digit) {
      sc.statusText = `Achtung: ${digit} ist die richtige Lösung für dieses Feld!`;
      sc.statusClass = "err";
      setHint(sc.statusText, "hint-warn");
      renderAll();
      return;
    }

    pushSchoolUndo();
    if (alreadyStruck) sc.autoExcluded[idx].delete(digit);
    else sc.autoExcluded[idx].add(digit);

    // Prüfen, ob eine Ziel-Elimination getroffen wurde
    if (!alreadyStruck && sc.targetStep && sc.targetStep.eliminations?.length) {
      const hit = sc.targetStep.eliminations.some(([ci, d]) => ci === idx && d === digit);
      if (hit) {
        const remaining = sc.targetStep.eliminations.filter(
          ([ci, d]) => !sc.autoExcluded[ci].has(d)
        );
        if (remaining.length === 0) {
          const doneMsg = `✓ ${sc.targetStep.technique} geschafft! Weiterlösen oder „Neue Übung“.`;
          sc.solvedCount++;
          refreshSchoolTargetStep(false);
          sc.statusText = doneMsg;
          sc.statusClass = "ok";
          setHint(doneMsg, "hint-ok");
          renderAll();
          return;
        } else {
          sc.statusText = `Richtig gestrichen! Noch ${remaining.length} Kandidat(en) für diesen Schritt.`;
          sc.statusClass = "ok";
          setHint(sc.statusText, "hint-ok");
          renderAll();
          return;
        }
      }
    }
    renderAll();
    return;
  }

  // Zahl eintragen
  if (sc.solution[idx] !== digit) {
    sc.statusText = `${digit} passt hier nicht – prüfe die Kandidaten oder nutze „Tipp“.`;
    sc.statusClass = "err";
    setHint(sc.statusText, "hint-warn");
    renderAll();
    return;
  }

  pushSchoolUndo();
  sc.grid[idx] = digit;
  sc.autoExcluded[idx].clear();

  const lesson = SCHOOL_LESSONS.find((l) => l.id === sc.lessonId) || SCHOOL_LESSONS[0];
  const wasTarget = sc.targetStep && sc.targetStep.index === idx && sc.targetStep.digit === digit;

  if (!sc.grid.includes(0)) {
    sc.solvedCount++;
    sc.targetStep = null;
    sc.statusText = "✓ Übungs-Sudoku komplett gelöst! Klicke auf „Neue Übung“.";
    sc.statusClass = "ok";
    setHint(sc.statusText, "hint-ok");
  } else if (wasTarget || (!lesson.isElimination && lesson.id !== "mixed")) {
    sc.solvedCount++;
    refreshSchoolTargetStep(false);
    sc.statusText = `✓ ${lesson.shortName} geschafft! Weiterlösen oder „Neue Übung“.`;
    sc.statusClass = "ok";
    setHint(sc.statusText, "hint-ok");
  } else {
    refreshSchoolTargetStep(false);
    sc.statusText = `Richtig (${digit})!`;
    sc.statusClass = "ok";
    setHint(sc.statusText, "hint-ok");
  }
  renderAll();
}

function schoolEraseCell() {
  const sc = state.school;
  const idx = state.selectedIndex;
  if (idx < 0 || sc.givens[idx] !== 0) return;
  if (sc.grid[idx] === 0 && sc.autoExcluded[idx].size === 0) return;
  pushSchoolUndo();
  sc.grid[idx] = 0;
  sc.autoExcluded[idx].clear();
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();
  refreshSchoolTargetStep(false);
  renderAll();
}

function schoolNextStep() {
  const sc = state.school;
  if (!sc.grid.includes(0)) return;
  const lesson = SCHOOL_LESSONS.find((l) => l.id === sc.lessonId) || SCHOOL_LESSONS[0];
  const exclMasks = excludedSetsToMasks(sc.autoExcluded);

  let st = null;
  if (lesson.id === "mixed") {
    st =
      findNextStep(sc.grid, sc.solution, exclMasks) ||
      findNextStep(sc.grid, sc.solution, null);
  } else {
    st = findStepOfKind(sc.grid, lesson.id, sc.solution, exclMasks);
  }

  if (!st) {
    sc.stepIndex = -1;
    sc.focusCells = [];
    sc.elimDigits = new Map();
    sc.statusText = `Kein „${lesson.shortName}“ auf dem aktuellen Brett – „Gemischt“ wählen oder „Neue Übung“.`;
    sc.statusClass = "";
    setHint(
      `Kein „${lesson.shortName}“ auf dem aktuellen Brett gefunden – wähle „Gemischt“ für den nächsten allgemeinen Schritt oder „Neue Übung“.`
    );
    renderAll();
    return;
  }

  pushSchoolUndo();
  sc.focusCells = st.focusCells || [];
  sc.elimDigits = new Map();
  if (st.eliminations && st.eliminations.length > 0) {
    sc.notesOn = true;
    sc.stepIndex = -1;
    for (const [ci, d] of st.eliminations) {
      sc.autoExcluded[ci].add(d);
      if (!sc.elimDigits.has(ci)) sc.elimDigits.set(ci, new Set());
      sc.elimDigits.get(ci).add(d);
    }
    if (sc.focusCells.length) state.selectedIndex = sc.focusCells[0];
    sc.statusText = `${st.technique}: ${st.explanation}`;
    sc.statusClass = "pair";
    setHint(sc.statusText, "hint-pair");
  } else if (st.index >= 0 && st.digit > 0) {
    sc.grid[st.index] = st.digit;
    sc.autoExcluded[st.index].clear();
    sc.stepIndex = st.index;
    state.selectedIndex = st.index;
    sc.statusText = `${st.technique}: ${st.explanation}`;
    sc.statusClass = "ok";
    setHint(sc.statusText, "hint-ok");
  }
  sc.hintStage = 0;
  const nextMasks = excludedSetsToMasks(sc.autoExcluded);
  sc.targetStep =
    sc.lessonId === "mixed"
      ? findNextStep(sc.grid, sc.solution, nextMasks)
      : findStepOfKind(sc.grid, sc.lessonId, sc.solution, nextMasks);
  renderAll();
}

function schoolSolveAll() {
  const sc = state.school;
  if (!sc.grid.includes(0)) return;
  pushSchoolUndo();
  sc.grid = sc.solution.slice();
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();
  sc.targetStep = null;
  sc.statusText = "Komplett gelöst – klicke auf „Neue Übung“ für die nächste Aufgabe.";
  sc.statusClass = "ok";
  setHint(sc.statusText, "hint-ok");
  renderAll();
}

function loadPuzzleIntoSchool(puzzle, solution, opts = {}) {
  if (state.mode === "game") stashCurrentGameIfNeeded();
  const sc = state.school;
  sc.lessonId = "mixed";
  sc.givens = puzzle.slice();
  sc.grid = opts.progress ? opts.progress.slice() : puzzle.slice();
  sc.solution = solution.slice();
  sc.autoExcluded = opts.autoExcluded ? deserializeNoteSets(opts.autoExcluded) : emptyNoteSets();
  sc.undoStack = [];
  sc.notesOn = true;
  sc.hintStage = 0;
  sc.stepIndex = -1;
  sc.focusCells = [];
  sc.elimDigits = new Map();
  sc.activeLibraryId = opts.libraryId || null;
  sc.activeLibraryComment = opts.libraryComment || "";
  updateSchoolDifficulty();

  state.mode = "school";
  state.selectedIndex = -1;
  state.pencilMode = false;
  refreshSchoolTargetStep(false);
  setHint(opts.libraryComment ? `Schule: ${opts.libraryComment}` : defaultHintForMode());
  renderAll();
}

// ======================================================================
// Gemeinsame Eingabe-Handler (Zellklick, Ziffer, Löschen, Tastatur)
// ======================================================================
function onCellClicked(idx) {
  if (state.mode === "game" && state.isPaused) return;
  state.selectedIndex = idx;

  // Bei Klick auf eine andere Zelle ggf. alte grüne Schritt-Markierung aufräumen
  if (state.mode === "school" && state.school.stepIndex >= 0 && state.school.stepIndex !== idx) {
    state.school.stepIndex = -1;
  }
  if (state.mode === "solver" && state.solver.stepIndex >= 0 && state.solver.stepIndex !== idx) {
    state.solver.stepIndex = -1;
  }
  renderBoard();
}

function onDigitButton(digit, asNote) {
  if (state.mode === "game") gameEnterDigit(digit, asNote);
  else if (state.mode === "solver") solverEnterDigit(digit, asNote);
  else schoolEnterDigit(digit, asNote);
}

function onEraseAction() {
  if (state.mode === "game") gameEraseCell();
  else if (state.mode === "solver") solverEraseCell();
  else schoolEraseCell();
}

function togglePencilMode() {
  state.pencilMode = !state.pencilMode;
  renderNumRow();
  renderStatusAndControls();
}

function handleKeyDown(e) {
  if (!dom.modalBackdrop.classList.contains("hidden")) {
    if (e.key === "Escape") closeModal();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) {
      if (state.mode === "game") gameRedo();
    } else if (state.mode === "game") gameUndo();
    else if (state.mode === "solver") solverUndo();
    else schoolUndo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    e.preventDefault();
    if (state.mode === "game") gameRedo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    openSaveToLibraryModal();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
    e.preventDefault();
    openLibraryModal();
    return;
  }

  // Ziffern 1..9 (auch mit Shift für Notizen)
  if (/^[1-9]$/.test(e.key) || (e.code?.startsWith("Digit") && e.code !== "Digit0")) {
    const d = /^[1-9]$/.test(e.key) ? Number(e.key) : Number(e.code.replace("Digit", ""));
    if (d >= 1 && d <= 9) {
      e.preventDefault();
      onDigitButton(d, e.shiftKey || state.pencilMode);
      return;
    }
  }

  if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
    e.preventDefault();
    onEraseAction();
    return;
  }

  if (e.key.toLowerCase() === "n") {
    e.preventDefault();
    togglePencilMode();
    return;
  }
  if (e.key.toLowerCase() === "p" && state.mode === "game") {
    e.preventDefault();
    togglePause();
    return;
  }
  if (e.key.toLowerCase() === "h" && state.mode === "game") {
    e.preventDefault();
    gameUseHelp();
    return;
  }
  if (e.key === " " || e.key === "Enter") {
    if (state.mode === "solver") {
      e.preventDefault();
      solverNextStep();
      return;
    }
    if (state.mode === "school") {
      e.preventDefault();
      schoolNextStep();
      return;
    }
  }

  // Pfeiltasten
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    let idx = state.selectedIndex;
    if (idx < 0) idx = 0;
    else {
      let r = Math.floor(idx / 9);
      let c = idx % 9;
      if (e.key === "ArrowUp") r = (r + 8) % 9;
      else if (e.key === "ArrowDown") r = (r + 1) % 9;
      else if (e.key === "ArrowLeft") c = (c + 8) % 9;
      else if (e.key === "ArrowRight") c = (c + 1) % 9;
      idx = r * 9 + c;
    }
    onCellClicked(idx);
  }
}

function togglePause() {
  if (state.mode !== "game" || !state.gameActive || state.gameWon || state.gameLost) return;
  state.isPaused = !state.isPaused;
  renderAll();
}

// ======================================================================
// MODAL-SYSTEM
// ======================================================================
function openModal(title, bodyBuilder, footerBuilder, onClose = null) {
  dom.modalTitle.textContent = title;
  dom.modalBody.innerHTML = "";
  dom.modalFooter.innerHTML = "";
  currentModalCloseCb = onClose;
  bodyBuilder(dom.modalBody);
  if (footerBuilder) footerBuilder(dom.modalFooter);
  dom.modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  dom.modalBackdrop.classList.add("hidden");
  if (currentModalCloseCb) {
    const cb = currentModalCloseCb;
    currentModalCloseCb = null;
    cb();
  }
}

function makeButton(text, cls, onClick) {
  const b = document.createElement("button");
  b.className = cls;
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

// ======================================================================
// MODAL 1: TAGES-SUDOKU
// ======================================================================
function openDailyModal() {
  let dateInput;
  let diffSelect;

  openModal(
    "📅 Tages-Sudoku",
    (body) => {
      const p = document.createElement("p");
      p.style.margin = "0";
      p.style.fontSize = "0.88rem";
      p.style.color = "var(--muted-fg)";
      p.textContent =
        "Jeder Tag und jede Schwierigkeitsstufe erzeugt weltweit dasselbe deterministische Sudoku.";
      body.appendChild(p);

      const r1 = document.createElement("div");
      r1.className = "form-row";
      r1.innerHTML = `<label for="daily-date">Datum:</label>`;
      dateInput = document.createElement("input");
      dateInput.type = "date";
      dateInput.id = "daily-date";
      dateInput.value = todayIsoDate();
      r1.appendChild(dateInput);
      body.appendChild(r1);

      const r2 = document.createElement("div");
      r2.className = "form-row";
      r2.innerHTML = `<label for="daily-diff">Schwierigkeit:</label>`;
      diffSelect = document.createElement("select");
      diffSelect.id = "daily-diff";
      DIFFICULTY_NAMES.forEach((n, i) => {
        const o = document.createElement("option");
        o.value = String(i);
        o.textContent = n;
        if (i === state.difficulty) o.selected = true;
        diffSelect.appendChild(o);
      });
      r2.appendChild(diffSelect);
      body.appendChild(r2);
    },
    (footer) => {
      footer.appendChild(makeButton("Abbrechen", "btn-secondary", closeModal));
      footer.appendChild(
        makeButton("Tages-Sudoku starten", "btn-primary", () => {
          const iso = dateInput.value || todayIsoDate();
          const diff = Number(diffSelect.value);
          closeModal();
          startNewGame(diff, {
            seed: dailySeedForDate(iso, diff),
            isDaily: true,
            dailyDate: iso,
          });
        })
      );
    }
  );
}

// ======================================================================
// MODAL 2: SPEICHERN & SAMMLUNG (mit Mini-Vorschau & JSON Export/Import)
// ======================================================================
function openSaveToLibraryModal() {
  const givens = getCurrentGivens();
  const grid = getCurrentGrid();
  if (!givens.some((v) => v > 0) && !grid.some((v) => v > 0)) {
    setHint("Das Brett ist noch leer – nichts zum Speichern.", "hint-warn");
    return;
  }

  let existingId = null;
  let defaultComment = "";
  let diffLabel = "";
  let diffIdx = 1;
  let sol = empty81();
  let status = "In Arbeit";
  let elapsed = 0;

  if (state.mode === "game") {
    existingId = state.activeLibraryId;
    defaultComment =
      state.activeLibraryComment ||
      (state.isDaily ? `Tages-Sudoku ${isoToGermanDate(state.dailyDate)}` : `${DIFFICULTY_NAMES[state.difficulty]} Sudoku`);
    diffLabel = fmtDiffSE(DIFFICULTY_NAMES[state.difficulty], state.seLabel);
    diffIdx = state.difficulty;
    sol = state.solution.slice();
    status = state.gameWon ? "Gelöst" : "In Arbeit";
    elapsed = state.elapsedSeconds;
  } else if (state.mode === "solver") {
    existingId = state.solver.activeLibraryId;
    defaultComment = state.solver.activeLibraryComment || "Löser-Sudoku";
    diffLabel = fmtDiffSE(state.solver.analysis?.difficultyLabel, state.solver.analysis?.seLabel);
    diffIdx = state.solver.analysis?.difficultyIndex ?? 1;
    sol = state.solver.solution ? state.solver.solution.slice() : empty81();
    status = !grid.includes(0) ? "Gelöst" : "Neu";
  } else {
    existingId = state.school.activeLibraryId;
    defaultComment = state.school.activeLibraryComment || `Schule (${state.school.difficultyLabel || "Übung"})`;
    diffLabel = fmtDiffSE(state.school.difficultyLabel, state.school.seLabel);
    diffIdx = Math.max(0, DIFFICULTY_NAMES.indexOf(diffLabel));
    sol = state.school.solution.slice();
    status = !grid.includes(0) ? "Gelöst" : "In Arbeit";
  }

  let inputComment;
  let chkUpdateExisting;

  openModal(
    "💾 Sudoku speichern",
    (body) => {
      const r1 = document.createElement("div");
      r1.className = "form-row";
      r1.innerHTML = `<label for="save-comment">Kommentar / Titel:</label>`;
      inputComment = document.createElement("input");
      inputComment.type = "text";
      inputComment.id = "save-comment";
      inputComment.value = defaultComment;
      inputComment.placeholder = "z. B. Heft Seite 125 oder Schweres Rätsel";
      r1.appendChild(inputComment);
      body.appendChild(r1);

      if (existingId) {
        const lbl = document.createElement("label");
        lbl.className = "check-row";
        chkUpdateExisting = document.createElement("input");
        chkUpdateExisting.type = "checkbox";
        chkUpdateExisting.checked = true;
        lbl.appendChild(chkUpdateExisting);
        lbl.appendChild(document.createTextNode("Bestehenden Sammlungseintrag aktualisieren"));
        body.appendChild(lbl);
      }

      setTimeout(() => {
        inputComment.focus();
        inputComment.select();
      }, 30);
    },
    (footer) => {
      footer.appendChild(makeButton("Abbrechen", "btn-secondary", closeModal));
      footer.appendChild(
        makeButton("Speichern", "btn-primary", () => {
          const comment = inputComment.value.trim() || defaultComment;
          const updateId = chkUpdateExisting && chkUpdateExisting.checked ? existingId : null;
          const entry = upsertLibraryEntry(state.library, {
            id: updateId,
            comment,
            puzzle: givens.slice(),
            solution: sol,
            difficulty: diffLabel,
            difficultyIndex: diffIdx,
            progress: grid.slice(),
            manualNotes: state.mode === "game" ? serializeNoteSets(state.manualNotes) : null,
            autoExcluded: serializeNoteSets(getCurrentAutoExcluded()),
            elapsedSeconds: elapsed,
            status,
          });
          if (state.mode === "game") {
            state.activeLibraryId = entry.id;
            state.activeLibraryComment = entry.comment;
          } else if (state.mode === "solver") {
            state.solver.activeLibraryId = entry.id;
            state.solver.activeLibraryComment = entry.comment;
          } else {
            state.school.activeLibraryId = entry.id;
            state.school.activeLibraryComment = entry.comment;
          }
          closeModal();
          setHint(`Gespeichert in Sammlung: „${entry.comment}“ ✓`, "hint-ok");
          renderTopbarAndMode();
        })
      );
    }
  );
}

function renderMiniBoard(container, puzzle, progress) {
  container.innerHTML = "";
  const board = document.createElement("div");
  board.className = "mini-board";
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const cell = document.createElement("div");
    cell.className = "mini-cell";
    if (c === 2 || c === 5) cell.classList.add("br");
    if (r === 2 || r === 5) cell.classList.add("bb");
    const g = puzzle[i] || 0;
    const p = progress ? progress[i] || 0 : 0;
    if (g > 0) {
      cell.classList.add("g");
      cell.textContent = String(g);
    } else if (p > 0) {
      cell.classList.add("p");
      cell.textContent = String(p);
    }
    board.appendChild(cell);
  }
  container.appendChild(board);
}

function openLibraryModal() {
  state.library = loadLibrary();
  let selectedId = state.library[0]?.id || null;
  let searchTerm = "";

  openModal(
    `📂 Gespeicherte Sudokus (${state.library.length})`,
    (body) => {
      // Suchzeile + Export/Import
      const topRow = document.createElement("div");
      topRow.className = "form-row";
      const searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.placeholder = "Suchen nach Kommentar, Stufe oder Status…";
      topRow.appendChild(searchInput);

      const btnExport = makeButton("⬇ JSON", "btn-secondary", () => {
        const blob = new Blob([JSON.stringify({ entries: state.library }, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `sudoku3-sammlung-${todayIsoDate()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      });
      btnExport.title = "Sammlung als JSON-Datei exportieren";

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "application/json,.json";
      fileInput.className = "hidden";
      fileInput.addEventListener("change", () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || ""));
            const incoming = Array.isArray(parsed.entries) ? parsed.entries : Array.isArray(parsed) ? parsed : [];
            let added = 0;
            for (const item of incoming) {
              if (Array.isArray(item.puzzle) && item.puzzle.length === 81) {
                upsertLibraryEntry(state.library, { ...item, id: null });
                added++;
              }
            }
            setHint(`${added} Sudoku(s) aus JSON importiert ✓`, "hint-ok");
            refreshList();
          } catch {
            setHint("JSON-Datei konnte nicht gelesen werden.", "hint-warn");
          }
        };
        reader.readAsText(f);
      });
      const btnImport = makeButton("⬆ Import", "btn-secondary", () => fileInput.click());
      btnImport.title = "Gespeicherte Sudokus (auch von Desktop-App library.json) importieren";

      topRow.appendChild(btnExport);
      topRow.appendChild(btnImport);
      topRow.appendChild(fileInput);
      body.appendChild(topRow);

      const layout = document.createElement("div");
      layout.className = "lib-layout";

      const tableWrap = document.createElement("div");
      tableWrap.style.maxHeight = "300px";
      tableWrap.style.overflowY = "auto";
      const table = document.createElement("table");
      table.className = "data-table";
      table.innerHTML = `<thead><tr><th>Kommentar</th><th>Stufe</th><th>Status</th><th>Datum</th></tr></thead><tbody></tbody>`;
      tableWrap.appendChild(table);

      const side = document.createElement("div");
      side.style.display = "flex";
      side.style.flexDirection = "column";
      side.style.gap = "8px";
      const previewWrap = document.createElement("div");
      const metaLbl = document.createElement("div");
      metaLbl.style.fontSize = "0.78rem";
      metaLbl.style.color = "var(--muted-fg)";
      metaLbl.style.textAlign = "center";

      const renameRow = document.createElement("div");
      renameRow.className = "form-row";
      const renameInput = document.createElement("input");
      renameInput.type = "text";
      renameInput.placeholder = "Kommentar bearbeiten…";
      const btnRename = makeButton("✓", "btn-secondary", () => {
        const entry = state.library.find((e) => e.id === selectedId);
        if (!entry) return;
        const txt = renameInput.value.trim();
        if (!txt) return;
        entry.comment = txt;
        saveLibrary(state.library);
        refreshList();
      });
      btnRename.title = "Kommentar übernehmen";
      renameRow.appendChild(renameInput);
      renameRow.appendChild(btnRename);

      side.appendChild(previewWrap);
      side.appendChild(metaLbl);
      side.appendChild(renameRow);

      layout.appendChild(tableWrap);
      layout.appendChild(side);
      body.appendChild(layout);

      const tbody = table.querySelector("tbody");

      function updateSelectionUI() {
        const entry = state.library.find((e) => e.id === selectedId);
        if (!entry) {
          previewWrap.innerHTML = `<div style="text-align:center;color:var(--muted-fg);padding:24px 0;">Keine Einträge</div>`;
          metaLbl.textContent = "";
          renameInput.value = "";
          renameInput.disabled = true;
        } else {
          renderMiniBoard(previewWrap, entry.puzzle, entry.progress);
          const givens = entry.puzzle.filter((v) => v > 0).length;
          metaLbl.textContent = `${givens} Vorgaben · Zeit: ${formatDuration(entry.elapsedSeconds || 0)}`;
          renameInput.disabled = false;
          renameInput.value = entry.comment;
        }
        dom.modalFooter.querySelectorAll("[data-needs-entry]").forEach((btn) => {
          btn.disabled = !entry;
        });
      }

      function refreshList() {
        const q = searchTerm.toLowerCase();
        const filtered = state.library.filter((e) => {
          if (!q) return true;
          return (
            (e.comment || "").toLowerCase().includes(q) ||
            (e.difficulty || "").toLowerCase().includes(q) ||
            (e.status || "").toLowerCase().includes(q)
          );
        });
        if (!filtered.some((e) => e.id === selectedId)) {
          selectedId = filtered[0]?.id || null;
        }
        tbody.innerHTML = "";
        for (const entry of filtered) {
          const tr = document.createElement("tr");
          if (entry.id === selectedId) tr.classList.add("selected-row");
          tr.innerHTML = `<td>${escapeHtml(entry.comment)}</td><td>${escapeHtml(entry.difficulty || "–")}</td><td>${escapeHtml(entry.status || "Neu")}</td><td>${escapeHtml((entry.createdAt || "").slice(0, 10))}</td>`;
          tr.addEventListener("click", () => {
            selectedId = entry.id;
            refreshList();
          });
          tbody.appendChild(tr);
        }
        dom.modalTitle.textContent = `📂 Gespeicherte Sudokus (${state.library.length})`;
        updateSelectionUI();
      }

      searchInput.addEventListener("input", () => {
        searchTerm = searchInput.value;
        refreshList();
      });

      setTimeout(refreshList, 0);
    },
    (footer) => {
      const btnDel = makeButton("🗑 Löschen", "btn-danger", () => {
        if (!selectedId) return;
        state.library = state.library.filter((e) => e.id !== selectedId);
        saveLibrary(state.library);
        closeModal();
        openLibraryModal();
      });
      btnDel.dataset.needsEntry = "1";

      const btnSchool = makeButton("In Schule üben", "btn-secondary", () => {
        const entry = state.library.find((e) => e.id === selectedId);
        if (!entry) return;
        let sol = entry.solution;
        if (!sol || !sol.some((v) => v > 0)) {
          const res = solveGrid(entry.puzzle, 1);
          if (!res.solution) {
            setHint("Dieses Sudoku hat keine gültige Lösung für die Schule.", "hint-warn");
            return;
          }
          sol = res.solution;
        }
        closeModal();
        loadPuzzleIntoSchool(entry.puzzle, sol, {
          progress: entry.progress,
          autoExcluded: entry.autoExcluded,
          libraryId: entry.id,
          libraryComment: entry.comment,
        });
      });
      btnSchool.dataset.needsEntry = "1";

      const btnSolver = makeButton("Im Löser öffnen", "btn-secondary", () => {
        const entry = state.library.find((e) => e.id === selectedId);
        if (!entry) return;
        closeModal();
        loadPuzzleIntoSolver(entry.puzzle, {
          progress: entry.progress,
          autoExcluded: entry.autoExcluded,
          libraryId: entry.id,
          libraryComment: entry.comment,
        });
      });
      btnSolver.dataset.needsEntry = "1";

      const btnPlay = makeButton("▶ Spielen / Fortsetzen", "btn-primary", () => {
        const entry = state.library.find((e) => e.id === selectedId);
        if (!entry) return;
        let sol = entry.solution;
        if (!sol || !sol.some((v) => v > 0)) {
          const res = solveGrid(entry.puzzle, 1);
          if (!res.solution) {
            setHint("Sudoku hat keine Lösung – öffne es im Löser zur Korrektur.", "hint-warn");
            return;
          }
          sol = res.solution;
        }
        closeModal();
        startNewGame(entry.difficultyIndex ?? 1, {
          puzzle: entry.puzzle,
          solution: sol,
          progress: entry.progress,
          manualNotes: entry.manualNotes,
          autoExcluded: entry.autoExcluded,
          elapsedSeconds: entry.elapsedSeconds || 0,
          isCustomGame: true,
          libraryId: entry.id,
          libraryComment: entry.comment,
        });
      });
      btnPlay.dataset.needsEntry = "1";

      footer.appendChild(btnDel);
      footer.appendChild(btnSchool);
      footer.appendChild(btnSolver);
      footer.appendChild(btnPlay);
      footer.appendChild(makeButton("Schließen", "btn-secondary", closeModal));
    }
  );
}

// ======================================================================
// MODAL 3: HIGHSCORES & EINTRAGS-DIALOGE
// ======================================================================
function promptSingleHighscore(diffName) {
  let nameInput;
  openModal(
    `🏆 Gewonnen (${diffName})!`,
    (body) => {
      const p = document.createElement("p");
      p.style.margin = "0";
      p.innerHTML = `Zeit: <strong>${formatDuration(state.elapsedSeconds)}</strong> · Fehler: <strong>${state.errorsCount}</strong> · Hilfen: <strong>${state.helpsUsed}</strong>`;
      body.appendChild(p);

      const r = document.createElement("div");
      r.className = "form-row";
      r.innerHTML = `<label for="hs-name">Name für Highscore:</label>`;
      nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.id = "hs-name";
      nameInput.value = state.highscores.lastPlayerName || "Spieler";
      r.appendChild(nameInput);
      body.appendChild(r);
      setTimeout(() => {
        nameInput.focus();
        nameInput.select();
      }, 30);
    },
    (footer) => {
      footer.appendChild(makeButton("Ohne Eintrag", "btn-secondary", closeModal));
      footer.appendChild(
        makeButton("In Highscore eintragen", "btn-primary", () => {
          addSingleScore(state.highscores, {
            name: nameInput.value,
            difficulty: diffName,
            seconds: state.elapsedSeconds,
            helpsUsed: state.helpsUsed,
            errors: state.errorsCount,
          });
          closeModal();
          openHighscoresModal(diffName);
        })
      );
    }
  );
}

function promptStreakHighscore() {
  let nameInput;
  const total = streakTotal();
  const c = state.streakCounts;
  openModal(
    `🏆 5-Leben-Serie beendet (${total} gelöst)`,
    (body) => {
      const p = document.createElement("p");
      p.style.margin = "0";
      p.innerHTML = `Gelöst: <strong>${total}</strong> (Easy ${c.Easy}, Med ${c.Medium}, Hard ${c.Hard}, V.Hard ${c["Very Hard"]}) · Gesamtzeit: <strong>${formatDuration(state.streakSeconds)}</strong>`;
      body.appendChild(p);

      const r = document.createElement("div");
      r.className = "form-row";
      r.innerHTML = `<label for="hs-streak-name">Name für Gesamt-Highscore:</label>`;
      nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.id = "hs-streak-name";
      nameInput.value = state.highscores.lastPlayerName || "Spieler";
      r.appendChild(nameInput);
      body.appendChild(r);
    },
    (footer) => {
      footer.appendChild(
        makeButton("Überspringen", "btn-secondary", () => {
          resetStreak();
          renderStatusAndControls();
          closeModal();
        })
      );
      footer.appendChild(
        makeButton("Serie eintragen", "btn-primary", () => {
          addStreakScore(state.highscores, {
            name: nameInput.value,
            counts: { ...state.streakCounts },
            totalSeconds: state.streakSeconds,
            helpsUsed: state.streakHelps,
          });
          resetStreak();
          renderStatusAndControls();
          closeModal();
          openHighscoresModal("streak");
        })
      );
    }
  );
}

function openHighscoresModal(initialTab = null) {
  let activeTab = initialTab || DIFFICULTY_NAMES[state.difficulty] || "Medium";
  const tabs = [
    ...DIFFICULTY_NAMES.map((d) => ({ id: d, label: d })),
    { id: "streak", label: "Gesamt (5 Leben)" },
  ];

  openModal(
    "🏆 Highscores",
    (body) => {
      const bar = document.createElement("div");
      bar.className = "tabs-bar";
      const content = document.createElement("div");

      function renderTab() {
        bar.innerHTML = "";
        for (const t of tabs) {
          const b = document.createElement("button");
          b.className = "tab-btn" + (t.id === activeTab ? " active" : "");
          b.textContent = t.label;
          b.addEventListener("click", () => {
            activeTab = t.id;
            renderTab();
          });
          bar.appendChild(b);
        }

        if (activeTab === "streak") {
          const rows = state.highscores.streaks || [];
          if (!rows.length) {
            content.innerHTML = `<p style="color:var(--muted-fg)">Noch keine 5-Leben-Serien eingetragen.</p>`;
            return;
          }
          content.innerHTML = `<table class="data-table">
            <thead><tr><th>#</th><th>Name</th><th>Gesamt</th><th>E/M/H/VH</th><th>Zeit</th><th>Datum</th></tr></thead>
            <tbody>${rows
              .map(
                (r, idx) =>
                  `<tr><td>${idx + 1}</td><td>${escapeHtml(r.name)}</td><td><strong>${r.totalSolved}</strong></td><td>${r.easy}/${r.medium}/${r.hard}/${r.veryHard || 0}</td><td>${formatDuration(r.totalSeconds)}</td><td>${escapeHtml((r.timestamp || "").slice(0, 10))}</td></tr>`
              )
              .join("")}</tbody></table>`;
        } else {
          const rows = state.highscores.single[activeTab] || [];
          if (!rows.length) {
            content.innerHTML = `<p style="color:var(--muted-fg)">Noch keine Einträge für ${activeTab}.</p>`;
            return;
          }
          content.innerHTML = `<table class="data-table">
            <thead><tr><th>#</th><th>Name</th><th>Zeit</th><th>Fehler</th><th>Hilfen</th><th>Datum</th></tr></thead>
            <tbody>${rows
              .map(
                (r, idx) =>
                  `<tr><td>${idx + 1}</td><td>${escapeHtml(r.name)}</td><td><strong>${formatDuration(r.seconds)}</strong></td><td>${r.errors}</td><td>${r.helpsUsed}</td><td>${escapeHtml((r.timestamp || "").slice(0, 10))}</td></tr>`
              )
              .join("")}</tbody></table>`;
        }
      }

      body.appendChild(bar);
      body.appendChild(content);
      renderTab();
    },
    (footer) => {
      footer.appendChild(makeButton("Schließen", "btn-primary", closeModal));
    }
  );
}

// ======================================================================
// MODAL 4: OPTIONEN
// ======================================================================
function openOptionsModal() {
  openModal(
    "⚙️ Optionen",
    (body) => {
      // Notizen-Modus
      const rNotes = document.createElement("div");
      rNotes.className = "form-row";
      rNotes.innerHTML = `<label for="opt-notes">Notizen (Spiel):</label>`;
      const selNotes = document.createElement("select");
      selNotes.id = "opt-notes";
      [
        ["auto", "Automatisch (mit rotem Streichen)"],
        ["manual", "Manuell"],
        ["off", "Aus"],
      ].forEach(([val, lbl]) => {
        const o = document.createElement("option");
        o.value = val;
        o.textContent = lbl;
        if (state.notesMode === val) o.selected = true;
        selNotes.appendChild(o);
      });
      selNotes.addEventListener("change", () => {
        state.notesMode = selNotes.value;
        renderAll();
      });
      rNotes.appendChild(selNotes);
      body.appendChild(rNotes);

      // Direkt-Fehlerprüfung (5 Leben)
      const lblDirect = document.createElement("label");
      lblDirect.className = "check-row";
      const chkDirect = document.createElement("input");
      chkDirect.type = "checkbox";
      chkDirect.checked = state.directErrorCheck;
      chkDirect.addEventListener("change", () => {
        state.directErrorCheck = chkDirect.checked;
        renderAll();
      });
      lblDirect.appendChild(chkDirect);
      lblDirect.appendChild(document.createTextNode("Direkt-Fehlerprüfung (5-Leben-Modus)"));
      body.appendChild(lblDirect);

      // Konflikte markieren
      const lblConf = document.createElement("label");
      lblConf.className = "check-row";
      const chkConf = document.createElement("input");
      chkConf.type = "checkbox";
      chkConf.checked = state.conflictHighlight;
      chkConf.addEventListener("change", () => {
        state.conflictHighlight = chkConf.checked;
        renderBoard();
      });
      lblConf.appendChild(chkConf);
      lblConf.appendChild(document.createTextNode("Konflikte in Zeile/Spalte/Block markieren"));
      body.appendChild(lblConf);

      // Dark Mode
      const lblDark = document.createElement("label");
      lblDark.className = "check-row";
      const chkDark = document.createElement("input");
      chkDark.type = "checkbox";
      chkDark.checked = state.theme === "dark";
      chkDark.addEventListener("change", () => {
        applyTheme(chkDark.checked ? "dark" : "light");
        persistSession();
      });
      lblDark.appendChild(chkDark);
      lblDark.appendChild(document.createTextNode("Dunkles Design (Dark Mode)"));
      body.appendChild(lblDark);

      // Soundeffekte
      const lblSound = document.createElement("label");
      lblSound.className = "check-row";
      const chkSound = document.createElement("input");
      chkSound.type = "checkbox";
      chkSound.checked = state.soundEnabled;
      chkSound.addEventListener("change", () => {
        state.soundEnabled = chkSound.checked;
        persistSession();
      });
      lblSound.appendChild(chkSound);
      lblSound.appendChild(document.createTextNode("Soundeffekte (z. B. bei YOU LOSE)"));
      body.appendChild(lblSound);

      // Aktionen: Lösung anzeigen & Serie zurücksetzen
      const sep = document.createElement("hr");
      sep.style.borderColor = "var(--btn-border)";
      sep.style.width = "100%";
      body.appendChild(sep);

      const actionRow = document.createElement("div");
      actionRow.style.display = "flex";
      actionRow.style.gap = "8px";
      actionRow.style.flexWrap = "wrap";

      const btnReveal = makeButton("Lösung anzeigen", "btn-danger", () => {
        if (state.mode !== "game" || !state.gameActive || state.gameWon || state.gameLost) return;
        const punish = state.difficulty >= 1 && !state.isCustomGame;
        const msg = punish
          ? "Lösung wirklich anzeigen? Bei Medium, Hard und Very Hard wird das laufende Spiel als verloren (YOU LOSE) gewertet."
          : "Möchtest du die komplette Lösung anzeigen?";
        closeModal();
        openConfirmModal("Lösung anzeigen", msg, "Lösung anzeigen", () => {
          state.grid = state.solution.slice();
          if (punish) {
            triggerGameLose("Lösung angezeigt – YOU LOSE.");
          } else {
            state.gameActive = false;
            setHint("Lösung angezeigt.");
            renderAll();
          }
        });
      });
      btnReveal.disabled = !(state.mode === "game" && state.gameActive && !state.gameWon && !state.gameLost);

      const btnResetStreak = makeButton("Neue 5-Leben-Serie", "btn-secondary", () => {
        resetStreak();
        renderStatusAndControls();
        setHint("5-Leben-Serie zurückgesetzt.");
      });

      actionRow.appendChild(btnReveal);
      actionRow.appendChild(btnResetStreak);
      body.appendChild(actionRow);
    },
    (footer) => {
      footer.appendChild(makeButton("Fertig", "btn-primary", closeModal));
    }
  );
}

function openConfirmModal(title, message, confirmLabel, onConfirm) {
  openModal(
    title,
    (body) => {
      const p = document.createElement("p");
      p.style.margin = "0";
      p.style.lineHeight = "1.45";
      p.textContent = message;
      body.appendChild(p);
    },
    (footer) => {
      const btnCancel = makeButton("Abbrechen", "btn-primary", closeModal);
      const btnOk = makeButton(confirmLabel, "btn-danger", () => {
        closeModal();
        onConfirm();
      });
      footer.appendChild(btnCancel);
      footer.appendChild(btnOk);
      setTimeout(() => btnCancel.focus(), 20);
    }
  );
}

// ======================================================================
// MODAL 5: DRUCKEN / PDF (A4 Vektor-SVG + Anti-Cheat-Regeln)
// ======================================================================
function buildSudokuSvg(grid, solution = null) {
  const size = 270;
  const cell = 30;
  let lines = "";
  let texts = "";
  for (let i = 0; i <= 9; i++) {
    const pos = i * cell;
    const w = i % 3 === 0 ? 2.4 : 0.7;
    const col = i % 3 === 0 ? "#0F172A" : "#64748B";
    lines += `<line x1="${pos}" y1="0" x2="${pos}" y2="${size}" stroke="${col}" stroke-width="${w}" />`;
    lines += `<line x1="0" y1="${pos}" x2="${size}" y2="${pos}" stroke="${col}" stroke-width="${w}" />`;
  }
  const source = solution || grid;
  for (let i = 0; i < 81; i++) {
    const v = source[i];
    if (!v) continue;
    const r = Math.floor(i / 9);
    const c = i % 9;
    const x = c * cell + cell / 2;
    const y = r * cell + cell / 2 + 6.5;
    const isGiven = !solution || grid[i] !== 0;
    const fill = isGiven ? "#0F172A" : "#1D4ED8";
    const weight = isGiven ? "700" : "600";
    texts += `<text x="${x}" y="${y}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="${weight}" fill="${fill}">${v}</text>`;
  }
  return `<svg class="print-svg" viewBox="-2 -2 274 274" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="270" height="270" fill="#FFFFFF" />${lines}${texts}</svg>`;
}

function renderPrintDocument(items, perPage, includeSolutions, headerTitle) {
  dom.printArea.innerHTML = "";
  const makePages = (list, countPerPage, isSolPage) => {
    for (let offset = 0; offset < list.length; offset += countPerPage) {
      const chunk = list.slice(offset, offset + countPerPage);
      const page = document.createElement("div");
      page.className = "print-page";

      const hdr = document.createElement("div");
      hdr.className = "print-page-header";
      hdr.textContent = isSolPage ? `${headerTitle} – Lösungen` : headerTitle;
      page.appendChild(hdr);

      const gridEl = document.createElement("div");
      gridEl.className = `print-grid per-${countPerPage}`;
      for (const item of chunk) {
        const box = document.createElement("div");
        box.className = "print-item";
        box.innerHTML = `<div class="print-item-title"><span>${escapeHtml(item.title)}</span><span>${escapeHtml(item.subtitle || "")}</span></div>${buildSudokuSvg(item.puzzle, isSolPage ? item.solution : null)}`;
        gridEl.appendChild(box);
      }
      page.appendChild(gridEl);
      dom.printArea.appendChild(page);
    }
  };

  makePages(items, perPage, false);
  if (includeSolutions) {
    const solPerPage = items.length >= 4 ? Math.min(12, Math.max(4, perPage * 2)) : perPage;
    makePages(items, solPerPage === 8 ? 12 : solPerPage, true);
  }
}

function openPrintModal() {
  const activePaused = state.mode === "game" && state.isPaused;
  const activeRunningGame = state.mode === "game" && state.gameActive && !state.gameWon && !state.gameLost;
  const hasCurrentBoard = getCurrentGivens().some((v) => v > 0);
  const canUseActive = hasCurrentBoard && !activePaused;

  let sourceMode = canUseActive ? "active" : "daily";
  let dailyDateVal = todayIsoDate();
  let dailyDiffVal = "all";
  let batchCount = 4;
  let batchDiff = "1";
  let perPage = 4;
  let includeSolutions = false;

  openModal(
    "🖨️ Drucken / als PDF speichern",
    (body) => {
      // Quelle wählen
      const srcWrap = document.createElement("div");
      srcWrap.style.display = "flex";
      srcWrap.style.flexDirection = "column";
      srcWrap.style.gap = "6px";

      const rActive = document.createElement("label");
      rActive.className = "check-row" + (!canUseActive ? " disabled-lbl" : "");
      const radActive = document.createElement("input");
      radActive.type = "radio";
      radActive.name = "print-src";
      radActive.value = "active";
      radActive.disabled = !canUseActive;
      radActive.checked = sourceMode === "active";
      rActive.appendChild(radActive);
      rActive.appendChild(
        document.createTextNode(
          activePaused
            ? "Aktives Sudoku (gesperrt während Pause – Anti-Cheat)"
            : "Aktives Sudoku auf dem Brett"
        )
      );

      const rDaily = document.createElement("label");
      rDaily.className = "check-row";
      const radDaily = document.createElement("input");
      radDaily.type = "radio";
      radDaily.name = "print-src";
      radDaily.value = "daily";
      radDaily.checked = sourceMode === "daily";
      rDaily.appendChild(radDaily);
      rDaily.appendChild(document.createTextNode("Tages-Sudoku (Datum wählbar)"));

      const rBatch = document.createElement("label");
      rBatch.className = "check-row";
      const radBatch = document.createElement("input");
      radBatch.type = "radio";
      radBatch.name = "print-src";
      radBatch.value = "batch";
      radBatch.checked = sourceMode === "batch";
      rBatch.appendChild(radBatch);
      rBatch.appendChild(document.createTextNode("Mehrere Sudokus generieren (Heft-Druck)"));

      srcWrap.appendChild(rActive);
      srcWrap.appendChild(rDaily);
      srcWrap.appendChild(rBatch);
      body.appendChild(srcWrap);

      // Tages-Optionen
      const dailyBox = document.createElement("div");
      dailyBox.style.display = "flex";
      dailyBox.style.flexDirection = "column";
      dailyBox.style.gap = "8px";

      const rowDate = document.createElement("div");
      rowDate.className = "form-row";
      rowDate.innerHTML = `<label>Datum:</label>`;
      const inpDate = document.createElement("input");
      inpDate.type = "date";
      inpDate.value = dailyDateVal;
      rowDate.appendChild(inpDate);

      const rowDailyDiff = document.createElement("div");
      rowDailyDiff.className = "form-row";
      rowDailyDiff.innerHTML = `<label>Stufen:</label>`;
      const selDailyDiff = document.createElement("select");
      [
        ["all", "Alle 4 Stufen (Easy, Medium, Hard, Very Hard)"],
        ["0", "Nur Easy"],
        ["1", "Nur Medium"],
        ["2", "Nur Hard"],
        ["3", "Nur Very Hard"],
      ].forEach(([v, t]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = t;
        selDailyDiff.appendChild(o);
      });
      rowDailyDiff.appendChild(selDailyDiff);
      dailyBox.appendChild(rowDate);
      dailyBox.appendChild(rowDailyDiff);
      body.appendChild(dailyBox);

      // Batch-Optionen
      const batchBox = document.createElement("div");
      batchBox.style.display = "flex";
      batchBox.style.flexDirection = "column";
      batchBox.style.gap = "8px";

      const rowCount = document.createElement("div");
      rowCount.className = "form-row";
      rowCount.innerHTML = `<label>Anzahl (1–24):</label>`;
      const inpCount = document.createElement("input");
      inpCount.type = "number";
      inpCount.min = "1";
      inpCount.max = "24";
      inpCount.value = String(batchCount);
      const btnReroll = makeButton("🔄 Neu würfeln", "btn-secondary", () => {
        state.printBatch.items = [];
        setHint("Druck-Stapel wird beim Drucken komplett neu generiert.");
      });
      rowCount.appendChild(inpCount);
      rowCount.appendChild(btnReroll);

      const rowBatchDiff = document.createElement("div");
      rowBatchDiff.className = "form-row";
      rowBatchDiff.innerHTML = `<label>Schwierigkeit:</label>`;
      const selBatchDiff = document.createElement("select");
      [
        ["0", "Easy"],
        ["1", "Medium"],
        ["2", "Hard"],
        ["3", "Very Hard"],
        ["mixed", "Gemischt (alle 4 Stufen)"],
      ].forEach(([v, t]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = t;
        if (v === batchDiff) o.selected = true;
        selBatchDiff.appendChild(o);
      });
      rowBatchDiff.appendChild(selBatchDiff);
      batchBox.appendChild(rowCount);
      batchBox.appendChild(rowBatchDiff);
      body.appendChild(batchBox);

      // Layout & Lösungen
      const rowLayout = document.createElement("div");
      rowLayout.className = "form-row";
      rowLayout.innerHTML = `<label>Pro A4-Seite:</label>`;
      const selPerPage = document.createElement("select");
      [1, 2, 4, 6].forEach((n) => {
        const o = document.createElement("option");
        o.value = String(n);
        o.textContent = `${n} Sudoku${n > 1 ? "s" : ""} pro Seite`;
        if (n === perPage) o.selected = true;
        selPerPage.appendChild(o);
      });
      rowLayout.appendChild(selPerPage);
      body.appendChild(rowLayout);

      const lblSol = document.createElement("label");
      lblSol.className = "check-row";
      const chkSol = document.createElement("input");
      chkSol.type = "checkbox";
      chkSol.checked = includeSolutions;
      lblSol.appendChild(chkSol);
      const solSpan = document.createElement("span");
      solSpan.textContent = "Lösungen auf separater Seite mitdrucken";
      lblSol.appendChild(solSpan);
      body.appendChild(lblSol);

      function syncVisibility() {
        dailyBox.classList.toggle("hidden", sourceMode !== "daily");
        batchBox.classList.toggle("hidden", sourceMode !== "batch");

        // Anti-Cheat: Pausiertes Tages-Sudoku -> Lösungen fürs gleiche Datum sperren
        const lockedDailySol =
          sourceMode === "daily" && activePaused && state.isDaily && inpDate.value === state.dailyDate;
        chkSol.disabled = lockedDailySol;
        lblSol.classList.toggle("disabled-lbl", lockedDailySol);
        if (lockedDailySol) {
          chkSol.checked = false;
          includeSolutions = false;
          solSpan.textContent = "Lösungen gesperrt (Tages-Sudoku läuft pausiert)";
        } else {
          solSpan.textContent = "Lösungen auf separater Seite mitdrucken";
        }
      }

      [radActive, radDaily, radBatch].forEach((r) =>
        r.addEventListener("change", () => {
          if (r.checked) {
            sourceMode = r.value;
            if (sourceMode === "active") selPerPage.value = "1";
            else if (sourceMode === "daily" && selDailyDiff.value === "all") selPerPage.value = "4";
            perPage = Number(selPerPage.value);
            syncVisibility();
          }
        })
      );
      inpDate.addEventListener("change", () => {
        dailyDateVal = inpDate.value || todayIsoDate();
        syncVisibility();
      });
      selDailyDiff.addEventListener("change", () => {
        dailyDiffVal = selDailyDiff.value;
      });
      inpCount.addEventListener("change", () => {
        batchCount = Math.max(1, Math.min(24, Number(inpCount.value) || 4));
        inpCount.value = String(batchCount);
      });
      selBatchDiff.addEventListener("change", () => {
        batchDiff = selBatchDiff.value;
      });
      selPerPage.addEventListener("change", () => {
        perPage = Number(selPerPage.value);
      });
      chkSol.addEventListener("change", () => {
        includeSolutions = chkSol.checked;
      });

      syncVisibility();
    },
    (footer) => {
      footer.appendChild(makeButton("Abbrechen", "btn-secondary", closeModal));
      footer.appendChild(
        makeButton("🖨️ Drucken / PDF", "btn-primary", () => {
          const executePrint = () => {
            showBusy("Bereite Druckseite vor…", () => {
              let items = [];
              let headerTitle = "Sudoku 3";

              if (sourceMode === "active") {
                const g = getCurrentGivens();
                let sol =
                  state.mode === "game"
                    ? state.solution
                    : state.mode === "school"
                    ? state.school.solution
                    : state.solver.solution || solveGrid(g, 1).solution;
                const baseLabel =
                  state.mode === "game"
                    ? DIFFICULTY_NAMES[state.difficulty]
                    : state.mode === "school"
                    ? state.school.difficultyLabel || "Schule"
                    : state.solver.analysis?.difficultyLabel || "Löser";
                const se = ratePuzzleSE(g, sol);
                items.push({
                  title: state.activeLibraryComment || "Aktives Sudoku",
                  subtitle: `${baseLabel} · SE ${se.rating.toFixed(1)}`,
                  puzzle: g.slice(),
                  solution: sol || empty81(),
                });
                headerTitle = "Sudoku 3 – Aktives Rätsel";
              } else if (sourceMode === "daily") {
                const iso = dailyDateVal || todayIsoDate();
                const ger = isoToGermanDate(iso);
                const diffs = dailyDiffVal === "all" ? [0, 1, 2, 3] : [Number(dailyDiffVal)];
                for (const d of diffs) {
                  const { puzzle, solution } = generatePuzzle(d, dailySeedForDate(iso, d));
                  const se = ratePuzzleSE(puzzle, solution);
                  items.push({
                    title: `Tages-Sudoku (${ger})`,
                    subtitle: `${DIFFICULTY_NAMES[d]} · SE ${se.rating.toFixed(1)}`,
                    puzzle,
                    solution,
                  });
                }
                headerTitle = `Sudoku 3 – Tages-Sudoku ${ger}`;
              } else {
                // Inkrementell generieren (bestehende im Pool behalten)
                if (state.printBatch.difficulty !== batchDiff) {
                  state.printBatch.difficulty = batchDiff;
                  state.printBatch.items = [];
                }
                while (state.printBatch.items.length < batchCount) {
                  const idx = state.printBatch.items.length;
                  const d = batchDiff === "mixed" ? idx % 4 : Number(batchDiff);
                  const { puzzle, solution } = generatePuzzle(d);
                  const se = ratePuzzleSE(puzzle, solution);
                  state.printBatch.items.push({
                    title: `Sudoku #${idx + 1}`,
                    subtitle: `${DIFFICULTY_NAMES[d]} · SE ${se.rating.toFixed(1)}`,
                    puzzle,
                    solution,
                  });
                }
                items = state.printBatch.items.slice(0, batchCount);
                headerTitle = `Sudoku 3 – Rätselsammlung (${todayIsoDate()})`;
              }

              renderPrintDocument(items, perPage, includeSolutions, headerTitle);
              setTimeout(() => window.print(), 80);
            });
          };

          // Anti-Cheat: Lösung des laufenden Spiels drucken -> Bestätigung & Aufgabe
          if (sourceMode === "active" && includeSolutions && activeRunningGame && !state.isCustomGame) {
            closeModal();
            openConfirmModal(
              "Achtung – Spiel wird aufgegeben",
              "Wenn du die Lösung des laufenden Spiels mitdruckst, wird dieses Spiel sofort als verloren (YOU LOSE) gewertet. Fortfahren?",
              "Trotzdem drucken (Aufgeben)",
              () => {
                triggerGameLose("Lösung gedruckt – YOU LOSE.");
                executePrint();
              }
            );
            return;
          }

          closeModal();
          executePrint();
        })
      );
    }
  );
}

// ======================================================================
// MODAL 6: REGEL ERKLÄREN (Sudoku-Schule – mit anschaulichen Beispiel-Bildchen)
// ======================================================================
function buildRuleDiagram(lessonId) {
  const cellSize = 54;
  const gap = 4;
  const blockGap = 12;

  const cellXY = (r, c) => {
    const bx = Math.floor(c / 3) * blockGap;
    const by = Math.floor(r / 3) * blockGap;
    return [8 + c * (cellSize + gap) + bx, 8 + r * (cellSize + gap) + by];
  };

  const renderCell = (r, c, spec) => {
    const [x, y] = cellXY(r, c);
    const kind = spec.kind || "normal"; // given | normal | step | pair | elim
    const bgMap = {
      given: "var(--given-bg)",
      normal: "var(--normal-bg)",
      step: "var(--step-bg)",
      pair: "var(--pair-bg)",
      elim: "var(--elim-bg)",
    };
    const strokeMap = {
      given: "none",
      normal: "none",
      step: "var(--step-border)",
      pair: "var(--pair-border)",
      elim: "var(--elim-border)",
    };
    const sw = strokeMap[kind] === "none" ? 0 : 2.2;
    let out = `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="8" fill="${bgMap[kind]}" stroke="${strokeMap[kind]}" stroke-width="${sw}" />`;

    if (spec.val) {
      const fg = kind === "step" ? "var(--step-fg)" : "var(--given-fg)";
      out += `<text x="${x + cellSize / 2}" y="${y + cellSize / 2 + 9}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="24" font-weight="800" fill="${fg}">${spec.val}</text>`;
    } else if (spec.notes) {
      const hl = new Set(spec.hl || []);
      const struck = new Set(spec.struck || []);
      const sub = cellSize / 3;
      for (const d of spec.notes) {
        const nr = Math.floor((d - 1) / 3);
        const nc = (d - 1) % 3;
        const cx = x + nc * sub + sub / 2;
        const cy = y + nr * sub + sub / 2;
        if (struck.has(d)) {
          out += `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="800" fill="var(--elim-fg)">${d}</text>`;
          out += `<line x1="${cx - 6}" y1="${cy + 5.5}" x2="${cx + 6}" y2="${cy - 5.5}" stroke="var(--elim-fg)" stroke-width="2" stroke-linecap="round" />`;
        } else if (hl.has(d)) {
          const fillCol = kind === "step" ? "var(--step-fg)" : "var(--pair-border)";
          const ringCol = kind === "step" ? "var(--step-border)" : "var(--pair-border)";
          out += `<circle cx="${cx}" cy="${cy}" r="8" fill="none" stroke="${ringCol}" stroke-width="1.6" />`;
          out += `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13.5" font-weight="900" fill="${fillCol}">${d}</text>`;
        } else {
          out += `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="var(--note-auto-fg)">${d}</text>`;
        }
      }
    }
    return out;
  };

  const renderGridSvg = (rows, cols, cells, extraSvg = "", maxW = 240, showBlockDiv = null) => {
    const useBlockDiv = showBlockDiv === null ? cols === 6 : showBlockDiv;
    const xOf = (c) => 8 + c * (cellSize + gap) + (useBlockDiv && c >= 3 ? blockGap : 0);
    const yOf = (r) => 8 + r * (cellSize + gap);
    const w = xOf(cols - 1) + cellSize + 8;
    const h = yOf(rows - 1) + cellSize + 8;
    let body = "";
    if (useBlockDiv && cols > 3) {
      const divX = xOf(2) + cellSize + (gap + blockGap) / 2;
      body += `<line x1="${divX}" y1="4" x2="${divX}" y2="${h - 4}" stroke="var(--muted-fg)" stroke-width="2" stroke-dasharray="4 3" opacity="0.7" />`;
    }
    for (const [r, c, spec] of cells) {
      const [origX] = cellXY(r, c);
      const dx = xOf(c) - origX;
      body += dx === 0 ? renderCell(r, c, spec) : `<g transform="translate(${dx},0)">${renderCell(r, c, spec)}</g>`;
    }
    body += extraSvg;
    return `<svg class="rule-diagram-svg" style="max-width:${maxW}px" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  };

  const linkLine = (r1, c1, r2, c2, opts = {}) => {
    const useDiv = !!opts.blockDiv;
    const xOf = (c) => 8 + c * (cellSize + gap) + (useDiv && c >= 3 ? blockGap : 0) + cellSize / 2;
    const yOf = (r) => 8 + r * (cellSize + gap) + cellSize / 2;
    const dash = opts.dashed ? ` stroke-dasharray="5 4"` : "";
    const col = opts.color || "var(--pair-border)";
    return `<line x1="${xOf(c1)}" y1="${yOf(r1)}" x2="${xOf(c2)}" y2="${yOf(r2)}" stroke="${col}" stroke-width="${opts.w || 2.4}"${dash} opacity="0.85" />`;
  };

  if (lessonId === "naked_single") {
    const cells = [
      [0, 0, { kind: "given", val: 1 }],
      [0, 1, { kind: "given", val: 8 }],
      [0, 2, { kind: "given", val: 3 }],
      [1, 0, { kind: "given", val: 4 }],
      [1, 1, { kind: "step", notes: [5], hl: [5] }],
      [1, 2, { kind: "given", val: 6 }],
      [2, 0, { kind: "given", val: 7 }],
      [2, 1, { kind: "given", val: 2 }],
      [2, 2, { kind: "given", val: 9 }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "Im Block fehlen nur noch die 5 → im grünen Feld bleibt die 5 als einziger Kandidat übrig.",
      legend: ["green"],
    };
  }

  if (lessonId === "hidden_single") {
    const cells = [
      [0, 0, { kind: "given", val: 1 }],
      [0, 1, { kind: "given", val: 3 }],
      [0, 2, { kind: "normal", notes: [2, 4] }],
      [1, 0, { kind: "given", val: 5 }],
      [1, 1, { kind: "step", notes: [2, 4, 7], hl: [7] }],
      [1, 2, { kind: "given", val: 6 }],
      [2, 0, { kind: "normal", notes: [2, 4, 8] }],
      [2, 1, { kind: "given", val: 9 }],
      [2, 2, { kind: "normal", notes: [2, 8] }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "Das grüne Feld hat 3 Kandidaten (2, 4, 7) – aber die eingekreiste 7 passt sonst nirgends im Block!",
      legend: ["green"],
    };
  }

  if (lessonId === "pointing") {
    const cells = [
      // Block 1 (links): 4 nur in Zeile 1
      [0, 0, { kind: "pair", notes: [4, 9], hl: [4] }],
      [0, 1, { kind: "given", val: 1 }],
      [0, 2, { kind: "pair", notes: [4, 7], hl: [4] }],
      [1, 0, { kind: "given", val: 2 }],
      [1, 1, { kind: "given", val: 8 }],
      [1, 2, { kind: "given", val: 3 }],
      [2, 0, { kind: "given", val: 6 }],
      [2, 1, { kind: "normal", notes: [7, 9] }],
      [2, 2, { kind: "given", val: 5 }],
      // Block 2 (rechts): 4 in Zeile 1 rot gestrichen
      [0, 3, { kind: "elim", notes: [2, 4, 8], struck: [4] }],
      [0, 4, { kind: "given", val: 5 }],
      [0, 5, { kind: "elim", notes: [4, 6], struck: [4] }],
      [1, 3, { kind: "given", val: 9 }],
      [1, 4, { kind: "normal", notes: [4, 6] }],
      [1, 5, { kind: "given", val: 7 }],
      [2, 3, { kind: "given", val: 3 }],
      [2, 4, { kind: "normal", notes: [2, 4, 8] }],
      [2, 5, { kind: "given", val: 1 }],
    ];
    const [x1, y1] = cellXY(0, 2);
    const [x2] = cellXY(0, 3);
    const arrowY = y1 + cellSize / 2;
    const extra = `<defs><marker id="arr-p" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><polygon points="0 0, 7 3.5, 0 7" fill="var(--pair-border)" /></marker></defs>
      <line x1="${x1 + cellSize - 2}" y1="${arrowY}" x2="${x2 + 2}" y2="${arrowY}" stroke="var(--pair-border)" stroke-width="2.6" marker-end="url(#arr-p)" />`;
    return {
      svg: renderGridSvg(3, 6, cells, extra, 390),
      caption: "Im linken Block liegt die 4 nur in Zeile 1 (violett) → rechts in Zeile 1 wird die 4 rot gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "boxline") {
    const cells = [
      // Block 1 (links): 6 in Zeile 1 (violett) -> streicht 6 in Zeilen 2 & 3 desselben Blocks
      [0, 0, { kind: "pair", notes: [6, 9], hl: [6] }],
      [0, 1, { kind: "pair", notes: [2, 6], hl: [6] }],
      [0, 2, { kind: "given", val: 4 }],
      [1, 0, { kind: "given", val: 7 }],
      [1, 1, { kind: "elim", notes: [2, 6, 9], struck: [6] }],
      [1, 2, { kind: "given", val: 5 }],
      [2, 0, { kind: "elim", notes: [6, 8], struck: [6] }],
      [2, 1, { kind: "given", val: 3 }],
      [2, 2, { kind: "given", val: 1 }],
      // Block 2 (rechts): Zeile 1 komplett voll (keine 6 außerhalb Block 1)
      [0, 3, { kind: "given", val: 1 }],
      [0, 4, { kind: "given", val: 8 }],
      [0, 5, { kind: "given", val: 3 }],
      [1, 3, { kind: "given", val: 2 }],
      [1, 4, { kind: "given", val: 9 }],
      [1, 5, { kind: "normal", notes: [5, 7] }],
      [2, 3, { kind: "given", val: 5 }],
      [2, 4, { kind: "given", val: 4 }],
      [2, 5, { kind: "given", val: 7 }],
    ];
    const [bx, by] = cellXY(0, 1);
    const [, by2] = cellXY(1, 1);
    const extra = `<defs><marker id="arr-b" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><polygon points="0 0, 7 3.5, 0 7" fill="var(--pair-border)" /></marker></defs>
      <line x1="${bx + cellSize / 2}" y1="${by + cellSize - 2}" x2="${bx + cellSize / 2}" y2="${by2 + 4}" stroke="var(--pair-border)" stroke-width="2.6" marker-end="url(#arr-b)" />`;
    return {
      svg: renderGridSvg(3, 6, cells, extra, 390),
      caption: "In ganz Zeile 1 passt die 6 nur in den linken Block (violett) → in den übrigen Zeilen dieses Blocks wird 6 rot gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "naked_pair") {
    const cells = [
      [0, 0, { kind: "pair", notes: [2, 7], hl: [2, 7] }],
      [0, 1, { kind: "given", val: 4 }],
      [0, 2, { kind: "pair", notes: [2, 7], hl: [2, 7] }],
      [1, 0, { kind: "given", val: 1 }],
      [1, 1, { kind: "elim", notes: [2, 5, 7], struck: [2, 7] }],
      [1, 2, { kind: "given", val: 8 }],
      [2, 0, { kind: "given", val: 6 }],
      [2, 1, { kind: "given", val: 9 }],
      [2, 2, { kind: "elim", notes: [3, 7], struck: [7] }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "Die zwei violetten Felder haben exakt nur {2, 7} → in allen anderen Feldern der Einheit werden 2 und 7 rot gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "hidden_pair") {
    const cells = [
      [0, 0, { kind: "pair", notes: [1, 3, 6, 8], hl: [3, 8], struck: [1, 6] }],
      [0, 1, { kind: "given", val: 4 }],
      [0, 2, { kind: "normal", notes: [1, 5, 6] }],
      [1, 0, { kind: "given", val: 2 }],
      [1, 1, { kind: "pair", notes: [3, 5, 8, 9], hl: [3, 8], struck: [5, 9] }],
      [1, 2, { kind: "given", val: 7 }],
      [2, 0, { kind: "normal", notes: [1, 6, 9] }],
      [2, 1, { kind: "normal", notes: [5, 9] }],
      [2, 2, { kind: "normal", notes: [1, 5, 6] }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "3 und 8 passen im ganzen Block nur in die zwei violetten Felder → alle übrigen Kandidaten dort (1, 5, 6, 9) rot streichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "naked_triple_quad") {
    const cells = [
      [0, 0, { kind: "pair", notes: [2, 5], hl: [2, 5] }],
      [0, 1, { kind: "given", val: 1 }],
      [0, 2, { kind: "pair", notes: [5, 8], hl: [5, 8] }],
      [1, 0, { kind: "given", val: 3 }],
      [1, 1, { kind: "pair", notes: [2, 8], hl: [2, 8] }],
      [1, 2, { kind: "elim", notes: [2, 4, 8], struck: [2, 8] }],
      [2, 0, { kind: "given", val: 6 }],
      [2, 1, { kind: "given", val: 7 }],
      [2, 2, { kind: "elim", notes: [5, 9], struck: [5] }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "Die 3 violetten Felder teilen sich zusammen exakt {2, 5, 8} → in den roten Feldern werden 2, 5 und 8 gestrichen (Quad: 4 Felder / 4 Ziffern).",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "hidden_triple_quad") {
    const cells = [
      [0, 0, { kind: "pair", notes: [1, 3, 6, 9], hl: [3, 6, 9], struck: [1] }],
      [0, 1, { kind: "given", val: 2 }],
      [0, 2, { kind: "normal", notes: [1, 4, 5] }],
      [1, 0, { kind: "pair", notes: [3, 5, 6], hl: [3, 6], struck: [5] }],
      [1, 1, { kind: "given", val: 7 }],
      [1, 2, { kind: "normal", notes: [1, 5] }],
      [2, 0, { kind: "given", val: 8 }],
      [2, 1, { kind: "pair", notes: [4, 6, 9], hl: [6, 9], struck: [4] }],
      [2, 2, { kind: "normal", notes: [4, 5] }],
    ];
    return {
      svg: renderGridSvg(3, 3, cells, "", 200),
      caption: "3, 6 und 9 kommen im ganzen Block nur in den 3 violetten Feldern vor → fremde Kandidaten dort (1, 4, 5) rot streichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "x_wing") {
    const cells = [
      [0, 0, { kind: "pair", notes: [5], hl: [5] }],
      [0, 1, { kind: "normal", notes: [2, 8] }],
      [0, 2, { kind: "pair", notes: [5], hl: [5] }],
      [0, 3, { kind: "given", val: 1 }],
      [1, 0, { kind: "elim", notes: [3, 5], struck: [5] }],
      [1, 1, { kind: "given", val: 9 }],
      [1, 2, { kind: "elim", notes: [5, 7], struck: [5] }],
      [1, 3, { kind: "normal", notes: [2, 4] }],
      [2, 0, { kind: "pair", notes: [5], hl: [5] }],
      [2, 1, { kind: "given", val: 6 }],
      [2, 2, { kind: "pair", notes: [5], hl: [5] }],
      [2, 3, { kind: "normal", notes: [3, 8] }],
    ];
    const extra =
      linkLine(0, 0, 2, 2, { dashed: true }) + linkLine(0, 2, 2, 0, { dashed: true });
    return {
      svg: renderGridSvg(3, 4, cells, extra, 260, false),
      caption: "In Zeile 1 & Zeile 3 passt die 5 nur in Spalte 1 & Spalte 3 (violettes Rechteck) → in anderen Zeilen dieser Spalten wird 5 gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "swordfish_jellyfish") {
    const cells = [
      [0, 0, { kind: "pair", notes: [7], hl: [7] }],
      [0, 1, { kind: "pair", notes: [7], hl: [7] }],
      [0, 2, { kind: "given", val: 2 }],
      [0, 3, { kind: "normal", notes: [1, 4] }],
      [1, 0, { kind: "given", val: 9 }],
      [1, 1, { kind: "pair", notes: [7], hl: [7] }],
      [1, 2, { kind: "pair", notes: [7], hl: [7] }],
      [1, 3, { kind: "normal", notes: [3, 8] }],
      [2, 0, { kind: "elim", notes: [4, 7], struck: [7] }],
      [2, 1, { kind: "given", val: 5 }],
      [2, 2, { kind: "elim", notes: [6, 7], struck: [7] }],
      [2, 3, { kind: "normal", notes: [1, 9] }],
      [3, 0, { kind: "pair", notes: [7], hl: [7] }],
      [3, 1, { kind: "given", val: 3 }],
      [3, 2, { kind: "pair", notes: [7], hl: [7] }],
      [3, 3, { kind: "given", val: 8 }],
    ];
    return {
      svg: renderGridSvg(4, 4, cells, "", 250, false),
      caption: "Swordfish: In 3 Zeilen (Z1, Z2, Z4) liegt die 7 nur auf 3 Spalten (S1–S3) → in Zeile 3 wird 7 dort rot gestrichen (Jellyfish: 4×4).",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "xy_wing") {
    const cells = [
      [0, 0, { kind: "step", notes: [2, 7], hl: [2, 7] }],
      [0, 1, { kind: "given", val: 5 }],
      [0, 2, { kind: "pair", notes: [2, 9], hl: [9] }],
      [1, 0, { kind: "given", val: 1 }],
      [1, 1, { kind: "given", val: 8 }],
      [1, 2, { kind: "normal", notes: [3, 6] }],
      [2, 0, { kind: "pair", notes: [7, 9], hl: [9] }],
      [2, 1, { kind: "normal", notes: [4, 6] }],
      [2, 2, { kind: "elim", notes: [4, 9], struck: [9] }],
    ];
    const extra = linkLine(0, 0, 0, 2) + linkLine(0, 0, 2, 0);
    return {
      svg: renderGridSvg(3, 3, cells, extra, 205),
      caption: "Angelpunkt {2,7} (grün) sieht die Flügel {2,9} und {7,9} → einer der Flügel muss 9 sein → im gemeinsamen Schnittpunkt (rot) wird 9 gestrichen.",
      legend: ["green", "violet", "red"],
    };
  }

  if (lessonId === "xyz_wing") {
    const cells = [
      [0, 0, { kind: "step", notes: [2, 7, 9], hl: [9] }],
      [0, 1, { kind: "elim", notes: [5, 9], struck: [9] }],
      [0, 2, { kind: "given", val: 4 }],
      [0, 3, { kind: "pair", notes: [2, 9], hl: [9] }],
      [1, 0, { kind: "given", val: 1 }],
      [1, 1, { kind: "pair", notes: [7, 9], hl: [9] }],
      [1, 2, { kind: "given", val: 6 }],
      [1, 3, { kind: "given", val: 8 }],
      [2, 0, { kind: "given", val: 3 }],
      [2, 1, { kind: "normal", notes: [5, 8] }],
      [2, 2, { kind: "given", val: 2 }],
      [2, 3, { kind: "normal", notes: [1, 7] }],
    ];
    const extra =
      linkLine(0, 0, 0, 3, { blockDiv: true }) + linkLine(0, 0, 1, 1, { blockDiv: true });
    return {
      svg: renderGridSvg(3, 4, cells, extra, 275, true),
      caption: "Angelpunkt {2,7,9} (grün) + Flügel {2,9} & {7,9} (violett): Das rote Feld sieht alle drei → die 9 wird dort rot gestrichen.",
      legend: ["green", "violet", "red"],
    };
  }

  if (lessonId === "w_wing") {
    const cells = [
      [0, 0, { kind: "pair", notes: [3, 8], hl: [8] }],
      [0, 1, { kind: "given", val: 1 }],
      [0, 2, { kind: "given", val: 6 }],
      [0, 3, { kind: "elim", notes: [5, 8], struck: [8] }],
      [1, 0, { kind: "step", notes: [3, 9], hl: [3] }],
      [1, 1, { kind: "given", val: 2 }],
      [1, 2, { kind: "given", val: 4 }],
      [1, 3, { kind: "step", notes: [3, 7], hl: [3] }],
      [2, 0, { kind: "elim", notes: [2, 8], struck: [8] }],
      [2, 1, { kind: "given", val: 9 }],
      [2, 2, { kind: "given", val: 5 }],
      [2, 3, { kind: "pair", notes: [3, 8], hl: [8] }],
    ];
    const extra =
      linkLine(1, 0, 1, 3, { color: "var(--step-border)" }) +
      linkLine(0, 0, 1, 0, { dashed: true }) +
      linkLine(2, 3, 1, 3, { dashed: true });
    return {
      svg: renderGridSvg(3, 4, cells, extra, 260, false),
      caption: "Zwei {3,8}-Paare (violett) verbunden über den starken 3er-Link (grün) → mindestens ein Paar ist 8 → in beiden roten Feldern wird 8 gestrichen.",
      legend: ["violet", "green", "red"],
    };
  }

  if (lessonId === "unique_rect") {
    const cells = [
      [0, 0, { kind: "given", val: 1 }],
      [0, 1, { kind: "pair", notes: [4, 9], hl: [4, 9] }],
      [0, 2, { kind: "given", val: 7 }],
      [0, 3, { kind: "pair", notes: [4, 9], hl: [4, 9] }],
      [1, 0, { kind: "given", val: 3 }],
      [1, 1, { kind: "given", val: 5 }],
      [1, 2, { kind: "given", val: 8 }],
      [1, 3, { kind: "given", val: 2 }],
      [2, 0, { kind: "given", val: 2 }],
      [2, 1, { kind: "pair", notes: [4, 9], hl: [4, 9] }],
      [2, 2, { kind: "given", val: 6 }],
      [2, 3, { kind: "elim", notes: [4, 6, 9], struck: [4, 9] }],
    ];
    return {
      svg: renderGridSvg(3, 4, cells, "", 275, true),
      caption: "4 Ecken in genau 2 Blöcken: 3 Ecken sind exakt {4, 9} → in der 4. Ecke (rot) werden 4 und 9 gestrichen (sonst 2 Lösungen!).",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "simple_coloring") {
    const cells = [
      [0, 0, { kind: "step", notes: [6], hl: [6] }],
      [0, 1, { kind: "given", val: 1 }],
      [0, 2, { kind: "pair", notes: [6], hl: [6] }],
      [0, 3, { kind: "elim", notes: [2, 6], struck: [6] }],
      [1, 0, { kind: "given", val: 8 }],
      [1, 1, { kind: "given", val: 4 }],
      [1, 2, { kind: "given", val: 3 }],
      [1, 3, { kind: "given", val: 9 }],
      [2, 0, { kind: "given", val: 5 }],
      [2, 1, { kind: "given", val: 7 }],
      [2, 2, { kind: "step", notes: [6], hl: [6] }],
      [2, 3, { kind: "pair", notes: [6], hl: [6] }],
    ];
    const extra = linkLine(0, 0, 0, 2) + linkLine(0, 2, 2, 2) + linkLine(2, 2, 2, 3);
    return {
      svg: renderGridSvg(3, 4, cells, extra, 260, false),
      caption: "Starke 6er-Paare abwechselnd Grün / Violett gefärbt → das rote Feld sieht Grün (Zeile 1) UND Violett (Spalte 4) → 6 wird gestrichen.",
      legend: ["green", "violet", "red"],
    };
  }

  if (lessonId === "skyscraper_kite") {
    const cells = [
      [0, 0, { kind: "pair", notes: [5], hl: [5] }],
      [0, 1, { kind: "given", val: 2 }],
      [0, 2, { kind: "pair", notes: [5], hl: [5] }],
      [0, 3, { kind: "elim", notes: [4, 5], struck: [5] }],
      [1, 0, { kind: "given", val: 9 }],
      [1, 1, { kind: "given", val: 7 }],
      [1, 2, { kind: "given", val: 1 }],
      [1, 3, { kind: "given", val: 6 }],
      [2, 0, { kind: "pair", notes: [5], hl: [5] }],
      [2, 1, { kind: "given", val: 8 }],
      [2, 2, { kind: "given", val: 3 }],
      [2, 3, { kind: "pair", notes: [5], hl: [5] }],
    ];
    const extra =
      linkLine(0, 0, 2, 0, { dashed: true }) + linkLine(0, 0, 0, 2) + linkLine(2, 0, 2, 3);
    return {
      svg: renderGridSvg(3, 4, cells, extra, 260, false),
      caption: "Skyscraper: Beide 5er-Zeilen teilen sich Spalte 1 → eines der Dächer (Z1 S3 oder Z3 S4) ist 5 → im Schnittpunkt (rot) wird 5 gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "aic") {
    const cells = [
      [0, 0, { kind: "pair", notes: [4], hl: [4] }],
      [0, 1, { kind: "given", val: 7 }],
      [0, 2, { kind: "pair", notes: [4, 9], hl: [4] }],
      [0, 3, { kind: "elim", notes: [4, 8], struck: [4] }],
      [1, 0, { kind: "given", val: 2 }],
      [1, 1, { kind: "given", val: 5 }],
      [1, 2, { kind: "given", val: 1 }],
      [1, 3, { kind: "given", val: 3 }],
      [2, 0, { kind: "given", val: 6 }],
      [2, 1, { kind: "given", val: 9 }],
      [2, 2, { kind: "pair", notes: [4, 2], hl: [4] }],
      [2, 3, { kind: "pair", notes: [4], hl: [4] }],
    ];
    const extra =
      linkLine(0, 0, 0, 2) + linkLine(0, 2, 2, 2, { dashed: true }) + linkLine(2, 2, 2, 3);
    return {
      svg: renderGridSvg(3, 4, cells, extra, 260, false),
      caption: "AIC: Stark (durchgezogen) – Schwach (gestrichelt) – Stark → Start oder Ende ist sicher 4 → im gemeinsamen Schnittpunkt (rot) wird 4 gestrichen.",
      legend: ["violet", "red"],
    };
  }

  if (lessonId === "forcing_chain") {
    const cells = [
      [0, 0, { kind: "pair", notes: [2, 8], hl: [2, 8] }],
      [0, 1, { kind: "given", val: 4 }],
      [0, 2, { kind: "normal", notes: [2, 5] }],
      [1, 0, { kind: "given", val: 9 }],
      [1, 1, { kind: "given", val: 7 }],
      [1, 2, { kind: "given", val: 3 }],
      [2, 0, { kind: "normal", notes: [5, 8] }],
      [2, 1, { kind: "given", val: 1 }],
      [2, 2, { kind: "step", notes: [5], hl: [5] }],
    ];
    const extra =
      linkLine(0, 0, 0, 2) +
      linkLine(0, 2, 2, 2, { color: "var(--step-border)" }) +
      linkLine(0, 0, 2, 0) +
      linkLine(2, 0, 2, 2, { color: "var(--step-border)" });
    return {
      svg: renderGridSvg(3, 3, cells, extra, 205),
      caption: "Start {2,8} (violett): Sowohl der 2er-Zweig (oben) als auch der 8er-Zweig (links) erzwingen unten rechts die 5 (grün)!",
      legend: ["violet", "green"],
    };
  }

  // mixed: 3-Felder-Farblegende
  const cells = [
    [0, 0, { kind: "step", notes: [5], hl: [5] }],
    [0, 1, { kind: "pair", notes: [2, 7], hl: [2, 7] }],
    [0, 2, { kind: "elim", notes: [2, 5, 7], struck: [2, 7] }],
  ];
  return {
    svg: renderGridSvg(1, 3, cells, "", 210),
    caption: "Grün: Zahl direkt setzen · Violett: Schlüssel-Muster (Paar / Block) · Rot: Kandidaten mit ✎ Stift streichen.",
    legend: ["green", "violet", "red"],
  };
}

function openSchoolRuleModal() {
  const lesson = SCHOOL_LESSONS.find((l) => l.id === state.school.lessonId) || SCHOOL_LESSONS[0];
  const diag = buildRuleDiagram(lesson.id);
  const legendMap = {
    green: `<span class="rule-legend-item"><span class="rule-dot green"></span>Zahl setzen</span>`,
    violet: `<span class="rule-legend-item"><span class="rule-dot violet"></span>Schlüssel-Felder</span>`,
    red: `<span class="rule-legend-item"><span class="rule-dot red"></span>Rot streichen</span>`,
  };

  openModal(
    `📘 ${lesson.title}`,
    (body) => {
      const box = document.createElement("div");
      box.className = "rule-diagram-box";
      box.innerHTML = `${diag.svg}<div class="rule-diagram-caption">${escapeHtml(diag.caption)}</div><div class="rule-legend">${diag.legend.map((k) => legendMap[k]).join("")}</div>`;
      body.appendChild(box);

      const p1 = document.createElement("p");
      p1.style.margin = "0";
      p1.style.lineHeight = "1.5";
      p1.textContent = lesson.ruleText;
      body.appendChild(p1);

      const p2 = document.createElement("p");
      p2.style.margin = "0";
      p2.style.fontSize = "0.85rem";
      p2.style.color = "var(--muted-fg)";
      p2.textContent = lesson.isElimination
        ? "Bedienung: Mit aktivem „✎ Stift“ (oder Rechtsklick / Shift+Ziffer) streichst du Kandidaten rot durch – „Nächster Schritt“ zeigt diese Strategie direkt."
        : "Bedienung: Feld anklicken und die passende Ziffer eingeben – „Nächster Schritt“ führt den nächsten Schritt dieser Strategie aus.";
      body.appendChild(p2);
    },
    (footer) => {
      footer.appendChild(makeButton("Verstanden", "btn-primary", closeModal));
    }
  );
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ======================================================================
// Event-Verdrahtung & Start
// ======================================================================
function bindEvents() {
  // Navigation
  dom.navGame.addEventListener("click", () => switchMode("game"));
  dom.navSolver.addEventListener("click", () => switchMode("solver"));
  dom.navSchool.addEventListener("click", () => switchMode("school"));

  // Topbar-Werkzeuge
  dom.btnDaily.addEventListener("click", openDailyModal);
  dom.btnSaveTop.addEventListener("click", openSaveToLibraryModal);
  dom.btnLibrary.addEventListener("click", openLibraryModal);
  dom.btnHighscores.addEventListener("click", () => openHighscoresModal());
  dom.btnPrint.addEventListener("click", openPrintModal);
  dom.btnOptions.addEventListener("click", openOptionsModal);
  dom.btnTheme.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
    persistSession();
  });

  // Banner zum Ausblenden anklickbar
  dom.bannerDone.addEventListener("click", () => {
    dom.bannerDone.dataset.dismissed = "1";
    dom.bannerDone.classList.add("hidden");
  });
  dom.bannerLose.addEventListener("click", () => {
    dom.bannerLose.dataset.dismissed = "1";
    dom.bannerLose.classList.add("hidden");
  });
  dom.bannerPause.addEventListener("click", togglePause);

  // Spiel-Steuerung
  dom.btnNewGame.addEventListener("click", () => startNewGame(Number(dom.selDifficulty.value)));
  dom.selDifficulty.addEventListener("change", () => {
    state.difficulty = Number(dom.selDifficulty.value);
    renderTopbarAndMode();
  });
  dom.btnPause.addEventListener("click", togglePause);
  dom.btnHelp.addEventListener("click", gameUseHelp);
  dom.btnUndo.addEventListener("click", gameUndo);
  dom.btnNotes.addEventListener("click", () => {
    const order = ["auto", "manual", "off"];
    state.notesMode = order[(order.indexOf(state.notesMode) + 1) % order.length];
    renderAll();
  });
  dom.btnPencil.addEventListener("click", togglePencilMode);
  dom.btnSaveGame.addEventListener("click", openSaveToLibraryModal);

  // Löser-Steuerung
  dom.btnSolverSolve.addEventListener("click", solverSolveAll);
  dom.btnSolverStep.addEventListener("click", solverNextStep);
  dom.btnSolverReset.addEventListener("click", solverResetSolution);
  dom.btnSolverClear.addEventListener("click", solverClearBoard);
  dom.btnSolverSave.addEventListener("click", openSaveToLibraryModal);
  dom.btnSolverUndo.addEventListener("click", solverUndo);
  dom.btnSolverNotes.addEventListener("click", () => {
    state.solver.notesOn = !state.solver.notesOn;
    renderAll();
  });
  dom.btnSolverPencil.addEventListener("click", togglePencilMode);
  dom.btnSolverPlay.addEventListener("click", solverPlayOwn);
  dom.btnSolverExit.addEventListener("click", () => switchMode("game"));

  // Schule-Steuerung
  dom.selLesson.addEventListener("change", () => onSchoolLessonChanged(dom.selLesson.value));
  dom.selSchoolDifficulty.addEventListener("change", () => {
    state.school.difficultyPref = Number(dom.selSchoolDifficulty.value);
    const lbl =
      state.school.difficultyPref >= 0 ? DIFFICULTY_NAMES[state.school.difficultyPref] : "Auto";
    setHint(`Schwierigkeit „${lbl}“ gewählt – klicke auf „Neue Übung“ für ein neues Rätsel.`);
  });
  dom.btnSchoolNew.addEventListener("click", () => generateNewSchoolExercise(dom.selLesson.value));
  dom.btnSchoolStep.addEventListener("click", schoolNextStep);
  dom.btnSchoolRule.addEventListener("click", openSchoolRuleModal);
  dom.btnSchoolSolve.addEventListener("click", schoolSolveAll);
  dom.btnSchoolUndo.addEventListener("click", schoolUndo);
  dom.btnSchoolNotes.addEventListener("click", () => {
    state.school.notesOn = !state.school.notesOn;
    renderAll();
  });
  dom.btnSchoolPencil.addEventListener("click", togglePencilMode);

  // Modal schließen
  dom.modalClose.addEventListener("click", closeModal);
  dom.modalBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.modalBackdrop) closeModal();
  });

  // Tastatur
  document.addEventListener("keydown", handleKeyDown);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function init() {
  buildBoardDOM();
  buildNumRowDOM();
  populateSchoolLessons();
  bindEvents();
  restoreSession();
  startTimerLoop();
  registerServiceWorker();
}

init();
