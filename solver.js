// Sudoku 3 Web-App – Logik-Generator, Eindeutigkeitsprüfer, 18 Logik-Techniken & Sudoku-Schule

import {
  STRATEGY_SEEDS,
  permutePuzzleString,
  stepAIC,
  stepForcingChain,
  stepHiddenTripleQuad,
  stepNakedTripleQuad,
  stepSimpleColoring,
  stepSkyscraperKite,
  stepSwordfishJellyfish,
  stepUniqueRectangle,
  stepWWing,
  stepXYWing,
  stepXYZWing,
  stepXWing,
} from "./strategies.js";

export const DIFFICULTY_NAMES = ["Easy", "Medium", "Hard", "Very Hard"];
const ALL_MASK = 0x1ff;

export const ROWS = Array.from({ length: 9 }, (_, r) =>
  Array.from({ length: 9 }, (_, c) => r * 9 + c)
);
export const COLS = Array.from({ length: 9 }, (_, c) =>
  Array.from({ length: 9 }, (_, r) => r * 9 + c)
);
export const BOXES = Array.from({ length: 9 }, (_, b) => {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const arr = [];
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) arr.push((br + dr) * 9 + (bc + dc));
  }
  return arr;
});
export const UNITS = [...ROWS, ...COLS, ...BOXES];

export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
  const s = new Set([...ROWS[r], ...COLS[c], ...BOXES[b]]);
  s.delete(i);
  return Array.from(s).sort((a, b2) => a - b2);
});

export function bit(digit) {
  return 1 << (digit - 1);
}

function maskToDigit(mask) {
  return 32 - Math.clz32(mask);
}

function bitCount(n) {
  let c = 0;
  let x = n;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

// Deterministischer PRNG (Mulberry32) für reproduzierbare Tages-Sudokus
export function createRng(seed) {
  let a = (seed == null ? (Math.random() * 0x100000000) : seed) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function computeCandidateMasks(grid) {
  const masks = new Int32Array(81);
  for (let i = 0; i < 81; i++) {
    if (grid[i] !== 0) {
      masks[i] = 0;
      continue;
    }
    let used = 0;
    const peers = PEERS[i];
    for (let k = 0; k < peers.length; k++) {
      const v = grid[peers[k]];
      if (v !== 0) used |= bit(v);
    }
    masks[i] = ALL_MASK & ~used;
  }
  return masks;
}

export function findConflicts(grid) {
  const conflicts = new Set();
  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    if (v === 0) continue;
    const peers = PEERS[i];
    for (let k = 0; k < peers.length; k++) {
      const p = peers[k];
      if (grid[p] === v) {
        conflicts.add(i);
        conflicts.add(p);
      }
    }
  }
  return conflicts;
}

function propagateNakedSingles(grid, masks) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const m = masks[i];
      if (m === 0) return false;
      if ((m & (m - 1)) === 0) {
        grid[i] = maskToDigit(m);
        masks[i] = 0;
        changed = true;
        const peers = PEERS[i];
        for (let k = 0; k < peers.length; k++) {
          const p = peers[k];
          if (grid[p] === 0 && (masks[p] & m)) {
            masks[p] &= ~m;
            if (masks[p] === 0) return false;
          }
        }
      }
    }
  }
  return true;
}

export function solveByLogic(puzzle, allowHiddenSingles = true) {
  const grid = puzzle.slice();
  const masks = computeCandidateMasks(grid);
  let usedHidden = false;

  while (true) {
    if (!propagateNakedSingles(grid, masks)) return { solved: false, usedHidden };
    if (grid.every((v) => v !== 0)) return { solved: true, usedHidden };
    if (!allowHiddenSingles) return { solved: false, usedHidden };

    let foundHidden = false;
    for (let u = 0; u < UNITS.length && !foundHidden; u++) {
      const unit = UNITS[u];
      for (let digit = 1; digit <= 9; digit++) {
        const b = bit(digit);
        if (unit.some((idx) => grid[idx] === digit)) continue;
        let pos = -1;
        let cnt = 0;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (grid[idx] === 0 && (masks[idx] & b)) {
            pos = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (cnt === 0) return { solved: false, usedHidden };
        if (cnt === 1) {
          grid[pos] = digit;
          masks[pos] = 0;
          const peers = PEERS[pos];
          for (let k = 0; k < peers.length; k++) {
            const p = peers[k];
            if (grid[p] === 0) {
              masks[p] &= ~b;
              if (masks[p] === 0) return { solved: false, usedHidden };
            }
          }
          foundHidden = true;
          usedHidden = true;
          break;
        }
      }
    }
    if (!foundHidden) return { solved: false, usedHidden };
  }
}

function logicStuckEmpties(puzzle) {
  const grid = puzzle.slice();
  const masks = computeCandidateMasks(grid);
  while (true) {
    if (!propagateNakedSingles(grid, masks)) return -1;
    let rem = 0;
    for (let i = 0; i < 81; i++) if (grid[i] === 0) rem++;
    if (rem === 0) return 0;

    let found = false;
    for (let u = 0; u < UNITS.length && !found; u++) {
      const unit = UNITS[u];
      for (let digit = 1; digit <= 9; digit++) {
        const b = bit(digit);
        if (unit.some((idx) => grid[idx] === digit)) continue;
        let pos = -1;
        let cnt = 0;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (grid[idx] === 0 && (masks[idx] & b)) {
            pos = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (cnt === 0) return -1;
        if (cnt === 1) {
          grid[pos] = digit;
          masks[pos] = 0;
          const peers = PEERS[pos];
          for (let k = 0; k < peers.length; k++) {
            const p = peers[k];
            if (grid[p] === 0) {
              masks[p] &= ~b;
              if (masks[p] === 0) return -1;
            }
          }
          found = true;
          break;
        }
      }
    }
    if (!found) return rem;
  }
}

export function solveGrid(puzzle, limit = 2, maxNodes = 250000) {
  const grid = puzzle.slice();
  const rowUsed = new Int32Array(9);
  const colUsed = new Int32Array(9);
  const boxUsed = new Int32Array(9);
  const empties = [];

  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    if (v !== 0) {
      if (v < 1 || v > 9) return { count: 0, solution: null, truncated: false };
      const bt = bit(v);
      if ((rowUsed[r] | colUsed[c] | boxUsed[b]) & bt) {
        return { count: 0, solution: null, truncated: false };
      }
      rowUsed[r] |= bt;
      colUsed[c] |= bt;
      boxUsed[b] |= bt;
    } else {
      empties.push(i);
    }
  }

  let found = 0;
  let firstSolution = null;
  let nodes = 0;
  let truncated = false;

  function backtrack() {
    if (found >= limit || truncated) return;
    nodes++;
    if (nodes > maxNodes) {
      truncated = true;
      return;
    }

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let k = 0; k < empties.length; k++) {
      const idx = empties[k];
      if (grid[idx] !== 0) continue;
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      const avail = ALL_MASK & ~(rowUsed[r] | colUsed[c] | boxUsed[b]);
      const cnt = bitCount(avail);
      if (cnt === 0) return;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = idx;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) {
      found++;
      if (!firstSolution) firstSolution = grid.slice();
      return;
    }

    const r = Math.floor(bestIdx / 9);
    const c = bestIdx % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    let m = bestMask;
    while (m) {
      const bt = m & -m;
      m &= m - 1;
      grid[bestIdx] = maskToDigit(bt);
      rowUsed[r] |= bt;
      colUsed[c] |= bt;
      boxUsed[b] |= bt;
      backtrack();
      grid[bestIdx] = 0;
      rowUsed[r] &= ~bt;
      colUsed[c] &= ~bt;
      boxUsed[b] &= ~bt;
      if (found >= limit || truncated) return;
    }
  }

  backtrack();
  return { count: found, solution: firstSolution, truncated };
}

export function countSolutions(puzzle, limit = 2) {
  return solveGrid(puzzle, limit).count;
}

export function generateFullSolution(rng) {
  const grid = new Array(81).fill(0);
  const rowUsed = new Int32Array(9);
  const colUsed = new Int32Array(9);
  const boxUsed = new Int32Array(9);

  function fill(pos) {
    if (pos === 81) return true;
    const r = Math.floor(pos / 9);
    const c = pos % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    const avail = ALL_MASK & ~(rowUsed[r] | colUsed[c] | boxUsed[b]);
    if (avail === 0) return false;
    const digits = [];
    for (let d = 1; d <= 9; d++) if (avail & bit(d)) digits.push(d);
    shuffle(digits, rng);
    for (const d of digits) {
      const bt = bit(d);
      grid[pos] = d;
      rowUsed[r] |= bt;
      colUsed[c] |= bt;
      boxUsed[b] |= bt;
      if (fill(pos + 1)) return true;
      grid[pos] = 0;
      rowUsed[r] &= ~bt;
      colUsed[c] &= ~bt;
      boxUsed[b] &= ~bt;
    }
    return false;
  }

  fill(0);
  return grid;
}

export function generatePuzzle(difficulty, seed = null) {
  const rng = createRng(seed);
  const orderBase = Array.from({ length: 81 }, (_, i) => i);

  if (difficulty >= 3) {
    let bestPair = null;
    let bestMeets = -1;
    let bestStuck = -1;
    let bestNegGivens = -81;

    for (let attempt = 0; attempt < 10; attempt++) {
      const solution = generateFullSolution(rng);
      const puzzle = solution.slice();
      const order = shuffle(orderBase.slice(), rng);
      let givens = 81;

      for (const idx of order) {
        if (givens <= 21) break;
        const backup = puzzle[idx];
        puzzle[idx] = 0;
        if (countSolutions(puzzle, 2) === 1) {
          givens--;
        } else {
          puzzle[idx] = backup;
        }
      }

      const stuck = logicStuckEmpties(puzzle);
      const meets = stuck >= 28 || givens < 23 ? 1 : 0;
      const negG = -givens;
      if (
        !bestPair ||
        meets > bestMeets ||
        (meets === bestMeets && (stuck > bestStuck || (stuck === bestStuck && negG > bestNegGivens)))
      ) {
        bestMeets = meets;
        bestStuck = stuck;
        bestNegGivens = negG;
        bestPair = { puzzle, solution };
      }
      if (stuck >= 28 && givens <= 25) return { puzzle, solution };
    }
    return bestPair;
  }

  const targetGivens = [40, 32, 28][difficulty] ?? 32;
  const maxAttempts = difficulty === 2 ? 12 : 4;
  let bestPair = null;
  let bestGivens = 81;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const solution = generateFullSolution(rng);
    const puzzle = solution.slice();
    const order = shuffle(orderBase.slice(), rng);
    let givens = 81;

    for (const idx of order) {
      if (givens <= targetGivens) break;
      const backup = puzzle[idx];
      puzzle[idx] = 0;

      let ok = false;
      if (difficulty === 0) ok = solveByLogic(puzzle, false).solved;
      else if (difficulty === 1) ok = solveByLogic(puzzle, true).solved;
      else ok = countSolutions(puzzle, 2) === 1;

      if (ok) givens--;
      else puzzle[idx] = backup;
    }

    const notSingles = difficulty === 2 ? !solveByLogic(puzzle, true).solved : false;
    const isExactHard = notSingles && logicStuckEmpties(puzzle) < 44 && givens >= 25;
    const rank = difficulty === 2 ? (isExactHard ? 2 : notSingles ? 1 : 0) : 0;
    if (
      !bestPair ||
      rank > bestPair.rank ||
      (rank === bestPair.rank && givens < bestGivens)
    ) {
      bestGivens = givens;
      bestPair = { puzzle, solution, rank };
    }

    if (difficulty === 2) {
      if (isExactHard && givens <= targetGivens + 3) {
        return { puzzle, solution };
      }
    } else if (difficulty === 1) {
      if (solveByLogic(puzzle, true).usedHidden && givens <= targetGivens + 3) {
        return { puzzle, solution };
      }
    } else if (givens <= targetGivens + 2) {
      return { puzzle, solution };
    }
  }
  return { puzzle: bestPair.puzzle, solution: bestPair.solution };
}

export function analyzePuzzle(puzzle, withSE = true) {
  const givenCount = puzzle.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0);
  const conflicts = findConflicts(puzzle);
  if (conflicts.size > 0) {
    return {
      valid: false,
      conflicts,
      solutionCount: 0,
      solution: null,
      difficultyLabel: "",
      difficultyIndex: 0,
      givenCount,
      seRating: null,
      seLabel: "",
    };
  }

  const { count, solution, truncated } = solveGrid(puzzle, 2);
  let difficultyLabel = "";
  let difficultyIndex = 0;
  let seRating = null;
  let seLabel = "";

  if (count === 1 && !truncated) {
    if (solveByLogic(puzzle, false).solved) {
      difficultyLabel = "Easy";
      difficultyIndex = 0;
    } else if (solveByLogic(puzzle, true).solved) {
      difficultyLabel = "Medium";
      difficultyIndex = 1;
    } else {
      const stuck = logicStuckEmpties(puzzle);
      if (stuck >= 44 || givenCount <= 24) {
        difficultyLabel = "Very Hard";
        difficultyIndex = 3;
      } else {
        difficultyLabel = "Hard";
        difficultyIndex = 2;
      }
    }
    if (withSE) {
      const se = ratePuzzleSE(puzzle, solution);
      seRating = se.rating;
      seLabel = `SE ${se.rating.toFixed(1)}`;
    }
  }

  return {
    valid: true,
    conflicts: new Set(),
    solutionCount: count,
    solution,
    difficultyLabel,
    difficultyIndex,
    givenCount,
    truncated,
    seRating,
    seLabel,
  };
}

// ======================================================================
// Schritt-für-Schritt-Logik (6 Techniken + 3-Stufen-Tipps + Schule)
// ======================================================================

function fmtCell(idx) {
  return `Z${Math.floor(idx / 9) + 1} S${(idx % 9) + 1}`;
}

function fmtElimCells(elims) {
  const uniq = [];
  for (const [idx] of elims) if (!uniq.includes(idx)) uniq.push(idx);
  const shown = uniq.slice(0, 3).map(fmtCell);
  return uniq.length > 3 ? `${shown.join(", ")} (+${uniq.length - 3})` : shown.join(", ");
}

function effectiveMasks(grid, excludedMasks = null) {
  const masks = computeCandidateMasks(grid);
  if (excludedMasks && excludedMasks.length === 81) {
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0) masks[i] &= ~excludedMasks[i];
    }
  }
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0 && masks[i] === 0) return null;
  }
  return masks;
}

function stepNakedSingle(grid, masks) {
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0) {
      const m = masks[i];
      if ((m & (m - 1)) === 0) {
        const digit = maskToDigit(m);
        const r = Math.floor(i / 9);
        const c = i % 9;
        const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
        return {
          index: i,
          digit,
          technique: "Naked Single",
          explanation: `${fmtCell(i)} = ${digit}: Einziger möglicher Kandidat in diesem Feld (Naked Single).`,
          focusCells: [i],
          eliminations: [],
          hintLevel1: `Tipp 1/3: In Zeile ${r + 1} (Block ${b + 1}) gibt es ein Feld mit nur einem Kandidaten (Naked Single).`,
          hintLevel2: `Tipp 2/3: Schau auf das markierte Feld ${fmtCell(i)} – welche einzige Zahl bleibt dort übrig?`,
          kind: "naked_single",
        };
      }
    }
  }
  return null;
}

function stepHiddenSingle(grid, masks) {
  const groups = [
    [ROWS, "Zeile", "Hidden Single (Zeile)"],
    [COLS, "Spalte", "Hidden Single (Spalte)"],
    [BOXES, "Block", "Hidden Single (3×3-Block)"],
  ];
  for (const [group, prefix, tech] of groups) {
    for (let uIdx = 0; uIdx < 9; uIdx++) {
      const unit = group[uIdx];
      for (let digit = 1; digit <= 9; digit++) {
        const b = bit(digit);
        if (unit.some((idx) => grid[idx] === digit)) continue;
        let pos = -1;
        let cnt = 0;
        for (const idx of unit) {
          if (grid[idx] === 0 && (masks[idx] & b)) {
            pos = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (cnt === 0) return null;
        if (cnt === 1) {
          return {
            index: pos,
            digit,
            technique: tech,
            explanation: `${fmtCell(pos)} = ${digit}: In ${prefix} ${uIdx + 1} passt die ${digit} nur hier (Hidden Single).`,
            focusCells: [pos],
            eliminations: [],
            hintLevel1: `Tipp 1/3: Suche einen Hidden Single in ${prefix} ${uIdx + 1} (für die Ziffer ${digit}).`,
            hintLevel2: `Tipp 2/3: Schau auf das markierte Feld ${fmtCell(pos)} – die ${digit} passt in ${prefix} ${uIdx + 1} nur noch hier!`,
            kind: "hidden_single",
          };
        }
      }
    }
  }
  return null;
}

function stepPointing(grid, masks) {
  for (let bIdx = 0; bIdx < 9; bIdx++) {
    const box = BOXES[bIdx];
    const boxSet = new Set(box);
    for (let digit = 1; digit <= 9; digit++) {
      const b = bit(digit);
      if (box.some((idx) => grid[idx] === digit)) continue;
      const cells = box.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
      if (cells.length < 2) continue;

      const rowsIn = new Set(cells.map((idx) => Math.floor(idx / 9)));
      if (rowsIn.size === 1) {
        const r = [...rowsIn][0];
        const elims = ROWS[r]
          .filter((idx) => !boxSet.has(idx) && grid[idx] === 0 && (masks[idx] & b))
          .map((idx) => [idx, digit]);
        if (elims.length) {
          const lbl = cells.length === 2 ? "Pointing Pair" : "Pointing Triple";
          return {
            index: -1,
            digit: 0,
            technique: `${lbl} (Block → Zeile)`,
            explanation: `Block-Ausschluss (${digit}): In Block ${bIdx + 1} nur in Zeile ${r + 1} → streiche ${digit} in ${fmtElimCells(elims)}.`,
            focusCells: cells,
            eliminations: elims,
            hintLevel1: `Tipp 1/3: Suche einen Block-Ausschluss in Block ${bIdx + 1} für die Ziffer ${digit}.`,
            hintLevel2: `Tipp 2/3: In den violetten Feldern liegt die ${digit} nur in Zeile ${r + 1} – wo darf sie außerhalb von Block ${bIdx + 1} rot gestrichen werden?`,
            kind: "pointing",
          };
        }
      }

      const colsIn = new Set(cells.map((idx) => idx % 9));
      if (colsIn.size === 1) {
        const c = [...colsIn][0];
        const elims = COLS[c]
          .filter((idx) => !boxSet.has(idx) && grid[idx] === 0 && (masks[idx] & b))
          .map((idx) => [idx, digit]);
        if (elims.length) {
          const lbl = cells.length === 2 ? "Pointing Pair" : "Pointing Triple";
          return {
            index: -1,
            digit: 0,
            technique: `${lbl} (Block → Spalte)`,
            explanation: `Block-Ausschluss (${digit}): In Block ${bIdx + 1} nur in Spalte ${c + 1} → streiche ${digit} in ${fmtElimCells(elims)}.`,
            focusCells: cells,
            eliminations: elims,
            hintLevel1: `Tipp 1/3: Suche einen Block-Ausschluss in Block ${bIdx + 1} für die Ziffer ${digit}.`,
            hintLevel2: `Tipp 2/3: In den violetten Feldern liegt die ${digit} nur in Spalte ${c + 1} – wo darf sie außerhalb von Block ${bIdx + 1} rot gestrichen werden?`,
            kind: "pointing",
          };
        }
      }
    }
  }
  return null;
}

function stepBoxLine(grid, masks) {
  for (const [group, name] of [
    [ROWS, "Zeile"],
    [COLS, "Spalte"],
  ]) {
    for (let lIdx = 0; lIdx < 9; lIdx++) {
      const line = group[lIdx];
      const lineSet = new Set(line);
      for (let digit = 1; digit <= 9; digit++) {
        const b = bit(digit);
        if (line.some((idx) => grid[idx] === digit)) continue;
        const cells = line.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
        if (cells.length < 2) continue;
        const boxesIn = new Set(
          cells.map((idx) => Math.floor(Math.floor(idx / 9) / 3) * 3 + Math.floor((idx % 9) / 3))
        );
        if (boxesIn.size === 1) {
          const bIdx = [...boxesIn][0];
          const elims = BOXES[bIdx]
            .filter((idx) => !lineSet.has(idx) && grid[idx] === 0 && (masks[idx] & b))
            .map((idx) => [idx, digit]);
          if (elims.length) {
            return {
              index: -1,
              digit: 0,
              technique: `Box-Line-Ausschluss (${name} → Block)`,
              explanation: `${name}n-Ausschluss (${digit}): In ${name} ${lIdx + 1} nur in Block ${bIdx + 1} → streiche ${digit} in ${fmtElimCells(elims)}.`,
              focusCells: cells,
              eliminations: elims,
              hintLevel1: `Tipp 1/3: Suche einen ${name}n-Ausschluss in ${name} ${lIdx + 1} für die Ziffer ${digit}.`,
              hintLevel2: `Tipp 2/3: In den violetten Feldern liegt die ${digit} nur in Block ${bIdx + 1} – wo im Rest von Block ${bIdx + 1} kannst du sie rot streichen?`,
              kind: "boxline",
            };
          }
        }
      }
    }
  }
  return null;
}

function namedUnits() {
  return [
    ...ROWS.map((u, i) => [`Zeile ${i + 1}`, u]),
    ...COLS.map((u, i) => [`Spalte ${i + 1}`, u]),
    ...BOXES.map((u, i) => [`Block ${i + 1}`, u]),
  ];
}

function stepNakedPair(grid, masks) {
  for (const [unitName, unit] of namedUnits()) {
    const byMask = new Map();
    for (const idx of unit) {
      if (grid[idx] === 0 && bitCount(masks[idx]) === 2) {
        const list = byMask.get(masks[idx]) || [];
        list.push(idx);
        byMask.set(masks[idx], list);
      }
    }
    for (const [pairMask, pairCells] of byMask.entries()) {
      if (pairCells.length !== 2) continue;
      const digits = [];
      for (let d = 1; d <= 9; d++) if (pairMask & bit(d)) digits.push(d);
      const [d1, d2] = digits;
      const elims = [];
      for (const idx of unit) {
        if (pairCells.includes(idx) || grid[idx] !== 0) continue;
        if (masks[idx] & bit(d1)) elims.push([idx, d1]);
        if (masks[idx] & bit(d2)) elims.push([idx, d2]);
      }
      if (elims.length) {
        return {
          index: -1,
          digit: 0,
          technique: `Naked Pair (${unitName})`,
          explanation: `Nacktes Paar {${d1}, ${d2}} in ${unitName} (${fmtCell(pairCells[0])}, ${fmtCell(pairCells[1])}) → streiche ${d1}/${d2} in ${fmtElimCells(elims)}.`,
          focusCells: pairCells.slice(),
          eliminations: elims,
          hintLevel1: `Tipp 1/3: Suche ein Nacktes Paar in ${unitName}.`,
          hintLevel2: `Tipp 2/3: Die violetten Felder bilden das Paar {${d1}, ${d2}} – streiche ${d1} und ${d2} in den übrigen Feldern von ${unitName} rot durch.`,
          kind: "naked_pair",
        };
      }
    }
  }
  return null;
}

function stepHiddenPair(grid, masks) {
  for (const [unitName, unit] of namedUnits()) {
    const posMap = new Map();
    for (let d = 1; d <= 9; d++) {
      const b = bit(d);
      if (unit.some((idx) => grid[idx] === d)) continue;
      const pts = unit.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
      if (pts.length === 2) posMap.set(d, pts);
    }
    const ds = [...posMap.keys()].sort((a, b) => a - b);
    for (let ia = 0; ia < ds.length; ia++) {
      for (let ib = ia + 1; ib < ds.length; ib++) {
        const d1 = ds[ia];
        const d2 = ds[ib];
        const p1 = posMap.get(d1);
        const p2 = posMap.get(d2);
        if (p1[0] !== p2[0] || p1[1] !== p2[1]) continue;
        const [c1, c2] = p1;
        const pairMask = bit(d1) | bit(d2);
        const elims = [];
        for (const idx of [c1, c2]) {
          const extra = masks[idx] & ~pairMask;
          for (let d = 1; d <= 9; d++) if (extra & bit(d)) elims.push([idx, d]);
        }
        if (elims.length) {
          return {
            index: -1,
            digit: 0,
            technique: `Hidden Pair (${unitName})`,
            explanation: `Verstecktes Paar {${d1}, ${d2}} in ${unitName} (${fmtCell(c1)}, ${fmtCell(c2)}) → andere Kandidaten dort gestrichen.`,
            focusCells: [c1, c2],
            eliminations: elims,
            hintLevel1: `Tipp 1/3: Suche ein Verstecktes Paar ({${d1}, ${d2}}) in ${unitName}.`,
            hintLevel2: `Tipp 2/3: In ${unitName} passen ${d1} und ${d2} nur in die violetten Felder – streiche alle anderen Kandidaten dort rot durch.`,
            kind: "hidden_pair",
          };
        }
      }
    }
  }
  return null;
}

function stepFallback(grid, masks, targetSolution = null) {
  let sol = targetSolution;
  if (!sol || sol.length !== 81 || grid.some((v, i) => v !== 0 && v !== sol[i])) {
    const res = solveGrid(grid, 1);
    if (res.count === 0 || !res.solution) return null;
    sol = res.solution;
  }
  let bestIdx = -1;
  let bestCnt = 10;
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0) {
      const c = bitCount(masks[i]);
      if (c < bestCnt) {
        bestCnt = c;
        bestIdx = i;
        if (c <= 2) break;
      }
    }
  }
  if (bestIdx < 0) return null;
  const digit = sol[bestIdx];
  const cands = [];
  for (let d = 1; d <= 9; d++) if (masks[bestIdx] & bit(d)) cands.push(d);
  return {
    index: bestIdx,
    digit,
    technique: "Ausschluss / Backtracking",
    explanation: `${fmtCell(bestIdx)} = ${digit}: Fortgeschrittener Ausschluss (Kandidaten: ${cands.join(", ")}).`,
    focusCells: [bestIdx],
    eliminations: [],
    hintLevel1: `Tipp 1/3: Hier ist eine Widerspruchs-Probe an einem 2-Kandidaten-Feld nötig (z. B. ${fmtCell(bestIdx)}).`,
    hintLevel2: `Tipp 2/3: Prüfe in ${fmtCell(bestIdx)} die Kandidaten (${cands.join(", ")}) – einer führt in eine Sackgasse.`,
    kind: "fallback",
  };
}

export function findStepOfKind(grid, kind, targetSolution = null, excludedMasks = null) {
  if (findConflicts(grid).size > 0 || grid.every((v) => v !== 0)) return null;
  const masks = effectiveMasks(grid, excludedMasks);
  if (!masks) return null;
  const map = {
    naked_single: stepNakedSingle,
    hidden_single: stepHiddenSingle,
    pointing: stepPointing,
    boxline: stepBoxLine,
    naked_pair: stepNakedPair,
    hidden_pair: stepHiddenPair,
    naked_triple_quad: stepNakedTripleQuad,
    hidden_triple_quad: stepHiddenTripleQuad,
    x_wing: stepXWing,
    swordfish_jellyfish: stepSwordfishJellyfish,
    xy_wing: stepXYWing,
    xyz_wing: stepXYZWing,
    w_wing: stepWWing,
    unique_rect: stepUniqueRectangle,
    simple_coloring: stepSimpleColoring,
    skyscraper_kite: stepSkyscraperKite,
    aic: stepAIC,
    forcing_chain: stepForcingChain,
  };
  if (map[kind]) return map[kind](grid, masks);
  return findNextStep(grid, targetSolution, excludedMasks);
}

export function findNextStep(grid, targetSolution = null, excludedMasks = null) {
  if (findConflicts(grid).size > 0 || grid.every((v) => v !== 0)) return null;
  const masks = effectiveMasks(grid, excludedMasks);
  if (!masks) return null;
  const chain = [
    stepNakedSingle,
    stepHiddenSingle,
    stepPointing,
    stepBoxLine,
    stepNakedPair,
    stepHiddenPair,
    stepNakedTripleQuad,
    stepHiddenTripleQuad,
    stepXWing,
    stepSkyscraperKite,
    stepSimpleColoring,
    stepXYWing,
    stepXYZWing,
    stepWWing,
    stepUniqueRectangle,
    stepSwordfishJellyfish,
    stepAIC,
    stepForcingChain,
  ];
  for (const fn of chain) {
    const st = fn(grid, masks);
    if (st) return st;
  }
  return stepFallback(grid, masks, targetSolution);
}

export const SCHOOL_LESSONS = [
  {
    id: "naked_single",
    shortName: "Naked Single",
    title: "1. Naked Single (Einziger Kandidat)",
    taskPrompt: "Finde ein Feld mit nur einem möglichen Kandidaten und trage die Zahl ein.",
    ruleText:
      "Wenn in einem leeren Feld durch Zeile, Spalte und 3×3-Block bereits 8 der 9 Ziffern ausgeschlossen sind, bleibt genau eine Ziffer übrig – sie muss in dieses Feld.",
    isElimination: false,
  },
  {
    id: "hidden_single",
    shortName: "Hidden Single",
    title: "2. Hidden Single (Versteckter Einzelgänger)",
    taskPrompt: "Finde eine Ziffer, die in einer Zeile, Spalte oder Box nur einmal passt.",
    ruleText:
      "Ein Feld hat zwar mehrere Kandidaten, aber für eine bestimmte Ziffer gibt es in derselben Zeile, Spalte oder demselben 3×3-Block keinen anderen möglichen Platz mehr.",
    isElimination: false,
  },
  {
    id: "pointing",
    shortName: "Pointing Pair",
    title: "3. Pointing Pair / Triple (Block-Ausschluss)",
    taskPrompt: "Finde einen Block-Ausschluss und streiche den Kandidaten außerhalb rot durch.",
    ruleText:
      "Kommt ein Kandidat innerhalb eines 3×3-Blocks ausschließlich in einer einzigen Zeile (oder Spalte) vor, muss er dort liegen → in derselben Zeile/Spalte außerhalb dieses Blocks darf er rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "boxline",
    shortName: "Box-Line",
    title: "4. Box-Line-Ausschluss (Zeile/Spalte → Block)",
    taskPrompt: "Finde einen Zeilen-/Spalten-Ausschluss und streiche den Kandidaten im Block rot.",
    ruleText:
      "Kommt eine Ziffer in einer Zeile (oder Spalte) ausschließlich innerhalb eines einzigen 3×3-Blocks vor, darf sie in allen übrigen Feldern dieses Blocks rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "naked_pair",
    shortName: "Naked Pair",
    title: "5. Naked Pair (Nacktes Paar)",
    taskPrompt: "Finde ein Nacktes Paar und streiche dessen zwei Ziffern in der übrigen Einheit.",
    ruleText:
      "Haben zwei leere Felder derselben Zeile, Spalte oder Box exakt dieselben zwei Kandidaten (z. B. {2, 7}), müssen diese beiden Ziffern dort stehen → in allen anderen Feldern derselben Einheit dürfen sie rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "hidden_pair",
    shortName: "Hidden Pair",
    title: "6. Hidden Pair (Verstecktes Paar)",
    taskPrompt: "Finde ein Verstecktes Paar und streiche die übrigen Kandidaten in beiden Feldern.",
    ruleText:
      "Kommen zwei Ziffern in einer Einheit nur noch in denselben zwei Feldern vor, gehören genau diese beiden Ziffern dorthin → alle anderen Kandidaten in diesen beiden Feldern dürfen rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "naked_triple_quad",
    shortName: "Naked Triple/Quad",
    title: "7. Naked Triple & Quad (Nacktes 3er/4er)",
    taskPrompt: "Finde 3 (oder 4) Felder einer Einheit mit zusammen genau 3 (oder 4) Kandidaten.",
    ruleText:
      "Teilen sich 3 Felder (Tripel) bzw. 4 Felder (Quadrupel) in derselben Zeile, Spalte oder Box insgesamt genau 3 bzw. 4 verschiedene Kandidaten, müssen diese Ziffern dort sitzen → in allen anderen Feldern derselben Einheit werden sie rot gestrichen.",
    isElimination: true,
  },
  {
    id: "hidden_triple_quad",
    shortName: "Hidden Triple/Quad",
    title: "8. Hidden Triple & Quad (Verstecktes 3er/4er)",
    taskPrompt: "Finde 3 (oder 4) Ziffern, die in einer Einheit nur in denselben 3 (oder 4) Feldern vorkommen.",
    ruleText:
      "Passen 3 (oder 4) bestimmte Ziffern in einer Einheit ausschließlich in dieselben 3 (oder 4) Felder, gehören genau diese Ziffern dorthin → alle übrigen Kandidaten in diesen Feldern dürfen rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "x_wing",
    shortName: "X-Wing",
    title: "9. X-Wing (2×2-Fisch)",
    taskPrompt: "Finde eine Ziffer, die in zwei Zeilen auf denselben zwei Spalten sitzt (oder umgekehrt).",
    ruleText:
      "Kommt eine Ziffer in zwei Zeilen ausschließlich in denselben zwei Spalten vor, bilden diese 4 Felder ein Rechteck (X-Wing). Die Ziffer muss dort auf den Diagonalen sitzen → in allen anderen Zeilen dieser beiden Spalten wird sie rot gestrichen (gilt analog für 2 Spalten → Zeilen).",
    isElimination: true,
  },
  {
    id: "swordfish_jellyfish",
    shortName: "Sword-/Jellyfish",
    title: "10. Swordfish & Jellyfish (3×3 / 4×4-Fisch)",
    taskPrompt: "Finde 3 (Swordfish) oder 4 (Jellyfish) Zeilen, deren Kandidaten auf genau 3 bzw. 4 Spalten liegen.",
    ruleText:
      "Die Verallgemeinerung des X-Wing: Liegt eine Ziffer in 3 Zeilen (Swordfish) bzw. 4 Zeilen (Jellyfish) ausschließlich in zusammen 3 bzw. 4 Spalten, sind diese Spalten für die Ziffer reserviert → außerhalb dieser Zeilen darf sie dort rot gestrichen werden.",
    isElimination: true,
  },
  {
    id: "xy_wing",
    shortName: "XY-Wing",
    title: "11. XY-Wing (Y-Wing)",
    taskPrompt: "Finde ein Angelpunkt-Feld {A,B} mit zwei Flügeln {A,C} und {B,C} → streiche C.",
    ruleText:
      "Ein Angelpunkt {A, B} sieht zwei 2-Kandidaten-Flügel {A, C} und {B, C}. Egal ob der Angelpunkt A oder B ist – einer der beiden Flügel muss C sein! Daher darf C in jedem Feld gestrichen werden, das beide Flügel sieht.",
    isElimination: true,
  },
  {
    id: "xyz_wing",
    shortName: "XYZ-Wing",
    title: "12. XYZ-Wing",
    taskPrompt: "Finde einen 3-Kandidaten-Angelpunkt {A,B,C} mit Flügeln {A,C} & {B,C} → streiche C.",
    ruleText:
      "Wie der XY-Wing, aber der Angelpunkt enthält alle drei Kandidaten {A, B, C}. Mindestens eines der drei Felder (Angelpunkt oder einer der beiden Flügel) muss C sein → jedes Feld, das alle drei sieht, verliert Kandidat C.",
    isElimination: true,
  },
  {
    id: "w_wing",
    shortName: "W-Wing",
    title: "13. W-Wing",
    taskPrompt: "Finde zwei gleiche Paare {A,B}, verbunden über einen starken Link für A → streiche B.",
    ruleText:
      "Zwei Felder mit exakt denselben zwei Kandidaten {A, B} sind über einen starken Link (einziges Paar) der Ziffer A verbunden. Deshalb können nicht beide Felder A sein – mindestens eines muss B sein → jedes Feld, das beide {A,B}-Felder sieht, verliert B.",
    isElimination: true,
  },
  {
    id: "unique_rect",
    shortName: "Unique Rectangle",
    title: "14. Unique Rectangle (Eindeutiges Rechteck)",
    taskPrompt: "Vermeide das tödliche 4-Ecken-Rechteck {A,B} in genau zwei 3×3-Blöcken.",
    ruleText:
      "Da jedes gültige Sudoku nur eine einzige Lösung hat, dürfen 4 Eckfelder in genau zwei Blöcken niemals nur das austauschbare Paar {A, B} bilden. Enthält eine 4. Ecke noch weitere Kandidaten (Typ 1), müssen A und B dort gestrichen werden (Typ 2/4 nutzen Zusatzkandidaten oder gebundene Ziffern im Dach).",
    isElimination: true,
  },
  {
    id: "simple_coloring",
    shortName: "Simple Coloring",
    title: "15. Simple Coloring (Einfaches Färben)",
    taskPrompt: "Färbe starke Paare einer Ziffer abwechselnd in 2 Farben (Farbfalle oder Widerspruch).",
    ruleText:
      "Verbindet man alle 2er-Paare (starke Links) einer Ziffer abwechselnd in zwei Farben, gilt: (1) Sieht ein ungefärbtes Feld beide Farben, ist die Ziffer dort unmöglich (Farbfalle). (2) Sehen sich zwei gleichfarbige Felder, ist diese gesamte Farbe falsch (Widerspruch).",
    isElimination: true,
  },
  {
    id: "skyscraper_kite",
    shortName: "Skyscraper / Kite",
    title: "16. Skyscraper & 2-String Kite",
    taskPrompt: "Finde zwei starke Paare derselben Ziffer (Skyscraper oder 2-String Kite) → streiche im Schnittpunkt.",
    ruleText:
      "Beim Skyscraper teilen sich zwei Zeilen-Paare (oder Spalten-Paare) eine Basis-Linie; beim 2-String Kite treffen sich ein Zeilen- und ein Spalten-Paar in einem 3×3-Block. Mindestens eines der beiden freien Enden muss die Ziffer sein → gemeinsame Nachbarn beider Enden verlieren sie.",
    isElimination: true,
  },
  {
    id: "aic",
    shortName: "AIC (Ketten)",
    title: "17. AIC (Alternating Inference Chains)",
    taskPrompt: "Nutze abwechselnde starke und schwache Links zwischen Kandidaten (Start & Ende stark).",
    ruleText:
      "Eine AIC verbindet Kandidaten abwechselnd über starke Links (genau 2 Möglichkeiten) und schwache Links (dürfen nicht beide wahr sein) – Beginn und Ende sind stark. Mindestens einer der beiden Endknoten muss wahr sein → gemeinsame Konfliktkandidaten beider Enden werden rot gestrichen.",
    isElimination: true,
  },
  {
    id: "forcing_chain",
    shortName: "Forcing Chain",
    title: "18. Forcing Chains (Erzwingungsketten)",
    taskPrompt: "Prüfe alle Kandidaten-Zweige eines Feldes: gemeinsames Ergebnis oder Widerspruch gewinnt.",
    ruleText:
      "Geht man für jeden Kandidaten eines 2- oder 3-Kandidaten-Feldes die logischen Folgen durch, gilt: Führt ein Zweig zum Widerspruch, ist dieser Kandidat falsch. Erzwingen alle Zweige dieselbe Zahl oder dieselbe Streichung, ist dieses Ergebnis garantiert wahr.",
    isElimination: true,
  },
  {
    id: "mixed",
    shortName: "Gemischt",
    title: "19. Freies Training (alle Techniken)",
    taskPrompt: "Löse Schritt für Schritt – „Nächster Schritt“ nutzt alle 18 Logik-Strategien.",
    ruleText:
      "Trainiere an einem kompletten, eindeutig lösbaren Sudoku ohne Zeitdruck und ohne 5-Leben-Verlust. Nutze den ✎ Stift zum roten Streichen von Kandidaten und „Nächster Schritt“ für logische Erklärungen.",
    isElimination: false,
  },
];

export function generateSchoolExercise(lessonId, difficulty = -1, seed = null) {
  const rng = createRng(seed);
  const nextSeed = () => Math.floor(rng() * 0x3fffffff);
  const explicit = difficulty != null && difficulty >= 0 && difficulty <= 3;

  // Für alle 12 fortgeschrittenen Strategien: erst ggf. leichtes Live-Matching, dann sofort permuted Master-Seed!
  if (STRATEGY_SEEDS[lessonId]) {
    if (explicit && difficulty <= 1 && ["naked_triple_quad", "hidden_triple_quad"].includes(lessonId)) {
      for (let i = 0; i < 12; i++) {
        const { puzzle, solution } = generatePuzzle(difficulty, nextSeed());
        const st = findStepOfKind(puzzle, lessonId, solution);
        if (st) return { lessonId, puzzle, solution, targetStep: st };
      }
    }
    const bucket = STRATEGY_SEEDS[lessonId];
    const pool =
      explicit && difficulty === 3
        ? bucket.veryHard
        : explicit && difficulty === 2
        ? bucket.hard
        : [...bucket.hard, ...bucket.veryHard];
    const chosenStr = pool[Math.floor(rng() * pool.length)];
    const puzzle = permutePuzzleString(chosenStr, rng);
    const solved = solveGrid(puzzle, 1);
    const solution = solved.solution || puzzle.slice();
    const st = findStepOfKind(puzzle, lessonId, solution) || findNextStep(puzzle, solution);
    return { lessonId, puzzle, solution, targetStep: st };
  }

  if (lessonId === "mixed") {
    const diff = explicit ? difficulty : [1, 2, 3][Math.floor(rng() * 3)];
    const { puzzle, solution } = generatePuzzle(diff, nextSeed());
    const st = findNextStep(puzzle, solution);
    return { lessonId, puzzle, solution, targetStep: st };
  }

  if (lessonId === "naked_single") {
    const diff = explicit ? difficulty : 0;
    let fallback = null;
    for (let i = 0; i < 16; i++) {
      const { puzzle, solution } = generatePuzzle(diff, nextSeed());
      const st = findStepOfKind(puzzle, "naked_single", solution);
      if (st) return { lessonId, puzzle, solution, targetStep: st };
      const g = puzzle.slice();
      for (let k = 0; k < 4; k++) {
        const hs = findStepOfKind(g, "hidden_single", solution);
        if (!hs) break;
        g[hs.index] = hs.digit;
        const ns = findStepOfKind(g, "naked_single", solution);
        if (ns) {
          fallback = { lessonId, puzzle: g, solution, targetStep: ns };
          break;
        }
      }
      if (fallback && i >= 6) return fallback;
    }
    if (fallback) return fallback;
  }

  if (lessonId === "hidden_single") {
    const diff = explicit ? difficulty : 1;
    let fallback = null;
    for (let i = 0; i < 18; i++) {
      const { puzzle, solution } = generatePuzzle(diff, nextSeed());
      // Erst direkt am Startbrett prüfen (erhält gewählten Schwierigkeitsgrad!)
      const hsDirect = findStepOfKind(puzzle, "hidden_single", solution);
      if (hsDirect) {
        if (explicit) return { lessonId, puzzle, solution, targetStep: hsDirect };
        if (!fallback) fallback = { lessonId, puzzle, solution, targetStep: hsDirect };
      }
      if (!explicit || diff <= 1) {
        const g = puzzle.slice();
        while (true) {
          const ns = findStepOfKind(g, "naked_single", solution);
          if (ns) {
            g[ns.index] = ns.digit;
            continue;
          }
          const hs = findStepOfKind(g, "hidden_single", solution);
          if (hs) return { lessonId, puzzle: g, solution, targetStep: hs };
          break;
        }
      }
    }
    if (fallback) return fallback;
  }

  if (["pointing", "boxline", "naked_pair", "hidden_pair"].includes(lessonId)) {
    const diffsToTry = explicit
      ? [difficulty, ...[1, 2, 3].filter((d) => d > difficulty)]
      : [3];
    for (const dTry of diffsToTry) {
      let bestAfterSingles = null;
      const attempts = dTry === difficulty ? 22 : 16;
      for (let i = 0; i < attempts; i++) {
        const { puzzle, solution } = generatePuzzle(dTry, nextSeed());
        // 1. Direkt am ungekürzten Brett prüfen (behält exakte Schwierigkeitsstufe!)
        const direct = findStepOfKind(puzzle, lessonId, solution);
        if (direct && (explicit || dTry >= 2)) {
          return { lessonId, puzzle, solution, targetStep: direct };
        }
        // 2. Falls nicht direkt sichtbar, Singles vorschalten
        const g = puzzle.slice();
        while (true) {
          const ns = findStepOfKind(g, "naked_single", solution);
          if (ns) {
            g[ns.index] = ns.digit;
            continue;
          }
          const hs = findStepOfKind(g, "hidden_single", solution);
          if (hs) {
            g[hs.index] = hs.digit;
            continue;
          }
          break;
        }
        if (!g.includes(0)) continue;
        const target = findStepOfKind(g, lessonId, solution);
        if (target) {
          if (!explicit) return { lessonId, puzzle: g, solution, targetStep: target };
          const a = analyzePuzzle(g);
          if (a.difficultyIndex === dTry) {
            return { lessonId, puzzle: g, solution, targetStep: target };
          }
          if (!bestAfterSingles) bestAfterSingles = { lessonId, puzzle: g, solution, targetStep: target };
        }
      }
      if (bestAfterSingles) return bestAfterSingles;
    }
  }

  const diff = explicit ? difficulty : [1, 2, 3][Math.floor(rng() * 3)];
  const { puzzle, solution } = generatePuzzle(diff, nextSeed());
  const st = findNextStep(puzzle, solution);
  return { lessonId, puzzle, solution, targetStep: st };
}

export function dailySeedForDate(dateStr, difficulty) {
  // dateStr: YYYY-MM-DD
  const ymd = parseInt(dateStr.replace(/-/g, ""), 10) || 20260101;
  return ymd * 10 + difficulty;
}

// ======================================================================
// Sudoku Explainer (SE) Bewertung (1.0 .. 9.0) mit Cache
// ======================================================================
const _seCache = new Map();

function seScoreForStep(step) {
  const t = step.technique || "";
  switch (step.kind) {
    case "pointing": return 2.6;
    case "boxline": return 2.8;
    case "naked_pair": return 3.0;
    case "x_wing": return 3.2;
    case "hidden_pair": return 3.4;
    case "naked_triple_quad": return t.includes("Quad") ? 5.0 : 3.6;
    case "swordfish_jellyfish": return t.includes("Jellyfish") ? 5.2 : 3.8;
    case "hidden_triple_quad": return t.includes("Quad") ? 5.4 : 4.0;
    case "skyscraper_kite": return t.includes("Kite") ? 4.1 : 4.0;
    case "xy_wing": return 4.2;
    case "simple_coloring": return t.includes("Widerspruch") ? 4.5 : 4.2;
    case "xyz_wing": return 4.4;
    case "w_wing": return 4.4;
    case "unique_rect": return t.includes("Typ 1") ? 4.5 : 4.6;
    case "aic": return t.includes("3") ? 6.6 : t.includes("5") ? 7.0 : 7.2;
    case "forcing_chain": return t.includes("Widerspruch") ? 8.0 : 7.5;
    default: return 9.0;
  }
}

export function ratePuzzleSE(puzzle, knownSolution = null) {
  const key = puzzle.join("");
  if (_seCache.has(key)) return _seCache.get(key);

  const g = puzzle.slice();
  const excl = new Int32Array(81);
  let maxSE = 1.0;
  let hardest = "Full House";

  const record = (score, tech) => {
    if (score > maxSE) {
      maxSE = score;
      hardest = tech;
    }
  };

  // Hilfsfunktionen in exakter SE-Reihenfolge (1.0 -> 1.2 -> 1.5 -> 2.3)
  const tryFullHouse = (masks) => {
    for (const unit of UNITS) {
      let emptyIdx = -1;
      let cnt = 0;
      for (let k = 0; k < 9; k++) {
        if (g[unit[k]] === 0) {
          emptyIdx = unit[k];
          cnt++;
          if (cnt > 1) break;
        }
      }
      if (cnt === 1 && masks[emptyIdx] && (masks[emptyIdx] & (masks[emptyIdx] - 1)) === 0) {
        g[emptyIdx] = maskToDigit(masks[emptyIdx]);
        excl[emptyIdx] = 0;
        record(1.0, "Full House");
        return true;
      }
    }
    return false;
  };

  const tryHiddenSingleGroup = (group, score, label, masks) => {
    for (const unit of group) {
      for (let d = 1; d <= 9; d++) {
        const b = bit(d);
        let placed = false;
        let pos = -1;
        let cnt = 0;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (g[idx] === d) {
            placed = true;
            break;
          }
          if (g[idx] === 0 && (masks[idx] & b)) {
            pos = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (!placed && cnt === 1) {
          g[pos] = d;
          excl[pos] = 0;
          record(score, label);
          return true;
        }
      }
    }
    return false;
  };

  const tryNakedSingle = (masks) => {
    for (let i = 0; i < 81; i++) {
      if (g[i] === 0 && masks[i] && (masks[i] & (masks[i] - 1)) === 0) {
        g[i] = maskToDigit(masks[i]);
        excl[i] = 0;
        record(2.3, "Naked Single");
        return true;
      }
    }
    return false;
  };

  const advChain = [
    stepPointing,
    stepBoxLine,
    stepNakedPair,
    stepXWing,
    stepHiddenPair,
    stepNakedTripleQuad,
    stepSwordfishJellyfish,
    stepHiddenTripleQuad,
    stepSkyscraperKite,
    stepXYWing,
    stepSimpleColoring,
    stepXYZWing,
    stepWWing,
    stepUniqueRectangle,
    stepAIC,
    stepForcingChain,
  ];

  let sol = knownSolution;
  let guard = 0;
  while (g.includes(0) && guard < 350) {
    guard++;
    const masks = effectiveMasks(g, excl);
    if (!masks) {
      record(9.0, "Backtracking");
      break;
    }
    if (tryFullHouse(masks)) continue;
    if (tryHiddenSingleGroup(BOXES, 1.2, "Hidden Single (Block)", masks)) continue;
    if (tryHiddenSingleGroup(ROWS, 1.5, "Hidden Single (Zeile)", masks)) continue;
    if (tryHiddenSingleGroup(COLS, 1.5, "Hidden Single (Spalte)", masks)) continue;
    if (tryNakedSingle(masks)) continue;

    let progressed = false;
    for (const fn of advChain) {
      const st = fn(g, masks);
      if (st) {
        record(seScoreForStep(st), st.technique);
        if (st.eliminations && st.eliminations.length > 0) {
          for (const [ci, d] of st.eliminations) excl[ci] |= bit(d);
        } else if (st.index >= 0 && st.digit > 0) {
          g[st.index] = st.digit;
          excl[st.index] = 0;
        }
        progressed = true;
        break;
      }
    }
    if (!progressed) {
      if (!sol) sol = solveGrid(g, 1).solution;
      if (!sol) break;
      const fb = stepFallback(g, masks, sol);
      if (!fb) break;
      record(9.0, "Backtracking / Extrem");
      g[fb.index] = fb.digit;
      excl[fb.index] = 0;
    }
  }

  const result = { rating: Math.round(maxSE * 10) / 10, hardest };
  if (_seCache.size >= 200) _seCache.delete(_seCache.keys().next().value);
  _seCache.set(key, result);
  return result;
}
