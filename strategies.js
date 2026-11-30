// Fortgeschrittene menschliche Sudoku-Strategien (Triples/Quads, Fish, Wings, UR, Coloring, Skyscraper/Kite, AIC, Forcing Chains)

function bit(digit) {
  return 1 << (digit - 1);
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

function digitsFromMask(mask) {
  const out = [];
  for (let d = 1; d <= 9; d++) if (mask & bit(d)) out.push(d);
  return out;
}

function fmtCell(idx) {
  return `Z${Math.floor(idx / 9) + 1} S${(idx % 9) + 1}`;
}

function fmtElimCells(elims) {
  const uniq = [];
  for (const [idx] of elims) if (!uniq.includes(idx)) uniq.push(idx);
  const shown = uniq.slice(0, 3).map(fmtCell);
  return uniq.length > 3 ? `${shown.join(", ")} (+${uniq.length - 3})` : shown.join(", ");
}

function boxOf(idx) {
  return Math.floor(Math.floor(idx / 9) / 3) * 3 + Math.floor((idx % 9) / 3);
}

function combinations(arr, k) {
  const res = [];
  const cur = [];
  function rec(start) {
    if (cur.length === k) {
      res.push(cur.slice());
      return;
    }
    for (let i = start; i <= arr.length - (k - cur.length); i++) {
      cur.push(arr[i]);
      rec(i + 1);
      cur.pop();
    }
  }
  if (arr.length >= k) rec(0);
  return res;
}

const ROWS = Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c));
const COLS = Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c));
const BOXES = Array.from({ length: 9 }, (_, b) => {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const arr = [];
  for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) arr.push((br + dr) * 9 + (bc + dc));
  return arr;
});
const UNITS = [...ROWS, ...COLS, ...BOXES];
const PEERS = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
  const s = new Set([...ROWS[r], ...COLS[c], ...BOXES[b]]);
  s.delete(i);
  return Array.from(s).sort((a, b2) => a - b2);
});
const PEER_SETS = PEERS.map((arr) => new Set(arr));

function isPeer(a, b) {
  return a !== b && PEER_SETS[a].has(b);
}

function namedUnits() {
  const out = [];
  for (let i = 0; i < 9; i++) out.push([`Zeile ${i + 1}`, ROWS[i]]);
  for (let i = 0; i < 9; i++) out.push([`Spalte ${i + 1}`, COLS[i]]);
  for (let i = 0; i < 9; i++) out.push([`Block ${i + 1}`, BOXES[i]]);
  return out;
}

// ======================================================================
// 7. Naked Triple & Naked Quad
// ======================================================================
export function stepNakedTripleQuad(grid, masks) {
  for (const size of [3, 4]) {
    const label = size === 3 ? "Naked Triple" : "Naked Quad";
    const deName = size === 3 ? "Nacktes Tripel" : "Nacktes Quadrupel";
    for (const [unitName, unit] of namedUnits()) {
      const cands = unit.filter((idx) => {
        if (grid[idx] !== 0) return false;
        const bc = bitCount(masks[idx]);
        return bc >= 2 && bc <= size;
      });
      if (cands.length < size) continue;
      for (const combo of combinations(cands, size)) {
        let union = 0;
        for (const idx of combo) union |= masks[idx];
        if (bitCount(union) !== size) continue;
        const comboSet = new Set(combo);
        const elims = [];
        for (const idx of unit) {
          if (grid[idx] !== 0 || comboSet.has(idx)) continue;
          const overlap = masks[idx] & union;
          if (overlap) {
            for (const d of digitsFromMask(overlap)) elims.push([idx, d]);
          }
        }
        if (elims.length > 0) {
          const ds = digitsFromMask(union).join(", ");
          return {
            index: -1,
            digit: 0,
            technique: `${label} (${unitName})`,
            explanation: `${deName} {${ds}} in ${unitName} (${combo.map(fmtCell).join(", ")}) → streiche in ${fmtElimCells(elims)}.`,
            focusCells: combo.slice(),
            eliminations: elims,
            kind: "naked_triple_quad",
          };
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 8. Hidden Triple & Hidden Quad
// ======================================================================
export function stepHiddenTripleQuad(grid, masks) {
  for (const size of [3, 4]) {
    const label = size === 3 ? "Hidden Triple" : "Hidden Quad";
    const deName = size === 3 ? "Verstecktes Tripel" : "Verstecktes Quadrupel";
    for (const [unitName, unit] of namedUnits()) {
      const digitCells = [];
      for (let d = 1; d <= 9; d++) {
        if (unit.some((idx) => grid[idx] === d)) continue;
        const b = bit(d);
        const pts = unit.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
        if (pts.length >= 2 && pts.length <= size) {
          digitCells.push([d, pts]);
        }
      }
      if (digitCells.length < size) continue;
      for (const combo of combinations(digitCells, size)) {
        const cellSet = new Set();
        let dMask = 0;
        const ds = [];
        for (const [d, pts] of combo) {
          dMask |= bit(d);
          ds.push(d);
          for (const p of pts) cellSet.add(p);
        }
        if (cellSet.size !== size) continue;
        const cells = [...cellSet].sort((a, b) => a - b);
        const elims = [];
        for (const idx of cells) {
          const extra = masks[idx] & ~dMask;
          if (extra) {
            for (const d of digitsFromMask(extra)) elims.push([idx, d]);
          }
        }
        if (elims.length > 0) {
          return {
            index: -1,
            digit: 0,
            technique: `${label} (${unitName})`,
            explanation: `${deName} {${ds.join(", ")}} in ${unitName} (${cells.map(fmtCell).join(", ")}) → übrige Kandidaten dort gestrichen.`,
            focusCells: cells,
            eliminations: elims,
            kind: "hidden_triple_quad",
          };
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 9 & 10. Fish: X-Wing (2), Swordfish (3), Jellyfish (4)
// ======================================================================
function findBasicFish(grid, masks, size, kindName, label) {
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);
    // 1) Zeilen-basiert -> eliminiert in Spalten
    const rowLines = [];
    for (let r = 0; r < 9; r++) {
      const cols = [];
      for (let c = 0; c < 9; c++) {
        const idx = r * 9 + c;
        if (grid[idx] === 0 && (masks[idx] & b)) cols.push(c);
      }
      if (cols.length >= 2 && cols.length <= size) rowLines.push([r, cols]);
    }
    if (rowLines.length >= size) {
      for (const combo of combinations(rowLines, size)) {
        const colSet = new Set();
        const rowSet = new Set();
        for (const [r, cols] of combo) {
          rowSet.add(r);
          for (const c of cols) colSet.add(c);
        }
        if (colSet.size !== size) continue;
        // Sicherstellen, dass kein kleineres Unter-Fischmuster (z.B. X-Wing in Swordfish) drin steckt
        if (size > 2) {
          let degenerate = false;
          for (let subSize = 2; subSize < size && !degenerate; subSize++) {
            for (const sub of combinations(combo, subSize)) {
              const subCols = new Set();
              for (const [, cols] of sub) for (const c of cols) subCols.add(c);
              if (subCols.size <= subSize) {
                degenerate = true;
                break;
              }
            }
          }
          if (degenerate) continue;
        }
        const elims = [];
        for (const c of colSet) {
          for (let r = 0; r < 9; r++) {
            if (rowSet.has(r)) continue;
            const idx = r * 9 + c;
            if (grid[idx] === 0 && (masks[idx] & b)) elims.push([idx, d]);
          }
        }
        if (elims.length > 0) {
          const focus = [];
          for (const [r, cols] of combo) for (const c of cols) focus.push(r * 9 + c);
          const rStr = [...rowSet].map((r) => `Z${r + 1}`).join("/");
          const cStr = [...colSet].sort((a, x) => a - x).map((c) => `S${c + 1}`).join("/");
          return {
            index: -1,
            digit: 0,
            technique: `${label} (Ziffer ${d})`,
            explanation: `${label} für ${d} in ${rStr} auf ${cStr} → streiche ${d} in ${fmtElimCells(elims)}.`,
            focusCells: focus,
            eliminations: elims,
            kind: kindName,
          };
        }
      }
    }

    // 2) Spalten-basiert -> eliminiert in Zeilen
    const colLines = [];
    for (let c = 0; c < 9; c++) {
      const rows = [];
      for (let r = 0; r < 9; r++) {
        const idx = r * 9 + c;
        if (grid[idx] === 0 && (masks[idx] & b)) rows.push(r);
      }
      if (rows.length >= 2 && rows.length <= size) colLines.push([c, rows]);
    }
    if (colLines.length >= size) {
      for (const combo of combinations(colLines, size)) {
        const rowSet = new Set();
        const colSet = new Set();
        for (const [c, rows] of combo) {
          colSet.add(c);
          for (const r of rows) rowSet.add(r);
        }
        if (rowSet.size !== size) continue;
        if (size > 2) {
          let degenerate = false;
          for (let subSize = 2; subSize < size && !degenerate; subSize++) {
            for (const sub of combinations(combo, subSize)) {
              const subRows = new Set();
              for (const [, rows] of sub) for (const r of rows) subRows.add(r);
              if (subRows.size <= subSize) {
                degenerate = true;
                break;
              }
            }
          }
          if (degenerate) continue;
        }
        const elims = [];
        for (const r of rowSet) {
          for (let c = 0; c < 9; c++) {
            if (colSet.has(c)) continue;
            const idx = r * 9 + c;
            if (grid[idx] === 0 && (masks[idx] & b)) elims.push([idx, d]);
          }
        }
        if (elims.length > 0) {
          const focus = [];
          for (const [c, rows] of combo) for (const r of rows) focus.push(r * 9 + c);
          const cStr = [...colSet].map((c) => `S${c + 1}`).join("/");
          const rStr = [...rowSet].sort((a, x) => a - x).map((r) => `Z${r + 1}`).join("/");
          return {
            index: -1,
            digit: 0,
            technique: `${label} (Ziffer ${d})`,
            explanation: `${label} für ${d} in ${cStr} auf ${rStr} → streiche ${d} in ${fmtElimCells(elims)}.`,
            focusCells: focus,
            eliminations: elims,
            kind: kindName,
          };
        }
      }
    }
  }
  return null;
}

export function stepXWing(grid, masks) {
  return findBasicFish(grid, masks, 2, "x_wing", "X-Wing");
}

export function stepSwordfishJellyfish(grid, masks) {
  return (
    findBasicFish(grid, masks, 3, "swordfish_jellyfish", "Swordfish") ||
    findBasicFish(grid, masks, 4, "swordfish_jellyfish", "Jellyfish")
  );
}

// ======================================================================
// 11. XY-Wing (Y-Wing)
// ======================================================================
export function stepXYWing(grid, masks) {
  const bivalues = [];
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0 && bitCount(masks[i]) === 2) bivalues.push(i);
  }
  for (const pivot of bivalues) {
    const [a, b] = digitsFromMask(masks[pivot]);
    const peersBi = bivalues.filter((w) => isPeer(pivot, w));
    for (let i = 0; i < peersBi.length; i++) {
      const w1 = peersBi[i];
      const m1 = masks[w1];
      if (!((m1 & bit(a)) && !(m1 & bit(b)))) continue;
      const c = digitsFromMask(m1 & ~bit(a))[0];
      for (let j = 0; j < peersBi.length; j++) {
        if (i === j) continue;
        const w2 = peersBi[j];
        if (masks[w2] !== (bit(b) | bit(c))) continue;
        const bc = bit(c);
        const elims = [];
        for (const t of PEERS[w1]) {
          if (t === pivot || t === w2) continue;
          if (grid[t] === 0 && (masks[t] & bc) && isPeer(t, w2)) {
            elims.push([t, c]);
          }
        }
        if (elims.length > 0) {
          return {
            index: -1,
            digit: 0,
            technique: `XY-Wing (Ziffer ${c})`,
            explanation: `XY-Wing: Angelpunkt ${fmtCell(pivot)} {${a},${b}} mit Flügeln ${fmtCell(w1)} {${a},${c}} und ${fmtCell(w2)} {${b},${c}} → streiche ${c} in ${fmtElimCells(elims)}.`,
            focusCells: [pivot, w1, w2],
            eliminations: elims,
            kind: "xy_wing",
          };
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 12. XYZ-Wing
// ======================================================================
export function stepXYZWing(grid, masks) {
  const bivalues = [];
  const trivalues = [];
  for (let i = 0; i < 81; i++) {
    if (grid[i] !== 0) continue;
    const bc = bitCount(masks[i]);
    if (bc === 2) bivalues.push(i);
    else if (bc === 3) trivalues.push(i);
  }
  for (const pivot of trivalues) {
    const pm = masks[pivot];
    const wingCands = bivalues.filter((w) => isPeer(pivot, w) && (masks[w] & pm) === masks[w]);
    for (let i = 0; i < wingCands.length; i++) {
      for (let j = i + 1; j < wingCands.length; j++) {
        const w1 = wingCands[i];
        const w2 = wingCands[j];
        if ((masks[w1] | masks[w2]) !== pm) continue;
        const commonMask = masks[w1] & masks[w2];
        if (bitCount(commonMask) !== 1) continue;
        const z = digitsFromMask(commonMask)[0];
        const bz = bit(z);
        const elims = [];
        for (const t of PEERS[pivot]) {
          if (t === w1 || t === w2) continue;
          if (grid[t] === 0 && (masks[t] & bz) && isPeer(t, w1) && isPeer(t, w2)) {
            elims.push([t, z]);
          }
        }
        if (elims.length > 0) {
          const pd = digitsFromMask(pm).join(",");
          return {
            index: -1,
            digit: 0,
            technique: `XYZ-Wing (Ziffer ${z})`,
            explanation: `XYZ-Wing: Angelpunkt ${fmtCell(pivot)} {${pd}} mit Flügeln ${fmtCell(w1)} und ${fmtCell(w2)} → streiche ${z} in ${fmtElimCells(elims)}.`,
            focusCells: [pivot, w1, w2],
            eliminations: elims,
            kind: "xyz_wing",
          };
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 13. W-Wing
// ======================================================================
export function stepWWing(grid, masks) {
  const bivalues = [];
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0 && bitCount(masks[i]) === 2) bivalues.push(i);
  }
  // Starke Links je Ziffer sammeln
  const strongLinks = Array.from({ length: 10 }, () => []);
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);
    const seen = new Set();
    for (const unit of UNITS) {
      const pts = unit.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
      if (pts.length === 2) {
        const key = pts[0] < pts[1] ? `${pts[0]},${pts[1]}` : `${pts[1]},${pts[0]}`;
        if (!seen.has(key)) {
          seen.add(key);
          strongLinks[d].push(pts);
        }
      }
    }
  }

  for (let i = 0; i < bivalues.length; i++) {
    for (let j = i + 1; j < bivalues.length; j++) {
      const p1 = bivalues[i];
      const p2 = bivalues[j];
      if (masks[p1] !== masks[p2]) continue;
      const [d1, d2] = digitsFromMask(masks[p1]);
      for (const [linkD, elimD] of [
        [d1, d2],
        [d2, d1],
      ]) {
        const be = bit(elimD);
        // Zielzellen, die p1 UND p2 sehen
        const targets = [];
        for (const t of PEERS[p1]) {
          if (t !== p2 && grid[t] === 0 && (masks[t] & be) && isPeer(t, p2)) {
            targets.push(t);
          }
        }
        if (targets.length === 0) continue;
        for (const [l1, l2] of strongLinks[linkD]) {
          if (l1 === p1 || l1 === p2 || l2 === p1 || l2 === p2) continue;
          const match =
            (isPeer(p1, l1) && isPeer(p2, l2)) || (isPeer(p1, l2) && isPeer(p2, l1));
          if (!match) continue;
          const elims = targets.map((t) => [t, elimD]);
          return {
            index: -1,
            digit: 0,
            technique: `W-Wing (Ziffer ${elimD})`,
            explanation: `W-Wing: {${d1},${d2}} in ${fmtCell(p1)} & ${fmtCell(p2)} verbunden über starken ${linkD}-Link (${fmtCell(l1)}–${fmtCell(l2)}) → streiche ${elimD} in ${fmtElimCells(elims)}.`,
            focusCells: [p1, p2, l1, l2],
            eliminations: elims,
            kind: "w_wing",
          };
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 14. Unique Rectangle (Typ 1, Typ 2 & Typ 4)
// ======================================================================
export function stepUniqueRectangle(grid, masks) {
  for (let r1 = 0; r1 < 9; r1++) {
    for (let r2 = r1 + 1; r2 < 9; r2++) {
      for (let c1 = 0; c1 < 9; c1++) {
        for (let c2 = c1 + 1; c2 < 9; c2++) {
          const corners = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
          if (corners.some((idx) => grid[idx] !== 0)) continue;
          const boxes = new Set(corners.map(boxOf));
          if (boxes.size !== 2) continue;

          // Prüfe gemeinsame 2-Ziffern-Paare aus den Ecken mit exakt 2 Kandidaten
          const biCorners = corners.filter((idx) => bitCount(masks[idx]) === 2);
          if (biCorners.length < 2) continue;

          const checkedMasks = new Set();
          for (const bc of biCorners) {
            const abMask = masks[bc];
            if (checkedMasks.has(abMask)) continue;
            checkedMasks.add(abMask);
            if (!corners.every((idx) => (masks[idx] & abMask) === abMask)) continue;

            const exact = corners.filter((idx) => masks[idx] === abMask);
            const roof = corners.filter((idx) => masks[idx] !== abMask);
            const [a, b] = digitsFromMask(abMask);

            // Typ 1: 3 Ecken sind exakt {a,b}, 4. Ecke darf nicht a oder b sein
            if (exact.length === 3 && roof.length === 1) {
              const target = roof[0];
              const elims = [
                [target, a],
                [target, b],
              ];
              return {
                index: -1,
                digit: 0,
                technique: `Unique Rectangle Typ 1 ({${a},${b}})`,
                explanation: `Eindeutiges Rechteck {${a},${b}} (${corners.map(fmtCell).join(", ")}) → streiche ${a}/${b} in ${fmtCell(target)}, sonst droht Mehrdeutigkeit.`,
                focusCells: corners,
                eliminations: elims,
                kind: "unique_rect",
              };
            }

            // Typ 2 & Typ 4: 2 Ecken exakt {a,b}, 2 Dach-Ecken in gemeinsamer Zeile/Spalte/Box
            if (exact.length === 2 && roof.length === 2) {
              const [x1, x2] = roof;
              if (!isPeer(x1, x2)) continue;

              // Typ 2: Beide Dach-Ecken haben exakt einen gleichen Zusatzkandidaten c
              const ex1 = masks[x1] & ~abMask;
              const ex2 = masks[x2] & ~abMask;
              if (ex1 === ex2 && bitCount(ex1) === 1) {
                const c = digitsFromMask(ex1)[0];
                const bcBit = bit(c);
                const elims = [];
                for (const t of PEERS[x1]) {
                  if (t !== x2 && grid[t] === 0 && (masks[t] & bcBit) && isPeer(t, x2)) {
                    elims.push([t, c]);
                  }
                }
                if (elims.length > 0) {
                  return {
                    index: -1,
                    digit: 0,
                    technique: `Unique Rectangle Typ 2 (Ziffer ${c})`,
                    explanation: `Eindeutiges Rechteck {${a},${b}} mit Zusatzkandidat ${c} in ${fmtCell(x1)} & ${fmtCell(x2)} → streiche ${c} in ${fmtElimCells(elims)}.`,
                    focusCells: corners,
                    eliminations: elims,
                    kind: "unique_rect",
                  };
                }
              }

              // Typ 4: Eine der beiden Ziffern (z.B. a) kommt in einer gemeinsamen Einheit von x1, x2 NUR in {x1, x2} vor -> streiche b aus x1 & x2
              const sharedUnits = UNITS.filter((u) => u.includes(x1) && u.includes(x2));
              for (const [locked, elimD] of [
                [a, b],
                [b, a],
              ]) {
                const bl = bit(locked);
                const isStrong = sharedUnits.some((u) => {
                  const pts = u.filter((idx) => grid[idx] === 0 && (masks[idx] & bl));
                  return pts.length === 2 && pts.includes(x1) && pts.includes(x2);
                });
                if (isStrong) {
                  const elims = [
                    [x1, elimD],
                    [x2, elimD],
                  ];
                  return {
                    index: -1,
                    digit: 0,
                    technique: `Unique Rectangle Typ 4 (Ziffer ${elimD})`,
                    explanation: `Eindeutiges Rechteck {${a},${b}}: ${locked} ist in ${fmtCell(x1)}/${fmtCell(x2)} gebunden → streiche ${elimD} in beiden Dach-Feldern.`,
                    focusCells: corners,
                    eliminations: elims,
                    kind: "unique_rect",
                  };
                }
              }
            }
          }
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 15. Simple Coloring (Einfaches Färben – Regel 4 Wrap & Regel 2 Trap)
// ======================================================================
export function stepSimpleColoring(grid, masks) {
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);
    const adj = new Map();
    for (const unit of UNITS) {
      const pts = unit.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
      if (pts.length === 2) {
        const [u, v] = pts;
        if (!adj.has(u)) adj.set(u, new Set());
        if (!adj.has(v)) adj.set(v, new Set());
        adj.get(u).add(v);
        adj.get(v).add(u);
      }
    }

    const visited = new Set();
    for (const start of adj.keys()) {
      if (visited.has(start)) continue;
      const color = new Map();
      const q = [start];
      color.set(start, 0);
      visited.add(start);
      const c0 = [];
      const c1 = [];
      while (q.length) {
        const cur = q.shift();
        const col = color.get(cur);
        if (col === 0) c0.push(cur);
        else c1.push(cur);
        for (const nxt of adj.get(cur)) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            color.set(nxt, 1 - col);
            q.push(nxt);
          }
        }
      }
      if (c0.length + c1.length < 3) continue;

      // Regel 4 (Color Wrap): Zwei Zellen gleicher Farbe sehen sich -> ganze Farbe falsch
      for (const group of [c0, c1]) {
        let clash = false;
        for (let i = 0; i < group.length && !clash; i++) {
          for (let j = i + 1; j < group.length; j++) {
            if (isPeer(group[i], group[j])) {
              clash = true;
              break;
            }
          }
        }
        if (clash) {
          const elims = group.map((idx) => [idx, d]);
          return {
            index: -1,
            digit: 0,
            technique: `Simple Coloring – Widerspruch (Ziffer ${d})`,
            explanation: `Einfaches Färben (Regel 4) für ${d}: Zwei gleichfarbige Felder sehen sich → ganze Farbgruppe (${fmtElimCells(elims)}) ist unmöglich.`,
            focusCells: [...c0, ...c1],
            eliminations: elims,
            kind: "simple_coloring",
          };
        }
      }

      // Regel 2 (Color Trap): Ungefärbtes Feld sieht beide Farben -> Ziffer d dort streichen
      const compSet = new Set([...c0, ...c1]);
      const elims = [];
      for (let t = 0; t < 81; t++) {
        if (grid[t] !== 0 || compSet.has(t) || !(masks[t] & b)) continue;
        const sees0 = c0.some((u) => isPeer(t, u));
        const sees1 = c1.some((u) => isPeer(t, u));
        if (sees0 && sees1) elims.push([t, d]);
      }
      if (elims.length > 0) {
        return {
          index: -1,
          digit: 0,
          technique: `Simple Coloring – Farbfalle (Ziffer ${d})`,
          explanation: `Einfaches Färben (Regel 2) für ${d}: Kette (${c0.length + c1.length} Felder) → ${fmtElimCells(elims)} sieht beide Farben, daher ${d} gestrichen.`,
          focusCells: [...c0, ...c1],
          eliminations: elims,
          kind: "simple_coloring",
        };
      }
    }
  }
  return null;
}

// ======================================================================
// 16. Skyscraper & 2-String Kite
// ======================================================================
export function stepSkyscraperKite(grid, masks) {
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);

    // 1) Skyscraper (Zeilen-Paare)
    const rowPairs = [];
    for (let r = 0; r < 9; r++) {
      const cols = [];
      for (let c = 0; c < 9; c++) {
        if (grid[r * 9 + c] === 0 && (masks[r * 9 + c] & b)) cols.push(c);
      }
      if (cols.length === 2) rowPairs.push([r, cols[0], cols[1]]);
    }
    for (let i = 0; i < rowPairs.length; i++) {
      for (let j = i + 1; j < rowPairs.length; j++) {
        const [r1, a1, a2] = rowPairs[i];
        const [r2, b1, b2] = rowPairs[j];
        let baseC = -1;
        let top1 = -1;
        let top2 = -1;
        if (a1 === b1 && a2 !== b2) {
          baseC = a1;
          top1 = r1 * 9 + a2;
          top2 = r2 * 9 + b2;
        } else if (a2 === b2 && a1 !== b1) {
          baseC = a2;
          top1 = r1 * 9 + a1;
          top2 = r2 * 9 + b1;
        } else if (a1 === b2 && a2 !== b1) {
          baseC = a1;
          top1 = r1 * 9 + a2;
          top2 = r2 * 9 + b1;
        } else if (a2 === b1 && a1 !== b2) {
          baseC = a2;
          top1 = r1 * 9 + a1;
          top2 = r2 * 9 + b2;
        }
        if (baseC < 0) continue;
        const elims = [];
        for (const t of PEERS[top1]) {
          if (t !== top2 && grid[t] === 0 && (masks[t] & b) && isPeer(t, top2)) {
            elims.push([t, d]);
          }
        }
        if (elims.length > 0) {
          return {
            index: -1,
            digit: 0,
            technique: `Skyscraper (Ziffer ${d})`,
            explanation: `Skyscraper für ${d}: Basis Spalte ${baseC + 1}, Dächer ${fmtCell(top1)} & ${fmtCell(top2)} → streiche ${d} in ${fmtElimCells(elims)}.`,
            focusCells: [r1 * 9 + baseC, r2 * 9 + baseC, top1, top2],
            eliminations: elims,
            kind: "skyscraper_kite",
          };
        }
      }
    }

    // 2) Skyscraper (Spalten-Paare)
    const colPairs = [];
    for (let c = 0; c < 9; c++) {
      const rows = [];
      for (let r = 0; r < 9; r++) {
        if (grid[r * 9 + c] === 0 && (masks[r * 9 + c] & b)) rows.push(r);
      }
      if (rows.length === 2) colPairs.push([c, rows[0], rows[1]]);
    }
    for (let i = 0; i < colPairs.length; i++) {
      for (let j = i + 1; j < colPairs.length; j++) {
        const [c1, a1, a2] = colPairs[i];
        const [c2, b1, b2] = colPairs[j];
        let baseR = -1;
        let top1 = -1;
        let top2 = -1;
        if (a1 === b1 && a2 !== b2) {
          baseR = a1;
          top1 = a2 * 9 + c1;
          top2 = b2 * 9 + c2;
        } else if (a2 === b2 && a1 !== b1) {
          baseR = a2;
          top1 = a1 * 9 + c1;
          top2 = b1 * 9 + c2;
        } else if (a1 === b2 && a2 !== b1) {
          baseR = a1;
          top1 = a2 * 9 + c1;
          top2 = b1 * 9 + c2;
        } else if (a2 === b1 && a1 !== b2) {
          baseR = a2;
          top1 = a1 * 9 + c1;
          top2 = b2 * 9 + c2;
        }
        if (baseR < 0) continue;
        const elims = [];
        for (const t of PEERS[top1]) {
          if (t !== top2 && grid[t] === 0 && (masks[t] & b) && isPeer(t, top2)) {
            elims.push([t, d]);
          }
        }
        if (elims.length > 0) {
          return {
            index: -1,
            digit: 0,
            technique: `Skyscraper (Ziffer ${d})`,
            explanation: `Skyscraper für ${d}: Basis Zeile ${baseR + 1}, Dächer ${fmtCell(top1)} & ${fmtCell(top2)} → streiche ${d} in ${fmtElimCells(elims)}.`,
            focusCells: [baseR * 9 + c1, baseR * 9 + c2, top1, top2],
            eliminations: elims,
            kind: "skyscraper_kite",
          };
        }
      }
    }

    // 3) 2-String Kite (Zeilen-Paar + Spalten-Paar verbunden in einer Box)
    for (const [r, rc1, rc2] of rowPairs) {
      const rCells = [r * 9 + rc1, r * 9 + rc2];
      for (const [c, cr1, cr2] of colPairs) {
        const cCells = [cr1 * 9 + c, cr2 * 9 + c];
        for (const [ri, ro] of [
          [rCells[0], rCells[1]],
          [rCells[1], rCells[0]],
        ]) {
          for (const [ci, co] of [
            [cCells[0], cCells[1]],
            [cCells[1], cCells[0]],
          ]) {
            if (ri === ci || ro === co || ri === co || ro === ci) continue;
            if (boxOf(ri) !== boxOf(ci)) continue;
            const elims = [];
            for (const t of PEERS[ro]) {
              if (t !== co && grid[t] === 0 && (masks[t] & b) && isPeer(t, co)) {
                elims.push([t, d]);
              }
            }
            if (elims.length > 0) {
              return {
                index: -1,
                digit: 0,
                technique: `2-String Kite (Ziffer ${d})`,
                explanation: `2-String Kite für ${d}: Zeile ${r + 1} (${fmtCell(ro)}–${fmtCell(ri)}) & Spalte ${c + 1} (${fmtCell(ci)}–${fmtCell(co)}) über Block ${boxOf(ri) + 1} → streiche ${d} in ${fmtElimCells(elims)}.`,
                focusCells: [ro, ri, ci, co],
                eliminations: elims,
                kind: "skyscraper_kite",
              };
            }
          }
        }
      }
    }
  }
  return null;
}

// ======================================================================
// 17. AIC (Alternating Inference Chains – Strong/Weak alternierend)
// ======================================================================
export function stepAIC(grid, masks, maxDepth = 7) {
  // Knoten-ID = cell * 9 + (digit - 1)
  const strongAdj = Array.from({ length: 729 }, () => []);
  const weakAdj = Array.from({ length: 729 }, () => []);
  const activeNodes = [];

  for (let i = 0; i < 81; i++) {
    if (grid[i] !== 0) continue;
    const ds = digitsFromMask(masks[i]);
    for (const d of ds) activeNodes.push(i * 9 + (d - 1));
    // Bivalue Strong Link + Same-Cell Weak Links
    for (let a = 0; a < ds.length; a++) {
      for (let b2 = a + 1; b2 < ds.length; b2++) {
        const u = i * 9 + (ds[a] - 1);
        const v = i * 9 + (ds[b2] - 1);
        weakAdj[u].push(v);
        weakAdj[v].push(u);
        if (ds.length === 2) {
          strongAdj[u].push(v);
          strongAdj[v].push(u);
        }
      }
    }
  }

  // Bilocal Strong Links + Peer Weak Links
  const strongSeen = new Set();
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);
    for (const unit of UNITS) {
      const pts = unit.filter((idx) => grid[idx] === 0 && (masks[idx] & b));
      if (pts.length === 2) {
        const u = pts[0] * 9 + (d - 1);
        const v = pts[1] * 9 + (d - 1);
        const key = u < v ? u * 729 + v : v * 729 + u;
        if (!strongSeen.has(key)) {
          strongSeen.add(key);
          strongAdj[u].push(v);
          strongAdj[v].push(u);
        }
      }
    }
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0 || !(masks[i] & b)) continue;
      const u = i * 9 + (d - 1);
      for (const p of PEERS[i]) {
        if (grid[p] === 0 && (masks[p] & b)) {
          weakAdj[u].push(p * 9 + (d - 1));
        }
      }
    }
  }

  const checkEndpoints = (start, end, path) => {
    const c0 = Math.floor(start / 9);
    const d0 = (start % 9) + 1;
    const ck = Math.floor(end / 9);
    const dk = (end % 9) + 1;
    const elims = [];

    if (d0 === dk && c0 !== ck) {
      // Typ 1: Gleiche Ziffer -> jede Zelle die c0 UND ck sieht verliert d0
      const bd = bit(d0);
      for (const t of PEERS[c0]) {
        if (t !== ck && grid[t] === 0 && (masks[t] & bd) && isPeer(t, ck)) {
          elims.push([t, d0]);
        }
      }
    } else if (d0 !== dk && isPeer(c0, ck)) {
      // Typ 2: Verschiedene Ziffern, Endzellen sehen sich
      if (masks[c0] & bit(dk)) elims.push([c0, dk]);
      if (masks[ck] & bit(d0)) elims.push([ck, d0]);
    }
    if (elims.length === 0) return null;

    const focusCells = [...new Set(path.map((n) => Math.floor(n / 9)))];
    return {
      index: -1,
      digit: 0,
      technique: `AIC (Kettenlänge ${path.length - 1})`,
      explanation: `AIC: ${fmtCell(c0)}(${d0}) … ${fmtCell(ck)}(${dk}) über ${path.length} Knoten → streiche in ${fmtElimCells(elims)}.`,
      focusCells,
      eliminations: elims,
      kind: "aic",
    };
  };

  // Iterative Tiefensuche nach kürzesten AICs (3, 5, 7 Links)
  const visited = new Uint8Array(729);
  for (const targetLen of [3, 5, 7]) {
    if (targetLen > maxDepth) break;
    for (const start of activeNodes) {
      if (strongAdj[start].length === 0) continue;
      const path = [start];
      visited[start] = 1;

      const dfs = (cur, linksDone) => {
        const needStrong = linksDone % 2 === 0;
        const neighbors = needStrong ? strongAdj[cur] : weakAdj[cur];
        for (let i = 0; i < neighbors.length; i++) {
          const nxt = neighbors[i];
          if (visited[nxt]) continue;
          visited[nxt] = 1;
          path.push(nxt);
          const nextLinks = linksDone + 1;
          if (nextLinks === targetLen) {
            const hit = checkEndpoints(start, nxt, path);
            if (hit) {
              visited[nxt] = 0;
              return hit;
            }
          } else {
            const hit = dfs(nxt, nextLinks);
            if (hit) {
              visited[nxt] = 0;
              return hit;
            }
          }
          path.pop();
          visited[nxt] = 0;
        }
        return null;
      };

      const found = dfs(start, 0);
      visited[start] = 0;
      if (found) return found;
    }
  }
  return null;
}

// ======================================================================
// 18. Forcing Chains (Erzwingungsketten – Zell- & Widerspruchs-Ketten)
// ======================================================================
function propagateAssumption(grid, masks, startIdx, startDigit) {
  const g = grid.slice();
  const m = new Int32Array(masks);

  const assign = (idx, digit) => {
    const b = bit(digit);
    if (g[idx] !== 0) return g[idx] === digit;
    if (!(m[idx] & b)) return false;
    g[idx] = digit;
    m[idx] = 0;
    for (const p of PEERS[idx]) {
      if (g[p] === 0 && (m[p] & b)) {
        m[p] &= ~b;
        if (m[p] === 0) return false;
      }
    }
    return true;
  };

  if (!assign(startIdx, startDigit)) {
    return { contradiction: true, grid: g, masks: m };
  }

  let changed = true;
  let rounds = 0;
  while (changed && rounds < 25) {
    changed = false;
    rounds++;
    // Naked Singles
    for (let i = 0; i < 81; i++) {
      if (g[i] === 0) {
        const mi = m[i];
        if (mi === 0) return { contradiction: true, grid: g, masks: m };
        if ((mi & (mi - 1)) === 0) {
          const d = 32 - Math.clz32(mi);
          if (!assign(i, d)) return { contradiction: true, grid: g, masks: m };
          changed = true;
        }
      }
    }
    // Hidden Singles
    for (const unit of UNITS) {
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
          if (g[idx] === 0 && (m[idx] & b)) {
            pos = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (!placed) {
          if (cnt === 0) return { contradiction: true, grid: g, masks: m };
          if (cnt === 1) {
            if (!assign(pos, d)) return { contradiction: true, grid: g, masks: m };
            changed = true;
          }
        }
      }
    }
  }
  return { contradiction: false, grid: g, masks: m };
}

export function stepForcingChain(grid, masks) {
  // Priorisiere 2-Kandidaten-Felder, dann 3-Kandidaten-Felder
  const cands = [];
  for (let i = 0; i < 81; i++) {
    if (grid[i] !== 0) continue;
    const bc = bitCount(masks[i]);
    if (bc === 2 || bc === 3) cands.push([bc, i]);
  }
  cands.sort((a, b) => a[0] - b[0]);

  for (const [, cell] of cands) {
    const ds = digitsFromMask(masks[cell]);
    const branches = [];

    // 1. Widerspruchs-Forcing-Chain: Ein Zweig führt direkt zum Widerspruch -> Kandidat streichen!
    for (const d of ds) {
      const res = propagateAssumption(grid, masks, cell, d);
      if (res.contradiction) {
        return {
          index: -1,
          digit: 0,
          technique: `Forcing Chain – Widerspruch (${fmtCell(cell)})`,
          explanation: `Erzwingungskette: Annahme ${fmtCell(cell)} = ${d} führt zum Widerspruch → streiche ${d} in ${fmtCell(cell)}.`,
          focusCells: [cell],
          eliminations: [[cell, d]],
          kind: "forcing_chain",
        };
      }
      branches.push(res);
    }

    // 2. Zell-Forcing-Chain (gemeinsamer erzwungener Eintrag in allen Zweigen)
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0 || i === cell) continue;
      const v0 = branches[0].grid[i];
      if (v0 !== 0 && branches.every((br) => br.grid[i] === v0)) {
        return {
          index: i,
          digit: v0,
          technique: `Cell Forcing Chain (${fmtCell(cell)})`,
          explanation: `Erzwingungskette ab ${fmtCell(cell)} {${ds.join(",")}}: Jeder Kandidat erzwingt ${fmtCell(i)} = ${v0}.`,
          focusCells: [cell, i],
          eliminations: [],
          kind: "forcing_chain",
        };
      }
    }

    // 3. Zell-Forcing-Chain (gemeinsame erzwungene Streichung in allen Zweigen)
    const elims = [];
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0 || i === cell) continue;
      let commonElim = masks[i];
      for (const br of branches) {
        // Kandidat d bleibt im Zweig nur aktiv, wenn g[i]===0 und (br.masks[i] & bit(d)) oder g[i]===d
        const alive = br.grid[i] !== 0 ? bit(br.grid[i]) : br.masks[i];
        commonElim &= ~alive;
        if (commonElim === 0) break;
      }
      if (commonElim !== 0) {
        for (const d of digitsFromMask(commonElim)) elims.push([i, d]);
      }
    }
    if (elims.length > 0) {
      return {
        index: -1,
        digit: 0,
        technique: `Cell Forcing Chain (${fmtCell(cell)})`,
        explanation: `Erzwingungskette ab ${fmtCell(cell)} {${ds.join(",")}}: Alle Zweige schließen Kandidaten in ${fmtElimCells(elims)} aus.`,
        focusCells: [cell],
        eliminations: elims.slice(0, 6),
        kind: "forcing_chain",
      };
    }
  }
  return null;
}

// ======================================================================
// Verifizierte Master-Seeds (Hard & Very Hard) + Symmetrie-Permutation
// ======================================================================
export const STRATEGY_SEEDS = {
  naked_triple_quad: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "008009000000860000479532861090081570800273649007950008300008200700300080980000034",
    ],
    veryHard: [
      "800340000000001500200000060003870004000030750008000000000160000069004010000050340",
    ],
  },
  hidden_triple_quad: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "000006040000000570090302800060000004002900010004600200103007090400000000000100080",
    ],
  },
  x_wing: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "508067043600453080403820560947080030281734695365090478706048319104370826830010754",
    ],
    veryHard: [
      "008000200000036409000000050600043005920000001050000008009020003800300900400008060",
    ],
  },
  swordfish_jellyfish: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "508067043600453080403820560947080030281734695365090478706048319104370826830010754",
    ],
    veryHard: [
      "800340000000001500200000060003870004000030750008000000000160000069004010000050340",
    ],
  },
  xy_wing: {
    hard: [
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
      "008009000000860000479532861090081570800273649007950008300008200700300080980000034",
    ],
    veryHard: [
      "800340000000001580200000460003870104000030758008010630000163000369704015000050346",
    ],
  },
  xyz_wing: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "008000206000036409006000057681043705920000001050000008009020003802300904400008062",
    ],
  },
  w_wing: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "800340000000001580200000460003870104000030758008010630000163000369704015000050346",
    ],
  },
  unique_rect: {
    hard: [
      "568009023132860000479532861693481572800273649247956318300008200720300080980020034",
      "457819362080245971921763845592000600000002407074600209010520790205000100709100526",
    ],
    veryHard: [
      "090400206460192580502000149000009020000370090900001060010030908008906010079010600",
    ],
  },
  simple_coloring: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "800340000000001580200000460003870104000030758008010630000163000369704015000050346",
    ],
  },
  skyscraper_kite: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "800340000000001580200000460003870104000030758008010630000163000369704015000050346",
    ],
  },
  aic: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "000006040000000570090302800060000004002900010004600200103007090400000000000100080",
    ],
  },
  forcing_chain: {
    hard: [
      "200003000000020070096715320100982645645137892982000731701340080009270013300001007",
      "001605248508000316200080579120056487680000951057810632002090860810200790300008120",
    ],
    veryHard: [
      "000006040000000570090302800060000004002900010004600200103007090400000000000100080",
    ],
  },
};

export function permutePuzzleString(str, rng) {
  const shuf = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const dPerm = [0, ...shuf([1, 2, 3, 4, 5, 6, 7, 8, 9])];
  const rowBands = shuf([0, 1, 2]);
  const colStacks = shuf([0, 1, 2]);
  const rowMap = [];
  const colMap = [];
  for (const b of rowBands) for (const r of shuf([0, 1, 2])) rowMap.push(b * 3 + r);
  for (const s of colStacks) for (const c of shuf([0, 1, 2])) colMap.push(s * 3 + c);
  const transpose = rng() < 0.5;

  const out = new Array(81).fill(0);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const v = Number(str[r * 9 + c]) || 0;
      const nr = rowMap[r];
      const nc = colMap[c];
      const dst = transpose ? nc * 9 + nr : nr * 9 + nc;
      out[dst] = dPerm[v];
    }
  }
  return out;
}
