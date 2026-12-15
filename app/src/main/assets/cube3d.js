'use strict';

/**
 * Six-sided 3D Cube Puzzle Engine, Solver, Generator & WebGL High-Poly 3D Renderer.
 * Supports five distinct Gen-Z interactive worlds for Levels 1-5+:
 *   0: snakes  - Slither Cube 3D (High-Poly Realistic 3D Snakes with Path Slither)
 *   1: jelly   - Squish Out 3D (Translucent Gummy Mochi Caterpillars)
 *   2: trains  - Metro Unjam 3D (Streamlined Shinkansen Bullet Trains)
 *   3: cyber   - Cyber Flux 3D (Hubless-Wheel Tron Light-Cycles & Energy Walls)
 *   4: cables  - Untangle 3D (Braided Nylon Cords & Chamfered Metal Plugs)
 */
const Cube3D = (() => {
  const FACES = [
    { id: 0, name: 'Front',  N: [0, 0, 1],  U: [1, 0, 0],  V: [0, -1, 0] },
    { id: 1, name: 'Right',  N: [1, 0, 0],  U: [0, 0, -1], V: [0, -1, 0] },
    { id: 2, name: 'Back',   N: [0, 0, -1], U: [-1, 0, 0], V: [0, -1, 0] },
    { id: 3, name: 'Left',   N: [-1, 0, 0], U: [0, 0, 1],  V: [0, -1, 0] },
    { id: 4, name: 'Top',    N: [0, 1, 0],  U: [1, 0, 0],  V: [0, 0, 1] },
    { id: 5, name: 'Bottom', N: [0, -1, 0], U: [1, 0, 0],  V: [0, 0, -1] }
  ];

  const THEMES = [
    {
      id: 'snakes',
      modeIdx: 0,
      badge: '🐍 Slither Cube',
      title: 'Slither Cube 3D',
      hint: 'Drag to spin the 3D cube. Tap a clear snake head to watch it slither free!',
      cubeTop: '#ffffff',
      cubeEdge: '#e2e8f0',
      palette: [
        { top: '#14b8a6', side: '#0f766e', hi: '#ccfbf1', accent: '#ffffff' },
        { top: '#e11d48', side: '#9f1239', hi: '#ffe4e6', accent: '#ffffff' },
        { top: '#65a30d', side: '#3f6212', hi: '#ecfccb', accent: '#ffffff' },
        { top: '#d97706', side: '#92400e', hi: '#fef3c7', accent: '#ffffff' },
        { top: '#7c3aed', side: '#5b21b6', hi: '#ede9fe', accent: '#ffffff' },
        { top: '#ea580c', side: '#9a3412', hi: '#ffedd5', accent: '#ffffff' }
      ]
    },
    {
      id: 'jelly',
      modeIdx: 1,
      badge: '🍡 Squish Out',
      title: 'Squish Out 3D',
      hint: 'Spin the mochi cube! Tap squishy jelly worms with an open path.',
      cubeTop: '#ffffff',
      cubeEdge: '#e2e8f0',
      palette: [
        { top: '#ff5c93', side: '#be185d', hi: '#fff1f2', accent: '#ffe4e6' },
        { top: '#0ea5e9', side: '#0369a1', hi: '#e0f2fe', accent: '#bae6fd' },
        { top: '#22c55e', side: '#15803d', hi: '#dcfce7', accent: '#bbf7d0' },
        { top: '#f97316', side: '#c2410c', hi: '#ffedd5', accent: '#fed7aa' },
        { top: '#8b5cf6', side: '#5b21b6', hi: '#ede9fe', accent: '#ddd6fe' },
        { top: '#eab308', side: '#a16207', hi: '#fef9c3', accent: '#fef08a' }
      ]
    },
    {
      id: 'trains',
      modeIdx: 2,
      badge: '🚆 Metro Unjam',
      title: 'Metro Unjam 3D',
      hint: 'Spin the transit cube & clear jammed bullet trains along their rails!',
      cubeTop: '#ffffff',
      cubeEdge: '#e2e8f0',
      palette: [
        { top: '#dc2626', side: '#991b1b', hi: '#fee2e2', accent: '#fde047' },
        { top: '#2563eb', side: '#1e40af', hi: '#dbeafe', accent: '#fde047' },
        { top: '#059669', side: '#065f46', hi: '#d1fae5', accent: '#fde047' },
        { top: '#d97706', side: '#92400e', hi: '#fef3c7', accent: '#ffffff' },
        { top: '#db2777', side: '#9d174d', hi: '#fce7f3', accent: '#fde047' },
        { top: '#0891b2', side: '#155e75', hi: '#cffafe', accent: '#fde047' }
      ]
    },
    {
      id: 'cyber',
      modeIdx: 3,
      badge: '⚡ Cyber Flux',
      title: 'Cyber Flux 3D',
      hint: 'Rotate the dark cyber core and unleash clear neon light-cycles!',
      cubeTop: '#ffffff',
      cubeEdge: '#e2e8f0',
      palette: [
        { top: '#00f0ff', side: '#007a8c', hi: '#ffffff', accent: '#a5f3fc' },
        { top: '#ff1f7a', side: '#8c0842', hi: '#ffffff', accent: '#fbcfe8' },
        { top: '#a855f7', side: '#581c87', hi: '#ffffff', accent: '#e9d5ff' },
        { top: '#22ff22', side: '#15803d', hi: '#ffffff', accent: '#bbf7d0' },
        { top: '#ff9900', side: '#9a3412', hi: '#ffffff', accent: '#fed7aa' },
        { top: '#3b82f6', side: '#1d4ed8', hi: '#ffffff', accent: '#bfdbfe' }
      ]
    },
    {
      id: 'cables',
      modeIdx: 4,
      badge: '🔌 Untangle 3D',
      title: 'Untangle 3D',
      hint: 'Spin the hardware cube & unplug braided cords with a clear exit!',
      cubeTop: '#ffffff',
      cubeEdge: '#e2e8f0',
      palette: [
        { top: '#e11d48', side: '#881337', hi: '#ffe4e6', accent: '#d4d4d8' },
        { top: '#2563eb', side: '#1e3a8a', hi: '#dbeafe', accent: '#d4d4d8' },
        { top: '#ea580c', side: '#9a3412', hi: '#ffedd5', accent: '#d4d4d8' },
        { top: '#0d9488', side: '#115e59', hi: '#ccfbf1', accent: '#d4d4d8' },
        { top: '#7c3aed', side: '#4c1d95', hi: '#ede9fe', accent: '#d4d4d8' },
        { top: '#27272a', side: '#09090b', hi: '#a1a1aa', accent: '#e4e4e7' }
      ]
    }
  ];

  // ---- Vector & Quaternion Math ----
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  const qNorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  const qMul = (a, b) => [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
  ];
  function qAxisAngle(axis, angle) {
    const u = norm(axis), h = angle * 0.5, s = Math.sin(h);
    return [Math.cos(h), u[0] * s, u[1] * s, u[2] * s];
  }
  function qRot(q, v) {
    const [w, x, y, z] = q;
    const tx = 2 * (y * v[2] - z * v[1]);
    const ty = 2 * (z * v[0] - x * v[2]);
    const tz = 2 * (x * v[1] - y * v[0]);
    return [
      v[0] + w * tx + (y * tz - z * ty),
      v[1] + w * ty + (z * tx - x * tz),
      v[2] + w * tz + (x * ty - y * tx)
    ];
  }
  function qSlerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b;
    if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
    if (d > 0.9995) return qNorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
    const th = Math.acos(Math.min(1, d)), s = Math.sin(th);
    const w1 = Math.sin((1 - t) * th) / s, w2 = Math.sin(t * th) / s;
    return [a[0] * w1 + bb[0] * w2, a[1] * w1 + bb[1] * w2, a[2] * w1 + bb[2] * w2, a[3] * w1 + bb[3] * w2];
  }
  function qFromTwoVecs(fromV, toV) {
    const a = norm(fromV), b = norm(toV), d = dot(a, b);
    if (d > 0.9999) return [1, 0, 0, 0];
    if (d < -0.9999) return qAxisAngle([0, 1, 0], Math.PI);
    const c = cross(a, b);
    return qNorm([1 + d, c[0], c[1], c[2]]);
  }

  // ---- Cube Grid Topology ----
  function cellKey(f, r, c, n) { return f * n * n + r * n + c; }

  function stepCell(f, r, c, dr, dc, n) {
    const nr0 = r + dr, nc0 = c + dc;
    if (nr0 >= 0 && nr0 < n && nc0 >= 0 && nc0 < n) {
      return { f, r: nr0, c: nc0, dr, dc, wrapped: false };
    }
    const F = FACES[f];
    const uCoord = ((c + 0.5) / n) * 2 - 1;
    const vCoord = ((r + 0.5) / n) * 2 - 1;
    const step3 = add(scale(F.U, dc), scale(F.V, dr));
    let nf = 0;
    for (let i = 0; i < 6; i++) if (dot(FACES[i].N, step3) > 0.9) { nf = i; break; }
    const NF = FACES[nf];
    const pEntry = add(
      scale(F.N, 1 - 1 / n),
      dc === 0 ? scale(F.U, uCoord) : scale(F.V, vCoord)
    );
    const nu = dot(pEntry, NF.U), nv = dot(pEntry, NF.V);
    const nc = Math.max(0, Math.min(n - 1, Math.round(((nu + 1) * 0.5) * n - 0.5)));
    const nr = Math.max(0, Math.min(n - 1, Math.round(((nv + 1) * 0.5) * n - 0.5)));
    const newDir = scale(F.N, -1);
    return {
      f: nf, r: nr, c: nc,
      dr: Math.round(dot(newDir, NF.V)),
      dc: Math.round(dot(newDir, NF.U)),
      wrapped: true
    };
  }

  function headExitDir(cells, n) {
    const h = cells[cells.length - 1], p = cells[cells.length - 2];
    if (p.f === h.f) return { dr: Math.sign(h.r - p.r), dc: Math.sign(h.c - p.c) };
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const s = stepCell(p.f, p.r, p.c, dr, dc, n);
      if (s.f === h.f && s.r === h.r && s.c === h.c) return { dr: s.dr, dc: s.dc };
    }
    return { dr: 0, dc: 1 };
  }

  function faceRay(cells, n) {
    const h = cells[cells.length - 1];
    const { dr, dc } = headExitDir(cells, n);
    const out = [];
    let r = h.r + dr, c = h.c + dc;
    while (r >= 0 && r < n && c >= 0 && c < n) {
      out.push({ f: h.f, r, c });
      r += dr;
      c += dc;
    }
    return out;
  }

  function compileBoard(n, rawPieces, meta = {}) {
    const pieces = rawPieces.map((cells, id) => ({
      id,
      cells,
      dir: headExitDir(cells, n),
      ray: faceRay(cells, n),
      wraps: cells.some(c => c.f !== cells[0].f)
    }));
    const occ = new Map();
    for (const p of pieces) {
      for (const cell of p.cells) {
        const k = cellKey(cell.f, cell.r, cell.c, n);
        if (occ.has(k)) throw Error('Cube overlap at cell ' + k);
        occ.set(k, p.id);
      }
    }
    const blockers = pieces.map(() => []);
    const unlocks = pieces.map(() => []);
    for (const p of pieces) {
      const seen = new Set();
      for (const rc of p.ray) {
        const b = occ.get(cellKey(rc.f, rc.r, rc.c, n));
        if (b !== undefined && b !== p.id && !seen.has(b)) {
          seen.add(b);
          blockers[p.id].push(b);
          unlocks[b].push(p.id);
        }
      }
    }
    return {
      isCube3D: true,
      n,
      pieces,
      blockers,
      unlocks,
      arrows: pieces.map(p => p.cells.map(c => cellKey(c.f, c.r, c.c, n))),
      themeId: meta.themeId || 'snakes',
      name: meta.name || '3D Cube'
    };
  }

  function solveBoard(board) {
    const m = board.pieces.length;
    const live = new Array(m).fill(true);
    const order = [];
    while (order.length < m) {
      let moved = false;
      for (let i = 0; i < m; i++) {
        if (!live[i]) continue;
        if (board.blockers[i].every(b => !live[b])) {
          live[i] = false;
          order.push(i);
          moved = true;
        }
      }
      if (!moved) return { solved: false, order };
    }
    return { solved: true, order };
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function generate(seed, n = 4, targetCount = 16, themeId = 'snakes', name = '3D Cube', challenge = 0) {
    const rand = rng(seed);
    const pieces = [];
    const occ = new Map();
    const reservedRay = new Set();
    const faceCount = [0, 0, 0, 0, 0, 0];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    const maxAttempts = targetCount * 65;
    for (let att = 0; att < maxAttempts && pieces.length < targetCount; att++) {
      let minC = Infinity, candidatesF = [];
      for (let f = 0; f < 6; f++) {
        if (faceCount[f] < minC) { minC = faceCount[f]; candidatesF = [f]; }
        else if (faceCount[f] === minC) candidatesF.push(f);
      }
      const hf = (att < targetCount * 2 || rand() < 0.72)
        ? candidatesF[Math.floor(rand() * candidatesF.length)]
        : Math.floor(rand() * 6);
      const hr = Math.floor(rand() * n);
      const hc = Math.floor(rand() * n);
      const hk = cellKey(hf, hr, hc, n);
      if (occ.has(hk) || reservedRay.has(hk)) continue;

      const dOrder = dirs.slice();
      // The order of comparator calls in sort() differs between WebViews.
      for (let k = dOrder.length - 1; k > 0; k--) {
        const j = Math.floor(rand() * (k + 1));
        [dOrder[k],dOrder[j]] = [dOrder[j],dOrder[k]];
      }
      // Prioritize occupied exit rays, retaining the seeded shuffle for ties.
      // Reserved rays still prevent later pieces from reversing dependencies.
      if (challenge && rand() < challenge) {
        const score = ([dr,dc]) => {
          let total = 0;
          for (let r=hr+dr,c=hc+dc;r>=0&&r<n&&c>=0&&c<n;r+=dr,c+=dc) {
            if (occ.has(cellKey(hf,r,c,n))) total++;
          }
          return total;
        };
        dOrder.sort((a,b)=>score(b)-score(a));
      }
      let built = null;
      for (const [dr, dc] of dOrder) {
        const rayKeys = [];
        let rr = hr + dr, rc = hc + dc;
        while (rr >= 0 && rr < n && rc >= 0 && rc < n) {
          rayKeys.push(cellKey(hf, rr, rc, n));
          rr += dr; rc += dc;
        }
        const raySet = new Set(rayKeys);

        const wantLen = 2 + Math.floor(rand() * (challenge >= 0.65 && pieces.length < targetCount*0.38 ? 5 : n >= 4 ? 3 : 2));
        const rev = [{ f: hf, r: hr, c: hc }];
        const used = new Set([hk]);
        let cur = { f: hf, r: hr, c: hc };
        let backDr = -dr, backDc = -dc;
        const allowWrap = pieces.length >= 2 && rand() < 0.42 + challenge * 0.36;

        for (let step = 1; step < wantLen; step++) {
          const choices = [[backDr, backDc]];
          for (const d of dirs) if (d[0] !== backDr || d[1] !== backDc) choices.push(d);
          if (step > 1 && rand() < 0.48 && choices.length > 2) {
            const swap = 1 + Math.floor(rand() * (choices.length - 1));
            [choices[0], choices[swap]] = [choices[swap], choices[0]];
          }
          let moved = false;
          const stepDirs = step === 1 ? [[backDr, backDc]] : choices;
          for (const [sdr, sdc] of stepDirs) {
            const nx = stepCell(cur.f, cur.r, cur.c, sdr, sdc, n);
            if (nx.wrapped && !allowWrap) continue;
            const nk = cellKey(nx.f, nx.r, nx.c, n);
            if (occ.has(nk) || reservedRay.has(nk) || raySet.has(nk) || used.has(nk)) continue;
            rev.push({ f: nx.f, r: nx.r, c: nx.c });
            used.add(nk);
            cur = { f: nx.f, r: nx.r, c: nx.c };
            backDr = nx.dr; backDc = nx.dc;
            moved = true;
            break;
          }
          if (!moved) break;
        }
        if (rev.length >= 2) {
          built = { cells: rev.reverse(), rayKeys };
          break;
        }
      }
      if (!built) continue;
      for (const c of built.cells) {
        occ.set(cellKey(c.f, c.r, c.c, n), pieces.length);
        faceCount[c.f]++;
      }
      for (const rk of built.rayKeys) reservedRay.add(rk);
      pieces.push(built.cells);
    }
    const board = compileBoard(n, pieces, { themeId, name });
    const sol = solveBoard(board);
    if (!sol.solved) throw Error('Generated cube puzzle unsolvable');
    return board;
  }

  const SHOWCASE_SPECS = [
    { level: 1, themeId: 'snakes', name: 'Slither Cube 3D', n: 3, count: 10, seed: 1011 },
    { level: 2, themeId: 'jelly',  name: 'Squish Out 3D',   n: 4, count: 14, seed: 2027 },
    { level: 3, themeId: 'trains', name: 'Metro Unjam 3D',  n: 4, count: 15, seed: 3039 },
    { level: 4, themeId: 'cyber',  name: 'Cyber Flux 3D',   n: 4, count: 16, seed: 4043 },
    { level: 5, themeId: 'cables', name: 'Untangle 3D',     n: 4, count: 16, seed: 5059 }
  ];

  function getLevel(index, skinOverride = 'auto', legacy = false) {
    const themeOrder = THEMES.map(t => t.id);
    if (index < SHOWCASE_SPECS.length) {
      const sp = SHOWCASE_SPECS[index];
      const themeId = skinOverride !== 'auto' && themeOrder.includes(skinOverride) ? skinOverride : sp.themeId;
      const tInfo = THEMES.find(t => t.id === themeId) || THEMES[0];
      return generate(sp.seed, sp.n, sp.count, themeId, tInfo.title);
    }
    const themeId = skinOverride !== 'auto' && themeOrder.includes(skinOverride)
      ? skinOverride
      : themeOrder[index % themeOrder.length];
    const tInfo = THEMES.find(t => t.id === themeId) || THEMES[0];
    // Keep the introductory sequence stable. Grow the face and occupancy in stages.
    const band = legacy || index < 20 ? 0 : index < 60 ? 1 : index < 180 ? 2 : index < 600 ? 3 : 4;
    const n = 4 + band;
    const start = [5,20,60,180,600][band];
    const target = [16,26,38,52,68][band];
    const cap = [24,35,51,67,90][band];
    const count = Math.min(cap, target + Math.floor((index-start)/[1,4,8,25,22][band]));
    const challenge = legacy ? 0 : Math.min(0.96, 0.12 + Math.log2(index/5)*0.12);
    // At larger sizes, favor boards with longer chains, not just more pieces.
    const trials = band === 4 ? 3 : 1;
    let b, best = -1;
    for (let trial = 0; trial < trials; trial++) {
      const candidate = generate(7100 + index*97 + trial*104729, n, count, themeId, tInfo.title,challenge);
      const depth = [];
      for (const id of solveBoard(candidate).order) {
        depth[id] = 1 + Math.max(0, ...candidate.blockers[id].map(k=>depth[k]));
      }
      const score = Math.max(...depth)*3 + candidate.pieces.length + candidate.blockers.filter(a=>a.length).length;
      if (score > best) { best = score; b = candidate; }
    }
    b.mixOffset = index % THEMES.length;
    return b;
  }

  function restore(sig, candidate) {
    const match = typeof sig === 'string' && sig.length < 65536 && /^r1:([3-8]):(.+)$/.exec(sig);
    if (!match) throw Error('Invalid cube save');
    const n = Number(match[1]), raw = JSON.parse(match[2]);
    if (!Array.isArray(raw) || !raw.length || raw.length > 3*n*n) throw Error('Invalid piece count');
    const paths = raw.map(path => {
      if (!Array.isArray(path) || path.length < 2 || path.length > 6) throw Error('Invalid path');
      const cells = path.map(k => {
        if (!Number.isInteger(k) || k < 0 || k >= 6*n*n) throw Error('Invalid cell');
        return {f:Math.floor(k/(n*n)),r:Math.floor(k/n)%n,c:k%n};
      });
      for (let i=1;i<cells.length;i++) {
        const a=cells[i-1], b=cells[i];
        if (![[1,0],[-1,0],[0,1],[0,-1]].some(([dr,dc])=>{
          const q=stepCell(a.f,a.r,a.c,dr,dc,n);
          return q.f===b.f && q.r===b.r && q.c===b.c;
        })) throw Error('Invalid cube turn');
      }
      return cells;
    });
    const b = compileBoard(n,paths,candidate);
    if (!solveBoard(b).solved) throw Error('Blocked cube');
    b.mixOffset = candidate.mixOffset;
    return b;
  }

  function initialState(board, mode = 'cube3d') {
    return {
      live: board.pieces.map(() => true),
      lives: 3,
      unlimited: mode === 'zen',
      paused: false,
      history: [],
      serial: 0
    };
  }

  function dispatch(board, state, cmd) {
    if (cmd.seq !== state.serial + 1) return { state, event: 'ignored', blocker: -1 };
    if (cmd.type === 'pause') return { state: { ...state, paused: true, serial: state.serial + 1 }, event: 'paused', blocker: -1 };
    if (cmd.type === 'resume') return { state: { ...state, paused: false, serial: state.serial + 1 }, event: 'resumed', blocker: -1 };
    if (cmd.type === 'restart') return { state: { ...initialState(board, state.unlimited ? 'zen' : 'cube3d'), serial: state.serial + 1 }, event: 'restarted', blocker: -1 };
    if (cmd.type === 'undo') {
      if (!state.history.length || state.paused || state.lives === 0) return { state, event: 'ignored', blocker: -1 };
      const last = state.history[state.history.length - 1];
      const live = state.live.slice();
      if (last.removed) live[last.id] = true;
      return {
        state: { ...state, live, lives: last.lives, history: state.history.slice(0, -1), serial: state.serial + 1 },
        event: 'undone',
        blocker: -1
      };
    }
    if (cmd.type === 'attempt') {
      if (state.paused || state.lives === 0 || !state.live.includes(true)) return { state, event: 'ignored', blocker: -1 };
      const id = cmd.id;
      if (!Number.isInteger(id) || id < 0 || id >= board.pieces.length || !state.live[id]) return { state, event: 'ignored', blocker: -1 };
      let blocker = -1;
      for (const rc of board.pieces[id].ray) {
        const occ = board.pieces.findIndex((p, idx) => state.live[idx] && p.cells.some(c => c.f === rc.f && c.r === rc.r && c.c === rc.c));
        if (occ >= 0) { blocker = occ; break; }
      }
      if (blocker >= 0) {
        const lives = state.unlimited ? state.lives : Math.max(0, state.lives - 1);
        return {
          state: { ...state, lives, history: [...state.history, { id, removed: false, lives: state.lives }], serial: state.serial + 1 },
          event: 'blocked',
          blocker
        };
      }
      const live = state.live.slice();
      live[id] = false;
      return {
        state: { ...state, live, history: [...state.history, { id, removed: true, lives: state.lives }], serial: state.serial + 1 },
        event: 'removed',
        blocker: -1
      };
    }
    return { state, event: 'ignored', blocker: -1 };
  }

  function explainHint(board, state) {
    for (let id = 0; id < board.pieces.length; id++) {
      if (!state.live[id]) continue;
      if (board.blockers[id].every(b => !state.live[b])) {
        const unlocks = board.unlocks[id].filter(u => state.live[u] && board.blockers[u].every(b => b === id || !state.live[b]));
        const faceName = FACES[board.pieces[id].cells.at(-1).f].name;
        return {
          id,
          face: board.pieces[id].cells.at(-1).f,
          unlocks,
          reason: unlocks.length
            ? `Tap piece ${id + 1} on the ${faceName} face — freeing it opens ${unlocks.length} blocked path${unlocks.length > 1 ? 's' : ''}!`
            : `Look at the ${faceName} face: piece ${id + 1} has a completely clear exit.`
        };
      }
    }
    return { id: -1, face: 0, unlocks: [], reason: '' };
  }

  // ---- Color & Coordinate Helpers ----
  const SURFACE_H = 0.0; // Flush on the smooth seamless beveled cube faces (zero clunky grid boxes!)
  const PAD = 0.78;

  function hexToRgb01(hex) {
    const c = parseInt(hex.slice(1), 16);
    return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
  }
  function mixRgb01(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function gridUV(cell, n) {
    return [
      (((cell.c + 0.5) / n) * 2 - 1) * PAD,
      (((cell.r + 0.5) / n) * 2 - 1) * PAD
    ];
  }

  function cellPoint3D(cell, n, height = SURFACE_H) {
    const F = FACES[cell.f];
    const [u, v] = gridUV(cell, n);
    return add(scale(F.N, 1 + height), add(scale(F.U, u), scale(F.V, v)));
  }

  function buildSmoothSpine3D(piece, n, height = SURFACE_H) {
    const raw = piece.cells;
    const pts = [], normals = [];
    const pushPt = (p, nr) => {
      if (pts.length && Math.hypot(p[0] - pts.at(-1)[0], p[1] - pts.at(-1)[1], p[2] - pts.at(-1)[2]) < 0.002) return;
      pts.push(p); normals.push(nr);
    };

    const headCell = raw[raw.length - 1];
    const HF = FACES[headCell.f];
    const exitDir = norm(add(scale(HF.U, piece.dir.dc), scale(HF.V, piece.dir.dr)));
    const unitS = (PAD * 2) / n;

    for (let i = 0; i < raw.length; i++) {
      const c0 = raw[i];
      const p0 = cellPoint3D(c0, n, height);
      const n0 = FACES[c0.f].N;
      if (i === 0) pushPt(p0, n0);

      if (i > 0 && i < raw.length - 1) {
        const cPrev = raw[i - 1], cNext = raw[i + 1];
        if (cPrev.f === c0.f && c0.f === cNext.f) {
          const pPrev = cellPoint3D(cPrev, n, height);
          const pNext = cellPoint3D(cNext, n, height);
          const d1 = sub(p0, pPrev), d2 = sub(pNext, p0);
          if (dot(norm(d1), norm(d2)) < 0.5) {
            const pA = lerp3(p0, pPrev, 0.40);
            const pB = lerp3(p0, pNext, 0.40);
            for (let s = 0; s <= 6; s++) {
              const t = s / 6, it = 1 - t;
              const qPt = [
                it * it * pA[0] + 2 * it * t * p0[0] + t * t * pB[0],
                it * it * pA[1] + 2 * it * t * p0[1] + t * t * pB[1],
                it * it * pA[2] + 2 * it * t * p0[2] + t * t * pB[2]
              ];
              pushPt(qPt, n0);
            }
          } else {
            pushPt(p0, n0);
          }
        } else {
          pushPt(p0, n0);
        }
      }

      if (i < raw.length - 1) {
        const c1 = raw[i + 1];
        if (c0.f !== c1.f) {
          const p1 = cellPoint3D(c1, n, height);
          const n1 = FACES[c1.f].N;
          // Follow the actual bevel instead of cutting through the solid corner.
          const eAxis = cross(n0,n1);
          const edge = scale(eAxis,0.5 * dot(add(p0,p1), eAxis));
          const center = add(edge,scale(add(n0,n1),0.94));
          for (let j = 0; j <= 10; j++) {
            const angle = Math.PI * j / 20;
            const nr = add(scale(n0,Math.cos(angle)),scale(n1,Math.sin(angle)));
            pushPt(add(center,scale(nr,height + 0.06)),nr);
          }
          pushPt(p1, n1);
          if (i === raw.length - 2) {
            pushPt(add(p1, scale(exitDir, unitS * 0.045)), n1);
          }
        } else if (i === raw.length - 2) {
          const p1 = cellPoint3D(c1, n, height);
          const pEnd = add(p1, scale(exitDir, unitS * 0.045));
          const inDir = norm(sub(p1, p0));
          if (dot(inDir, exitDir) < 0.85) {
            // Smooth in-cell curve so body & head align tangentially along exitDir
            const pStart = lerp3(p0, p1, 0.35);
            const pCtrl = sub(p1, scale(exitDir, unitS * 0.14));
            for (let s = 1; s <= 5; s++) {
              const t = s / 5, it = 1 - t;
              pushPt([
                it * it * pStart[0] + 2 * it * t * pCtrl[0] + t * t * p1[0],
                it * it * pStart[1] + 2 * it * t * pCtrl[1] + t * t * p1[1],
                it * it * pStart[2] + 2 * it * t * pCtrl[2] + t * t * p1[2]
              ], n0);
            }
          } else {
            pushPt(lerp3(p0, p1, 0.33), n0);
            pushPt(lerp3(p0, p1, 0.67), n0);
            pushPt(p1, n0);
          }
          pushPt(pEnd, n0);
        }
      }
    }

    return { pts, normals, headFace: headCell.f, exitDir, headNormal: HF.N };
  }

  /**
   * Arc-length sampler for genuine path-following escape animations (snakes slither, trains follow rails, cords retract).
   */
  function prepareTravel3D(sp) {
    const extPts = sp.pts.slice();
    const extNormals = sp.normals.slice();
    const tail = extPts.at(-1);
    const totalExit = 8.0;
    const steps = 56;
    for (let s = 1; s <= steps; s++) {
      extPts.push(add(tail, scale(sp.exitDir, (s / steps) * totalExit)));
      extNormals.push(sp.headNormal);
    }
    const offs = [0];
    for (let i = 1; i < extPts.length; i++) {
      offs.push(offs[i - 1] + Math.hypot(extPts[i][0] - extPts[i - 1][0], extPts[i][1] - extPts[i - 1][1], extPts[i][2] - extPts[i - 1][2]));
    }
    const bodyLen = offs[sp.pts.length - 1];

    function sampleAt(dist) {
      let lo = 1, hi = offs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (offs[mid] < dist) lo = mid + 1; else hi = mid;
      }
      const d0 = offs[lo - 1], d1 = offs[lo];
      const f = d1 > d0 ? Math.max(0, Math.min(1, (dist - d0) / (d1 - d0))) : 0;
      return { p: lerp3(extPts[lo - 1], extPts[lo], f), n: norm(lerp3(extNormals[lo - 1], extNormals[lo], f)), idx: lo };
    }

    return {
      bodyLen,
      sample(travelDist, waveAmp = 0, wavePhase = 0, unplugLift = 0) {
        const startD = travelDist;
        const endD = Math.min(offs.at(-1), travelDist + bodyLen);
        const s0 = sampleAt(startD), s1 = sampleAt(endD);
        const pts = [s0.p], normals = [s0.n];
        for (let i = s0.idx; i < s1.idx; i++) {
          if (offs[i] > startD + 0.002 && offs[i] < endD - 0.002) {
            pts.push(extPts[i]);
            normals.push(extNormals[i]);
          }
        }
        pts.push(s1.p); normals.push(s1.n);
        if (pts.length < 2) return sp;
        if (waveAmp > 0 || unplugLift > 0) {
          for (let i = 0; i < pts.length; i++) {
            const nr = normals[i];
            const tan = i < pts.length - 1 ? norm(sub(pts[i + 1], pts[i])) : sp.exitDir;
            const side = norm(cross(nr, tan));
            const fProg = i / Math.max(1, pts.length - 1);
            const s = fProg * 9.0;
            const waveFade = i >= pts.length - 2 ? 0.25 : 1.0;
            const w = waveAmp * waveFade * Math.sin(s - wavePhase);
            pts[i] = add(pts[i], add(scale(side, w), scale(nr, unplugLift)));
          }
        }
        return { pts, normals, headFace: sp.headFace, exitDir: sp.exitDir, headNormal: sp.headNormal };
      }
    };
  }

  // ---- High-Poly 3D Mesh Builder (15 floats/vert) ----
  function createMeshBuilder() {
    const verts = [];
    const idx = [];
    let vCount = 0;

    function pushV(p, n, c, uv, mat) {
      verts.push(
        p[0], p[1], p[2],
        n[0], n[1], n[2],
        c[0], c[1], c[2],
        uv[0], uv[1],
        mat[0], mat[1], mat[2], mat[3]
      );
      return vCount++;
    }

    function addTri(p0, p1, p2, n0, n1, n2, c, mat, uv0 = [0, 0], uv1 = [0, 0], uv2 = [0, 0]) {
      const a = pushV(p0, n0, c, uv0, mat);
      const b = pushV(p1, n1, c, uv1, mat);
      const d = pushV(p2, n2, c, uv2, mat);
      idx.push(a, b, d);
    }

    function addQuad(p0, p1, p2, p3, n, c, mat, uv00 = [0, 0], uv10 = [0, 0], uv11 = [0, 0], uv01 = [0, 0], aoBot = null) {
      const nrm = n || norm(cross(sub(p1, p0), sub(p3, p0)));
      const mBot = aoBot ? [mat[0], mat[1], mat[2], aoBot] : mat;
      const a = pushV(p0, nrm, c, uv00, mBot);
      const b = pushV(p1, nrm, c, uv10, mBot);
      const d = pushV(p2, nrm, c, uv11, mat);
      const e = pushV(p3, nrm, c, uv01, mat);
      idx.push(a, b, d, a, d, e);
    }

    function toW(origin, T, B, N, f, s, h) {
      return add(origin, add(scale(T, f), add(scale(B, s), scale(N, h))));
    }

    function addBox(origin, T, B, N, f0, f1, s0, s1, h0, h1, c, mat, bevel = 0, aoBot = 0.58) {
      const pts = [
        toW(origin, T, B, N, f0, s0, h0),
        toW(origin, T, B, N, f1, s0, h0),
        toW(origin, T, B, N, f1, s1, h0),
        toW(origin, T, B, N, f0, s1, h0),
        toW(origin, T, B, N, f0 + bevel, s0 + bevel, h1),
        toW(origin, T, B, N, f1 - bevel, s0 + bevel, h1),
        toW(origin, T, B, N, f1 - bevel, s1 - bevel, h1),
        toW(origin, T, B, N, f0 + bevel, s1 - bevel, h1)
      ];
      addQuad(pts[4], pts[5], pts[6], pts[7], N, c, mat);
      addQuad(pts[3], pts[2], pts[1], pts[0], scale(N, -1), c, [mat[0], mat[1], mat[2], aoBot]);
      addQuad(pts[0], pts[1], pts[5], pts[4], bevel ? null : scale(B, -1), c, mat, [0, 0], [0, 0], [0, 0], [0, 0], aoBot);
      addQuad(pts[2], pts[3], pts[7], pts[6], bevel ? null : B, c, mat, [0, 0], [0, 0], [0, 0], [0, 0], aoBot);
      addQuad(pts[1], pts[2], pts[6], pts[5], bevel ? null : T, c, mat, [0, 0], [0, 0], [0, 0], [0, 0], aoBot);
      addQuad(pts[3], pts[0], pts[4], pts[7], bevel ? null : scale(T, -1), c, mat, [0, 0], [0, 0], [0, 0], [0, 0], aoBot);
    }

    function addSphere(center, rad, rings, segs, c, mat, squashTBN = [1, 1, 1], faceN = null, T = [1, 0, 0], B = [0, 1, 0], N = [0, 0, 1]) {
      const base = vCount;
      for (let r = 0; r <= rings; r++) {
        const phi = (r / rings) * Math.PI;
        const nz = Math.cos(phi), sr = Math.sin(phi);
        for (let s = 0; s <= segs; s++) {
          const th = (s / segs) * Math.PI * 2;
          const nt = sr * Math.cos(th), nb = sr * Math.sin(th);
          const pos = add(center, add(scale(T, nt * rad * squashTBN[0]), add(scale(B, nb * rad * squashTBN[1]), scale(N, nz * rad * squashTBN[2]))));
          const nrm = norm(add(scale(T, nt / squashTBN[0]), add(scale(B, nb / squashTBN[1]), scale(N, nz / squashTBN[2]))));
          const ao = faceN ? Math.max(0.45, Math.min(1.0, 0.74 + dot(nrm, faceN) * 0.30)) : mat[3];
          pushV(pos, nrm, c, [s / segs, r / rings], [mat[0], mat[1], mat[2], ao]);
        }
      }
      const stride = segs + 1;
      for (let r = 0; r < rings; r++) {
        for (let s = 0; s < segs; s++) {
          const i0 = base + r * stride + s, i1 = i0 + 1, i2 = i0 + stride, i3 = i2 + 1;
          idx.push(i0, i1, i2, i1, i3, i2);
        }
      }
    }

    function addTorus(center, T, B, N, majorR, minorR, segsU, segsV, c, mat) {
      const base = vCount;
      for (let i = 0; i <= segsU; i++) {
        const u = (i / segsU) * Math.PI * 2;
        const cu = Math.cos(u), su = Math.sin(u);
        const radDir = add(scale(T, cu), scale(N, su));
        const ringCtr = add(center, scale(radDir, majorR));
        for (let j = 0; j <= segsV; j++) {
          const v = (j / segsV) * Math.PI * 2;
          const nrm = norm(add(scale(radDir, Math.cos(v)), scale(B, Math.sin(v))));
          const pos = add(ringCtr, scale(nrm, minorR));
          pushV(pos, nrm, c, [i / segsU, j / segsV], mat);
        }
      }
      const stride = segsV + 1;
      for (let i = 0; i < segsU; i++) {
        for (let j = 0; j < segsV; j++) {
          const i0 = base + i * stride + j, i1 = i0 + 1, i2 = i0 + stride, i3 = i2 + 1;
          idx.push(i0, i1, i2, i1, i3, i2);
        }
      }
    }

    /**
     * Sweeps an arbitrary 2D cross-section profile along a 3D spine anchored to surface normals (zero twist!).
     */
    function addProfileSweep(pts, normals, ringCount, profileFn, capTail = true, capHead = true) {
      if (pts.length < 2) return;
      const ringVerts = [];
      let arcLen = 0, prevB = null;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) arcLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
        const tRaw = i === 0 ? sub(pts[1], pts[0]) : i === pts.length - 1 ? sub(pts[i], pts[i - 1]) : sub(pts[i + 1], pts[i - 1]);
        const T = norm(tRaw);
        const N = normals[i];
        let B = cross(N, T);
        if (Math.hypot(B[0], B[1], B[2]) < 0.08) B = prevB ? sub(prevB, scale(T, dot(prevB, T))) : cross([0, 1, 0], T);
        if (Math.hypot(B[0], B[1], B[2]) < 0.08) B = cross([1, 0, 0], T);
        B = norm(B);
        const NOrtho = norm(cross(T, B));
        prevB = B;

        const samples = profileFn(i, pts.length, arcLen);
        const row = [];
        for (let k = 0; k < samples.length; k++) {
          const [sOff, hOff, nrmLocal, col, mat, uvU] = samples[k];
          const p = add(pts[i], add(scale(B, sOff), scale(NOrtho, hOff)));
          const wn = norm(add(scale(B, nrmLocal[0]), scale(NOrtho, nrmLocal[1])));
          row.push(pushV(p, wn, col, [uvU ?? (k / (samples.length - 1)), arcLen * 5.0], mat));
        }
        ringVerts.push(row);
      }
      for (let i = 0; i < ringVerts.length - 1; i++) {
        const r0 = ringVerts[i], r1 = ringVerts[i + 1];
        for (let k = 0; k < r0.length - 1; k++) {
          idx.push(r0[k], r0[k + 1], r1[k + 1], r0[k], r1[k + 1], r1[k]);
        }
      }
      if (capTail) {
        const tTail = norm(sub(pts[0], pts[1]));
        const s0 = profileFn(0, pts.length, 0);
        const tipV = pushV(add(pts[0], scale(tTail, 0.014)), tTail, s0[0][3], [0.5, 0], s0[0][4]);
        for (let k = 0; k < ringVerts[0].length - 1; k++) idx.push(tipV, ringVerts[0][k + 1], ringVerts[0][k]);
      }
      if (capHead) {
        const tHead = norm(sub(pts.at(-1), pts.at(-2)));
        const sL = profileFn(pts.length - 1, pts.length, arcLen);
        const headV = pushV(add(pts.at(-1), scale(tHead, 0.012)), tHead, sL[0][3], [0.5, 1], sL[0][4]);
        const lastRow = ringVerts.at(-1);
        for (let k = 0; k < lastRow.length - 1; k++) idx.push(headV, lastRow[k], lastRow[k + 1]);
      }
    }

    function finish() {
      return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
    }
    return { addTri, addQuad, addBox, addSphere, addTorus, addProfileSweep, toW, finish };
  }

  // ---- Build Seamless Chamfered Solid 3D Cube (ZERO ugly square grid boxes!) ----
  function buildCoreMesh(n, theme) {
    const mb = createMeshBuilder();
    const baseC = hexToRgb01(theme.cubeTop);
    const edgeC = hexToRgb01(theme.cubeEdge);
    const faceMat = [36.0, 0.045, 0.44, 0.61];
    const bevMat = [56.0, 0.15, 0.32, 0.66];

    const B = 0.94; // inner flat span before 45-deg chamfered bevel edge
    const H = 1.00; // outer surface

    // 1. Six smooth seamless beveled face plates
    for (const F of FACES) {
      const p0 = add(scale(F.N, H), add(scale(F.U, -B), scale(F.V, -B)));
      const p1 = add(scale(F.N, H), add(scale(F.U, B), scale(F.V, -B)));
      const p2 = add(scale(F.N, H), add(scale(F.U, B), scale(F.V, B)));
      const p3 = add(scale(F.N, H), add(scale(F.U, -B), scale(F.V, B)));
      mb.addQuad(p0, p1, p2, p3, F.N, baseC, faceMat);

      // Subtle minimal flush hardware details ONLY (zero tile box frames!)
      const cellSpan = (PAD * 2) / n;
      const halfT = cellSpan * 0.5;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const [uc, vc] = gridUV({ f: F.id, r, c }, n);
          const origin = add(scale(F.N, H), add(scale(F.U, uc), scale(F.V, vc)));
          if (theme.id === 'trains') {
            // Sleek flush twin steel rails across lanes
            const railCol = [0.78, 0.82, 0.87];
            const railMat = [70.0, 0.35, 0.28, 0.65];
            for (const off of [-halfT * 0.22, halfT * 0.22]) {
              mb.addBox(origin, F.U, F.V, F.N, -halfT, halfT, off - halfT*0.025, off + halfT*0.025, 0.0, 0.005, railCol, railMat);
              mb.addBox(origin, F.U, F.V, F.N, off - halfT*0.025, off + halfT*0.025, -halfT, halfT, 0.0, 0.005, railCol, railMat);
            }
          } else if (theme.id === 'cables') {
            // Dainty machined aluminum jack port ring at each node
            const rimCol = [0.55, 0.57, 0.61];
            const holeCol = [0.10, 0.10, 0.12];
            const sRad = halfT * 0.23;
            const segs = 12;
            for (let k = 0; k < segs; k++) {
              const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2;
              const q0 = mb.toW(origin, F.U, F.V, F.N, Math.cos(a0) * sRad * 0.56, Math.sin(a0) * sRad * 0.56, 0.004);
              const q1 = mb.toW(origin, F.U, F.V, F.N, Math.cos(a0) * sRad, Math.sin(a0) * sRad, 0.003);
              const q2 = mb.toW(origin, F.U, F.V, F.N, Math.cos(a1) * sRad, Math.sin(a1) * sRad, 0.003);
              const q3 = mb.toW(origin, F.U, F.V, F.N, Math.cos(a1) * sRad * 0.56, Math.sin(a1) * sRad * 0.56, 0.004);
              mb.addQuad(q0, q1, q2, q3, F.N, rimCol, [110, 1.0, 0, 0.95]);
              const ctr = mb.toW(origin, F.U, F.V, F.N, 0, 0, 0.001);
              mb.addTri(ctr, q0, q3, F.N, F.N, F.N, holeCol, [12, 0.1, 0, 0.4]);
            }
          } else if (theme.id === 'cyber') {
            // Subtle micro-circuit hairline crosshair traces (non-distracting!)
            const traceC = [0.06, 0.24, 0.34];
            const traceMat = [32, 0.3, 0.25, 0.85];
            mb.addBox(origin, F.U, F.V, F.N, -halfT * 0.5, halfT * 0.5, -0.004, 0.004, 0.0, 0.002, traceC, traceMat);
            mb.addBox(origin, F.U, F.V, F.N, -0.004, 0.004, -halfT * 0.5, halfT * 0.5, 0.0, 0.002, traceC, traceMat);
            mb.addBox(origin, F.U, F.V, F.N, -0.009, 0.009, -0.009, 0.009, 0.0, 0.003, [0.10, 0.44, 0.58], [48, 0.4, 0.45, 0.9]);
          } else {
            // Subtle flush dimple dot marker
            const dotC = mixRgb01(baseC, [0.35, 0.28, 0.55], 0.18);
            mb.addBox(origin, F.U, F.V, F.N, -0.011, 0.011, -0.011, 0.011, 0.0, 0.002, dotC, faceMat);
          }
        }
      }
    }

    // 2. 12 Chamfered Bevel Edges + 8 Bevel Corner Triangles (watertight closed cube!)
    const edges = [
      // X-axis edges (y, z in +/-1)
      [[0, 1, 1], [1, 0, 0]], [[0, -1, 1], [1, 0, 0]], [[0, 1, -1], [1, 0, 0]], [[0, -1, -1], [1, 0, 0]],
      // Y-axis edges
      [[1, 0, 1], [0, 1, 0]], [[-1, 0, 1], [0, 1, 0]], [[1, 0, -1], [0, 1, 0]], [[-1, 0, -1], [0, 1, 0]],
      // Z-axis edges
      [[1, 1, 0], [0, 0, 1]], [[-1, 1, 0], [0, 0, 1]], [[1, -1, 0], [0, 0, 1]], [[-1, -1, 0], [0, 0, 1]]
    ];
    for (const [signs, axis] of edges) {
      const a0 = axis.map((v, i) => v ? -B : signs[i]);
      const a1 = axis.map((v, i) => v ? B : signs[i]);
      // Offset inward by (1-B) along the two non-axis directions
      const idxN = [];
      for (let i = 0; i < 3; i++) if (!axis[i]) idxN.push(i);
      const q0 = a0.slice(); q0[idxN[0]] *= B; q0[idxN[1]] *= H;
      const q1 = a1.slice(); q1[idxN[0]] *= B; q1[idxN[1]] *= H;
      const q2 = a1.slice(); q2[idxN[0]] *= H; q2[idxN[1]] *= B;
      const q3 = a0.slice(); q3[idxN[0]] *= H; q3[idxN[1]] *= B;
      const nrm = norm(signs);
      mb.addQuad(q0, q1, q2, q3, nrm, edgeC, bevMat);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const pX = [sx * H, sy * B, sz * B];
      const pY = [sx * B, sy * H, sz * B];
      const pZ = [sx * B, sy * B, sz * H];
      const nrm = norm([sx, sy, sz]);
      mb.addTri(pX, pY, pZ, nrm, nrm, nrm, edgeC, bevMat);
    }

    return mb.finish();
  }

  // ---- Build High-Poly Realistic 3D Piece Mesh from Any Spine (Used for Both Static & Path-Following Flight!) ----
  function buildPieceMeshFromSpine(sp, n, theme, col, pieceId) {
    const mb = createMeshBuilder();
    const cTop = hexToRgb01(col.top);
    const cSide = hexToRgb01(col.side);
    const cHi = hexToRgb01(col.hi);
    const cAcc = hexToRgb01(col.accent);
    const unitS = (PAD * 2) / n;

    const pts = sp.pts, normals = sp.normals;
    if (pts.length < 2) return mb.finish();
    // Thin graded contact bands lie on the face under each static piece.
    // Keep them out of the dynamic mesh so they never travel off the cube.
    if (sp.contact) {
      const faceColor = hexToRgb01(theme.cubeTop);
      const width = unitS * (theme.id === 'trains' ? 0.31 : 0.24);
      for (let i = 1; i < pts.length; i++) {
        const nr = normals[i];
        if (dot(nr,normals[i-1]) < 0.9999) continue;
        const project = p => add(p, scale(nr,1.001 - dot(p,nr)));
        const a = project(pts[i-1]), b = project(pts[i]);
        const side = norm(cross(nr,sub(b,a)));
        for (const sign of [-1,1]) {
          const v = scale(side,sign * width);
          const taper = t => theme.id === 'snakes' ? Math.min(1, 0.36 + 1.83 * t / (pts.length - 1)) : 1;
          mb.addQuad(a,b,add(b,scale(v,taper(i))),add(a,scale(v,taper(i-1))),nr,faceColor,[36,0.045,0.44,0.61],
            [0,0],[0,0],[0,0],[0,0],0.42);
        }
      }
    }
    const origin = pts.at(-1), N = sp.headNormal, T = sp.exitDir, B = norm(cross(N, T));

    if (theme.id === 'snakes') {
      // HIGH-POLY REALISTIC 3D VIPER: 20-sided oval-belly profile, dorsal markings, cream belly, sculpted 5-ring lofted head & slit reptilian eyes!
      const R = unitS * 0.226;
      const bellyCol = mixRgb01(cTop, [0.97, 0.94, 0.85], 0.72);
      const dorsalDark = mixRgb01(cTop, [0.05, 0.06, 0.08], 0.42);
      const mat = [60.0, 0.54, 0.0, 1.0];
      const N_RING = 18;
      let bodyLength = 0;
      for (let i=1; i<pts.length; i++) bodyLength += Math.hypot(...sub(pts[i],pts[i-1]));

      mb.addProfileSweep(pts, normals, N_RING, (i, len, arc) => {
        const f = arc / bodyLength;
        // Smooth organic anatomical taper: narrow tail -> thick mid -> slightly slender neck
        const taper = f < 0.35 ? 0.15 + 0.85 * Math.sin(f / 0.35 * Math.PI/2)
          : f > 0.84 ? 1.0 - 0.25 * ((f - 0.84) / 0.16)
          : 1.0 + Math.sin(f * Math.PI) * 0.08;
        const rx = R * taper;
        const ry = R * 0.82 * taper;
        const ring = [];
        const band = 0.5 + 0.5 * Math.sin(arc * 24.0);
        for (let k = 0; k <= N_RING; k++) {
          const a = (k / N_RING) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          // Belly is bottom half (sa < -0.15)
          const bellyMix = Math.max(0, Math.min(1, (-sa - 0.05) * 2.2));
          const topMark = Math.max(0, sa) * band;
          let vc = mixRgb01(cTop, dorsalDark, topMark * 0.42);
          vc = mixRgb01(vc, bellyCol, bellyMix);
          const ao = Math.max(0.42, Math.min(1.0, 0.78 + sa * 0.26));
          ring.push([ca * rx, sa * ry - R * 0.72 * (1 - taper), [ca, sa], vc, [mat[0], mat[1], mat[2], ao], k / N_RING]);
        }
        return ring;
      }, true, true);

      // Sculpted Multi-Ring Viper Head Lofted Forward Along T (completely watertight & flush!)
      const hl = unitS * 0.365, hw = R * 1.34, hh = R * 0.90;
      const headPts = [
        mb.toW(origin, T, B, N, -hl * 0.12, 0, 0),
        mb.toW(origin, T, B, N, hl * 0.16, 0, hh * 0.08),
        mb.toW(origin, T, B, N, hl * 0.48, 0, hh * 0.04),
        mb.toW(origin, T, B, N, hl * 0.80, 0, -hh * 0.06),
        mb.toW(origin, T, B, N, hl * 1.00, 0, -hh * 0.14)
      ];
      const headW = [0.59, 1.06, 0.95, 0.66, 0.35];
      const headH = [0.76, 1.00, 0.86, 0.54, 0.26];
      mb.addProfileSweep(headPts, [N, N, N, N, N], N_RING, (i) => {
        const ring = [];
        for (let k = 0; k <= N_RING; k++) {
          const a = (k / N_RING) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const bellyMix = Math.max(0, Math.min(1, (-sa - 0.1) * 2.5));
          const vc = mixRgb01(cTop, bellyCol, bellyMix);
          const ao = Math.max(0.48, Math.min(1.0, 0.80 + sa * 0.24));
          ring.push([ca * hw * headW[i], sa * hh * headH[i], [ca, sa], vc, [96, 0.95, 0, ao], k / N_RING]);
        }
        return ring;
      }, true, true);

      // Realistic Glossy Amber Reptilian Eyes with Vertical Slit Pupils + Subtle Nostrils (no blocky boxes!)
      for (const sgn of [-1, 1]) {
        const ePos = mb.toW(origin, T, B, N, hl * 0.34, sgn * hw * 0.78, hh * 0.63);
        mb.addSphere(ePos, hw * 0.24, 8, 10, [0.98, 0.78, 0.18], [120, 1.15, 0.12, 1.0]);
        const pPos = mb.toW(origin, T, B, N, hl * 0.41, sgn * hw * 0.90, hh * 0.81);
        mb.addSphere(pPos, hw * 0.14, 6, 8, [0.03, 0.03, 0.04], [120, 1.1, 0, 1.0], [0.50, 0.8, 1.35], N, T, B, N);
        const glint = mb.toW(origin,T,B,N,hl*0.38,sgn*hw*0.86,hh*1.02);
        mb.addSphere(glint,hw*0.056,4,6,[1,1,0.94],[32,0.4,0.76,1]);
        const nostril = mb.toW(origin,T,B,N,hl*0.82,sgn*hw*0.26,hh*0.39);
        mb.addSphere(nostril,hw*0.063,4,6,[0.08,0.055,0.04],[32,0.2,0,1]);
      }
      // Subtle Crimson Forked Tongue tucked cleanly beneath snout
      const tCol = [0.96, 0.18, 0.40];
      const fork = mb.toW(origin,T,B,N,hl*1.15,0,-hh*0.31);
      for (const sign of [-1,1]) {
        const root = mb.toW(origin,T,B,N,hl*0.85,0,-hh*0.20);
        const tip = mb.toW(origin,T,B,N,hl*1.43,sign*hw*0.20,-hh*0.37);
        mb.addProfileSweep([root,fork,tip],[N,N,N],6,i=>Array.from({length:7},(_,k)=>{
          const a=k*Math.PI/3, r=hw*[0.066,0.045,0.009][i];
          return [r*Math.cos(a),r*Math.sin(a),[Math.cos(a),Math.sin(a)],tCol,[38,0.45,0.08,1],k/6];
        }));
      }

    } else if (theme.id === 'jelly') {
      // HIGH-POLY MERGED GUMMY MOCHI CATERPILLAR: Tightly overlapped candy spheres with glossy subsurface sheen
      const jMat = [76.0, 0.76, 0.12, 1.0];
      const jr = unitS * 0.255;
      const spacing = jr * 1.14;
      // Even arc-length spacing avoids beads popping in and out at bends.
      let ahead = 0;
      for (let i=1;i<pts.length;i++) {
        const delta = sub(pts[i],pts[i-1]);
        const length = Math.hypot(...delta);
        for (;ahead < length; ahead += spacing) {
          const f = ahead/length;
          const normal = norm(lerp3(normals[i-1],normals[i],f));
          const tangent = norm(delta);
          mb.addSphere(lerp3(pts[i-1],pts[i],f), jr, 10, 14, cTop, jMat,
            [1.04,1.04,0.84],normal,tangent,norm(cross(normal,tangent)),normal);
        }
        ahead -= length;
      }
      mb.addSphere(origin, jr * 1.12, 16, 20, cTop, jMat, [1.06, 1.04, 0.86], N, T, B, N);
      for (const sgn of [-1, 1]) {
        const ePos = mb.toW(origin, T, B, N, jr * 0.79, sgn * jr * 0.49, jr * 0.64);
        mb.addSphere(ePos, jr * 0.16, 8, 10, [0.06, 0.05, 0.10], [128, 1.2, 0, 1]);
        const gleam = mb.toW(origin,T,B,N,jr*0.835,sgn*jr*0.46,jr*0.78);
        mb.addSphere(gleam,jr*0.05,4,6,[1,1,1],[40,0.4,0.75,1]);
        const cPos = mb.toW(origin, T, B, N, jr * 0.54, sgn * jr * 0.86, jr * 0.40);
        mb.addSphere(cPos, jr * 0.18, 8, 10, [1.0, 0.42, 0.62], [48, 0.3, 0.12, 1]);
      }

    } else if (theme.id === 'trains') {
      // STREAMLINED SHINKANSEN BULLET TRAIN: Solid closed aerodynamic cross-section lofted outward!
      const hw = unitS * 0.26, ch = unitS * 0.245;
      const bodyMat = [108.0, 1.08, 0.0, 1.0];
      const glassMat = [128.0, 1.25, 0.12, 1.0];
      const silver = [0.84, 0.88, 0.92];
      const glassCol = [0.08, 0.12, 0.20];

      // Closed CCW cross-section (+B -> roof -> -B -> bottom floor) so normals face OUTWARD!
      const prof = [
        [hw * 0.86, 0.002, [0.14, 0.16, 0.20], [24, 0.2, 0, 0.6]],
        [hw, ch * 0.20, cTop, bodyMat],
        [hw, ch * 0.50, cHi, bodyMat],
        [hw * 0.94, ch * 0.72, silver, bodyMat],
        [hw * 0.56, ch * 0.96, cTop, bodyMat],
        [0, ch * 1.03, cHi, bodyMat],
        [-hw * 0.56, ch * 0.96, cTop, bodyMat],
        [-hw * 0.94, ch * 0.72, silver, bodyMat],
        [-hw, ch * 0.50, cHi, bodyMat],
        [-hw, ch * 0.20, cTop, bodyMat],
        [-hw * 0.86, 0.002, [0.14, 0.16, 0.20], [24, 0.2, 0, 0.6]],
        [hw * 0.86, 0.002, [0.14, 0.16, 0.20], [24, 0.2, 0, 0.6]]
      ];
      mb.addProfileSweep(pts, normals, prof.length - 1, () => {
        return prof.map(([s, h, pc, pm], k) => {
          const nrm = k === prof.length - 1 || k === 0 ? [0, -1] : norm([s / hw, (h - ch * 0.4) / ch, 0]);
          return [s, h, nrm, pc, pm, k / (prof.length - 1)];
        });
      }, true, true);

      // Sloped 4-ring Aerodynamic Bullet Train Nose Cone with wraparound glass cockpit!
      const nl = unitS * 0.48;
      const nosePts = [
        mb.toW(origin, T, B, N, -0.02, 0, 0),
        mb.toW(origin, T, B, N, nl * 0.34, 0, 0),
        mb.toW(origin, T, B, N, nl * 0.70, 0, 0),
        mb.toW(origin, T, B, N, nl * 0.96, 0, 0)
      ];
      const nw = [1.0, 0.90, 0.62, 0.26];
      const nh = [1.0, 0.93, 0.50, 0.24];
      mb.addProfileSweep(nosePts, [N, N, N, N], prof.length - 1, (i) => {
        return prof.map(([s, h, pc, pm], k) => {
          const isWin = (i === 1 || i === 2) && (k >= 3 && k <= 7);
          const colUse = isWin ? glassCol : pc;
          const matUse = isWin ? glassMat : pm;
          const nrm = norm([s / hw, (h - ch * 0.35) / ch, 0]);
          return [s * nw[i], h * nh[i], nrm, colUse, matUse, k / (prof.length - 1)];
        });
      }, true, true);

      // Twin 3D LED Headlight Lenses
      for (const sgn of [-1, 1]) {
        const hlP = mb.toW(origin, T, B, N, nl * 0.84, sgn * hw * 0.36, ch * 0.18);
        mb.addSphere(hlP, hw * 0.15, 6, 8, [1.0, 0.97, 0.78], [64, 0.5, 1.0, 1.0]);
      }

    } else if (theme.id === 'cyber') {
      // HUBLESS-WHEEL TRON LIGHT-CYCLE + RAZOR-THIN GLOWING PLASMA LIGHT-WALL!
      const hw = unitS * 0.036, wh = unitS * 0.135;
      const wallMat = [64.0, 0.8, 0.75, 1.0];
      const coreMat = [96.0, 1.0, 1.0, 1.0];
      const carbonMat = [96.0, 1.1, 0.0, 1.0];

      // Closed CCW razor-thin glowing light ribbon along curved path
      mb.addProfileSweep(pts, normals, 5, () => [
        [hw, 0.002, [1, 0], cSide, wallMat, 0],
        [hw * 0.55, wh, [0.5, 1], [1, 1, 1], coreMat, 0.25],
        [-hw * 0.55, wh, [-0.5, 1], cTop, coreMat, 0.50],
        [-hw, 0.002, [-1, 0], cSide, wallMat, 0.75],
        [hw, 0.002, [0, -1], cSide, wallMat, 1.0]
      ], true, true);

      // Bold Hubless-Wheel Tron Light-Cycle Motorcycle at head
      const cl = unitS * 0.44, cw = unitS * 0.13, wRad = unitS * 0.145;
      const rearW = mb.toW(origin, T, B, N, -cl * 0.16, 0, wRad * 0.96);
      const frontW = mb.toW(origin, T, B, N, cl * 0.46, 0, wRad * 0.96);
      mb.addTorus(rearW, T, B, N, wRad * 0.78, wRad * 0.25, 16, 8, cTop, coreMat);
      mb.addTorus(frontW, T, B, N, wRad * 0.78, wRad * 0.25, 16, 8, cTop, coreMat);
      // Dark metallic fairing chassis spanning wheel arches + neon cowl spine + canopy visor
      mb.addBox(origin, T, B, N, -cl * 0.18, cl * 0.48, -cw * 0.88, cw * 0.88, wRad * 0.45, wRad * 1.48, [0.07, 0.09, 0.15], carbonMat, 0.016);
      mb.addBox(origin, T, B, N, -cl * 0.08, cl * 0.36, -cw * 0.52, cw * 0.52, wRad * 1.44, wRad * 1.84, cTop, coreMat, 0.012);
      mb.addBox(origin, T, B, N, cl * 0.22, cl * 0.46, -cw * 0.64, cw * 0.64, wRad * 0.85, wRad * 1.38, [0.04, 0.06, 0.10], wallMat, 0.008);

    } else {
      // HIGH-POLY BRAIDED NYLON CABLE + TAPERED BOOT + CHAMFERED USB-C METAL PLUG!
      const cordR = unitS * 0.165;
      const cordMat = [34.0, 0.44, 0.0, 1.0];
      const metalMat = [128.0, 1.3, 0.0, 1.0];
      const N_RING = 18;

      // Tail rubber grommet seated directly into circular jack socket
      const t0 = pts[0], tN = normals[0];
      const tT = norm(sub(pts[1], t0)), tB = norm(cross(tN, tT));
      mb.addBox(t0, tT, tB, tN, -cordR * 1.2, cordR * 1.2, -cordR * 1.2, cordR * 1.2, -cordR * 0.65, cordR * 0.65, [0.18, 0.18, 0.22], [32, 0.3, 0, 0.7], 0.008);

      // 18-sided braided cylindrical cord
      mb.addProfileSweep(pts, normals, N_RING, () => {
        const ring = [];
        for (let k = 0; k <= N_RING; k++) {
          const a = (k / N_RING) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const ao = Math.max(0.42, Math.min(1.0, 0.78 + sa * 0.26));
          ring.push([ca * cordR, sa * cordR, [ca, sa], cTop, [cordMat[0], cordMat[1], cordMat[2], ao], k / N_RING]);
        }
        return ring;
      }, true, true);

      // Stepped Tapered Strain-Relief Boot -> Molded Plug Shell -> Chamfered Brushed Steel Tip + Pins!
      const pw = unitS * 0.23, pl = unitS * 0.36, ph = cordR * 1.15;
      mb.addBox(origin, T, B, N, -pl * 0.56, -pl * 0.26, -pw * 0.68, pw * 0.68, -cordR * 0.55, ph * 0.85, [0.58, 0.60, 0.64], metalMat, 0.008);
      mb.addBox(origin, T, B, N, -pl * 0.28, pl * 0.56, -pw, pw, -cordR * 0.65, ph, cTop, [72, 0.7, 0, 1], 0.014);
      for (const fOff of [0.00, 0.22]) {
        mb.addBox(origin, T, B, N, pl * fOff, pl * (fOff + 0.10), -pw * 0.70, pw * 0.70, ph, ph + 0.007, cHi, cordMat);
      }
      // Brushed metal prongs plugging forward
      for (const sgn of [-1, 1]) {
        mb.addBox(origin, T, B, N, pl * 0.54, pl * 1.00, sgn * pw * 0.30 - 0.014, sgn * pw * 0.30 + 0.014, -0.004, 0.024, [0.88, 0.90, 0.94], metalMat, 0.003);
      }
    }

    return mb.finish();
  }

  // ---- WebGL 1.0 Shaders ----
  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute vec2 aUV;
    attribute vec4 aMat;

    uniform vec4 uQuat;
    uniform vec2 uScale;
    uniform float uCamZ;
    uniform vec4 uAnim;       // x=bump/translate, y=scale/unused, z=uniformScale, w=unused
    uniform vec3 uExitDir;

    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUV;
    varying vec4 vMat;
    varying vec3 vViewPos;

    vec3 qrot(vec4 q, vec3 v) {
      vec3 t = 2.0 * cross(q.yzw, v);
      return v + q.x * t + cross(q.yzw, t);
    }

    void main() {
      vec3 p = aPos * uAnim.z + uExitDir * uAnim.x;
      vec3 rp = qrot(uQuat, p);
      vec3 rn = normalize(qrot(uQuat, aNormal));

      vNormal = rn;
      vColor = aColor;
      vUV = aUV;
      vMat = aMat;
      vViewPos = vec3(rp.xy, rp.z - uCamZ);

      float near = 1.2, far = 12.0;
      float w = uCamZ - rp.z;
      float zClip = ((far + near) / (near - far)) * (rp.z - uCamZ) + (2.0 * far * near / (near - far));
      gl_Position = vec4(rp.x * uScale.x, rp.y * uScale.y, zClip, w);
    }
  `;

  const FS_SRC = `
    precision mediump float;

    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUV;
    varying vec4 vMat;
    varying vec3 vViewPos;

    uniform int uThemeMode;
    uniform float uCellScale;
    uniform vec4 uHighlight;
    uniform float uAlpha;

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(-vViewPos);
      if (dot(N,V) < 0.0) N = -N;

      vec3 col = vColor;

      if (vUV.y > 0.001) {
        float cells = vUV.y * uCellScale;
        if (uThemeMode == 0 && vMat.x < 70.0 && vMat.z < 0.01) {
          // Diamond saddles follow the backbone at every board size.
          float flank = abs(vUV.x - 0.25);
          float diamond = abs(fract(cells * 1.85) - 0.5) + flank * 1.75;
          float saddle = 1.0 - smoothstep(0.34,0.42,diamond);
          float trim = 1.0 - smoothstep(0.04,0.095,abs(diamond - 0.43));
          float scale = cos(vUV.x * 75.398) * cos(cells * 39.27);
          col *= 1.0 - 0.34*saddle + 0.075*scale;
          col = mix(col, vec3(0.98,0.84,0.53), trim*0.41);
        } else if (uThemeMode == 2 && vMat.x < 120.0) {
          float side = min(vUV.x,1.0-vUV.x);
          float window = abs(fract(cells * 3.2) - 0.5);
          float edge = max(window-0.305, abs(side-0.209)*5.5-0.275);
          col = mix(col,vec3(0.055,0.113,0.19),0.92*(1.0-smoothstep(-0.025,0.025,edge)));
          if (abs(side-0.285)<0.018) col = vec3(0.95,0.96,0.98);
          if (fract(cells * 0.8) < 0.032) col *= 0.52;
        } else if (uThemeMode == 4) {
          // Braided nylon cord weave
          float w1 = sin(vUV.x * 37.699 + vUV.y * 30.0);
          float w2 = sin(vUV.x * 37.699 - vUV.y * 30.0);
          float weave = 0.5 + 0.5 * (w1 * w2);
          col *= (0.78 + 0.32 * weave);
        }
      }

      vec3 L1 = normalize(vec3(-0.45, 0.78, 0.55));
      vec3 L2 = normalize(vec3(0.68, -0.35, 0.42));
      vec3 H1 = normalize(L1 + V);

      float ndl1 = max(dot(N, L1), 0.0);
      float ndl2 = max(dot(N, L2), 0.0);
      if (uThemeMode == 1 && vMat.x > 70.0 && vMat.z > 0.05) {
        ndl1 = max(0.0, (dot(N, L1) + 0.48) / 1.48);
      }

      float spec = pow(max(dot(N, H1), 0.0), max(2.0, vMat.x)) * vMat.y;
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

      vec3 ambient = col * mix(vec3(0.26,0.28,0.32),vec3(0.47,0.49,0.52),N.y*0.5+0.5) * vMat.w;
      vec3 diffuse = col * (ndl1 * 0.70 + ndl2 * 0.22) * vMat.w;
      vec3 rim = mix(vec3(0.80, 0.90, 1.0), col, 0.45) * fresnel * ((uThemeMode == 1 && vMat.x > 70.0 && vMat.z > 0.05) ? 0.56 : 0.16);
      vec3 emissive = col * vMat.z;

      vec3 lit = ambient + diffuse + vec3(1.0, 0.99, 0.97) * spec + rim + emissive;
      // Broad reflected studio light on glossy surfaces and warmer transmitted jelly edges.
      vec3 reflected = reflect(-V,N);
      float strip = 1.0 - smoothstep(0.035,0.23,abs(reflected.y - 0.52));
      lit += vec3(0.84,0.93,1.0) * strip * vMat.y * 0.21;
      if (uThemeMode == 1 && vMat.z > 0.05 && vMat.x > 70.0) {
        lit += col * vec3(0.34,0.21,0.15) * pow(max(dot(-N,L1),0.0),2.0);
      }
      if (uHighlight.a > 0.01) {
        lit = mix(lit, uHighlight.rgb, uHighlight.a * (0.35 + 0.45 * fresnel));
      }
      gl_FragColor = vec4(lit, uAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }

  function createProgram(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, VS_SRC));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }

  // ---- Interactive 60fps WebGL 3D Cube Viewport ----
  function createViewport(canvas, callbacks) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    let prog = null, locs = null;
    if (gl) {
      prog = createProgram(gl);
      locs = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aNormal: gl.getAttribLocation(prog, 'aNormal'),
        aColor: gl.getAttribLocation(prog, 'aColor'),
        aUV: gl.getAttribLocation(prog, 'aUV'),
        aMat: gl.getAttribLocation(prog, 'aMat'),
        uQuat: gl.getUniformLocation(prog, 'uQuat'),
        uScale: gl.getUniformLocation(prog, 'uScale'),
        uCamZ: gl.getUniformLocation(prog, 'uCamZ'),
        uAnim: gl.getUniformLocation(prog, 'uAnim'),
        uExitDir: gl.getUniformLocation(prog, 'uExitDir'),
        uCellScale: gl.getUniformLocation(prog, 'uCellScale'),
        uThemeMode: gl.getUniformLocation(prog, 'uThemeMode'),
        uHighlight: gl.getUniformLocation(prog, 'uHighlight'),
        uAlpha: gl.getUniformLocation(prog, 'uAlpha')
      };
    }

    let q = qNorm(qMul(qAxisAngle([1, 0, 0], 0.42), qAxisAngle([0, 1, 0], -0.54)));
    let angVel = [0, 0];
    let zoom = 1.0;
    let slerpGoal = null;
    let board = null, state = null, theme = THEMES[0];
    let markId = -1, hintId = -1, hoverId = -1;
    let coreGpu = null, pieceGpus = [], particleGpu = null;
    let spines = [], pieceColors = [], pieceThemes = [], mixed = false;
    const flights = new Map();
    const particles = [];
    const recoils = new Map();
    let rafId = 0, lastTs = 0, visible = false;
    const pointers = new Map();
    let drag = null;
    let dpr = 1, cssW = 360, cssH = 360;
    let hitCache = [];

    function uploadMesh(mesh, dynamic = false, reuse = null) {
      if (!gl || !mesh.idx.length) return null;
      const usage = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;
      const vbo = reuse?.vbo || gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, usage);
      const ibo = reuse?.ibo || gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, usage);
      return { vbo, ibo, count: mesh.idx.length };
    }

    function disposeMesh(g) {
      if (!gl || !g) return;
      gl.deleteBuffer(g.vbo);
      gl.deleteBuffer(g.ibo);
    }

    function ensureSharedMeshes() {
      if (!gl || particleGpu) return;
      const pm = createMeshBuilder();
      pm.addSphere([0, 0, 0], 0.042, 6, 8, [1, 1, 1], [64, 0.8, 0.65, 1.0]);
      particleGpu = uploadMesh(pm.finish());
    }

    function spineHeightOffset(n, themeId) {
      const unitS = (PAD * 2) / n;
      if (themeId === 'trains' || themeId === 'cyber') return SURFACE_H;
      if (themeId === 'cables') return SURFACE_H + unitS * 0.165 * 0.72;
      if (themeId === 'jelly') return SURFACE_H + unitS * 0.255 * 0.70;
      return SURFACE_H + unitS * 0.226 * 0.74;
    }

    function rebuildGpuScene() {
      disposeMesh(coreGpu); coreGpu = null;
      for (const pg of pieceGpus) disposeMesh(pg);
      pieceGpus = [];
      if (!board) return;
      ensureSharedMeshes();
      coreGpu = uploadMesh(buildCoreMesh(board.n, mixed && Number.isInteger(board.mixOffset) ? THEMES[0] : theme));
      pieceThemes = board.pieces.map((_,i) => mixed && Number.isInteger(board.mixOffset)
        ? THEMES[(board.mixOffset + i) % THEMES.length] : theme);
      pieceColors = pieceThemes.map((t,i) => t.palette[i % t.palette.length]);
      spines = [];
      for (let i = 0; i < board.pieces.length; i++) {
        const sp = buildSmoothSpine3D(board.pieces[i], board.n, spineHeightOffset(board.n,pieceThemes[i].id));
        sp.contact = true;
        spines.push(sp);
        pieceGpus.push(uploadMesh(buildPieceMeshFromSpine(sp, board.n, pieceThemes[i], pieceColors[i], i)));
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      cssW = rect.width;
      cssH = rect.height;
      const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function assignColors(b, th) {
      const pal = th.palette;
      return b.pieces.map((_, i) => pal[i % pal.length]);
    }

    function setBoard(newBoard, newState, opts = {}) {
      board = newBoard;
      mixed = Boolean(opts.mixed);
      state = newState;
      theme = THEMES.find(t => t.id === (opts.themeId || board.themeId)) || THEMES[0];
      markId = opts.mark ?? -1;
      hintId = opts.hint ?? -1;
      pieceColors = assignColors(board, theme);
      if (opts.resetCamera) {
        q = qNorm(qMul(qAxisAngle([1, 0, 0], 0.42), qAxisAngle([0, 1, 0], -0.54)));
        angVel = [0, 0];
        slerpGoal = null;
        for (const f of flights.values()) disposeMesh(f.gpu);
        flights.clear();
        particles.length = 0;
        recoils.clear();
      }
      rebuildGpuScene();
      ensureLoop();
    }

    function updateState(newState, opts = {}) {
      state = newState;
      for (const [id,fl] of flights) {
        if (state.live[id] || state.paused) {
          disposeMesh(fl.gpu);
          flights.delete(id);
          particles.length = 0;
        }
      }
      if (opts.themeId && (opts.themeId !== theme.id || Boolean(opts.mixed) !== mixed)) {
        mixed = Boolean(opts.mixed);
        theme = THEMES.find(t => t.id === opts.themeId) || theme;
        if (board) { pieceColors = assignColors(board, theme); rebuildGpuScene(); }
      }
      if ('mark' in opts) markId = opts.mark;
      if ('hint' in opts) hintId = opts.hint;
      ensureLoop();
    }

    function focusFace(faceId) {
      const targetN = FACES[faceId].N;
      const rot = qFromTwoVecs(targetN, [0.12, -0.14, 0.98]);
      slerpGoal = { from: q.slice(), to: rot, start: performance.now(), dur: 380 };
      angVel = [0, 0];
      ensureLoop();
    }

    function triggerFlight(id) {
      if (!spines[id]) return;
      const travel = prepareTravel3D(spines[id]);
      flights.set(id, { start: null, dur: 570, travel, color: pieceColors[id], gpu: null });
      const hp = spines[id].pts.at(-1);
      const col = hexToRgb01(pieceColors[id].top);
      const count = theme.id === 'jelly' ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 0.8 + Math.random() * 1.4;
        particles.push({
          p: hp.slice(),
          v: add(scale(spines[id].exitDir, spd * 1.1), [Math.cos(a) * spd * 0.55, Math.sin(a) * spd * 0.55, (Math.random() - 0.5) * spd]),
          color: col,
          size: theme.id === 'jelly' ? 1.25 : 0.85,
          born: performance.now(),
          life: 440 + Math.random() * 160
        });
      }
      ensureLoop();
    }

    function triggerRecoil(id) {
      recoils.set(id, { start: performance.now(), dur: 280 });
      ensureLoop();
    }

    function setZoom(z) { zoom = Math.max(0.75, Math.min(1.85, z)); ensureLoop(); }
    function getZoom() { return zoom; }

    function projectCPU(p3, scalePx, cx, cy) {
      const r = qRot(q, p3);
      const camZ = 4.9;
      const k = camZ / (camZ - r[2]);
      return [cx + r[0] * scalePx * k, cy - r[1] * scalePx * k, r[2], k];
    }

    function bindAndDraw(gpuObj) {
      if (!gpuObj || !gpuObj.count) return;
      const stride = 60;
      gl.bindBuffer(gl.ARRAY_BUFFER, gpuObj.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpuObj.ibo);
      gl.enableVertexAttribArray(locs.aPos);
      gl.vertexAttribPointer(locs.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(locs.aNormal);
      gl.vertexAttribPointer(locs.aNormal, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(locs.aColor);
      gl.vertexAttribPointer(locs.aColor, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(locs.aUV);
      gl.vertexAttribPointer(locs.aUV, 2, gl.FLOAT, false, stride, 36);
      gl.enableVertexAttribArray(locs.aMat);
      gl.vertexAttribPointer(locs.aMat, 4, gl.FLOAT, false, stride, 44);
      gl.drawElements(gl.TRIANGLES, gpuObj.count, gl.UNSIGNED_SHORT, 0);
    }

    function drawFrame(now) {
      resize();
      const scalePx = Math.min(cssW, cssH) * 0.268 * zoom;
      const cx = cssW * 0.5, cy = cssH * 0.5;
      const camZ = 4.9;

      const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0.016;
      lastTs = now;
      if (slerpGoal) {
        const f = Math.min(1, (now - slerpGoal.start) / slerpGoal.dur);
        const ease = 1 - Math.pow(1 - f, 3);
        q = qSlerp(slerpGoal.from, slerpGoal.to, ease);
        if (f >= 1) slerpGoal = null;
      } else if (!drag && (Math.abs(angVel[0]) > 0.0005 || Math.abs(angVel[1]) > 0.0005)) {
        const dqY = qAxisAngle([0, 1, 0], angVel[0] * dt * 60);
        const dqX = qAxisAngle([1, 0, 0], angVel[1] * dt * 60);
        q = qNorm(qMul(dqX, qMul(dqY, q)));
        const damp = Math.pow(0.91, dt * 60);
        angVel[0] *= damp;
        angVel[1] *= damp;
      }

      if (gl && prog && board && state) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.useProgram(prog);
        const sxScale = (scalePx / (cssW * 0.5)) * camZ;
        const syScale = (scalePx / (cssH * 0.5)) * camZ;
        gl.uniform4fv(locs.uQuat, q);
        gl.uniform2f(locs.uScale, sxScale, syScale);
        gl.uniform1f(locs.uCamZ, camZ);
        gl.uniform1f(locs.uCellScale, board.n / (10*PAD));
        gl.uniform1i(locs.uThemeMode, theme.modeIdx);

        // 1. Draw Seamless Chamfered 3D Cube Core
        gl.uniform4f(locs.uAnim, 0, 0, 1, 0);
        gl.uniform3f(locs.uExitDir, 0, 0, 1);
        gl.uniform4f(locs.uHighlight, 0, 0, 0, 0);
        gl.uniform1f(locs.uAlpha, 1.0);
        bindAndDraw(coreGpu);

        // 2. Draw Live & Path-Following Flying 3D Pieces
        const newHits = [];
        for (let id = 0; id < board.pieces.length; id++) {
          const sp = spines[id];
          const gpu = pieceGpus[id];
          if (!sp || !gpu) continue;

          gl.uniform1i(locs.uThemeMode,pieceThemes[id].modeIdx);
          const fl = flights.get(id);
          const rec = recoils.get(id);
          if (!state.live[id] && !fl) continue;

          if (fl) {
            fl.start ??= now;
            const f = Math.min(1, (now - fl.start) / fl.dur);
            if (f >= 1) { disposeMesh(fl.gpu); flights.delete(id); continue; }
            const ease = f * f * (2.1 - 1.1 * f);
            const dist = ease * (fl.travel.bodyLen + 2.2);
            const curSp = fl.travel.sample(dist);
            fl.gpu = uploadMesh(buildPieceMeshFromSpine(curSp, board.n, pieceThemes[id], fl.color, id), true, fl.gpu);
            const alpha = Math.max(0, 1 - Math.max(0, f - 0.62) / 0.38);
            gl.uniform4f(locs.uAnim, 0, 0, 1, 0);
            gl.uniform3f(locs.uExitDir, 0, 0, 1);
            gl.uniform4f(locs.uHighlight, 0, 0, 0, 0);
            gl.uniform1f(locs.uAlpha, alpha);
            bindAndDraw(fl.gpu);
            continue;
          }

          let bump = 0;
          if (rec) {
            const f = Math.min(1, (now - rec.start) / rec.dur);
            if (f >= 1) recoils.delete(id);
            else bump = Math.sin(f * Math.PI * 2.5) * Math.exp(-f * 3.5) * 0.065;
          }

          gl.uniform4f(locs.uAnim, bump, 0, 1, 0);
          gl.uniform3fv(locs.uExitDir, sp.exitDir);
          if (id === markId) gl.uniform4f(locs.uHighlight, 1.0, 0.22, 0.18, 0.85);
          else if (id === hintId) gl.uniform4f(locs.uHighlight, 0.15, 0.92, 1.0, 0.65 + 0.35 * Math.sin(now * 0.008));
          else if (id === hoverId) gl.uniform4f(locs.uHighlight, 1.0, 1.0, 1.0, 0.35);
          else gl.uniform4f(locs.uHighlight, 0, 0, 0, 0);
          gl.uniform1f(locs.uAlpha, 1.0);

          bindAndDraw(gpu);

          // Strict front-face-only picking: head MUST belong to a front-facing side (> 0.14)!
          if (state.live[id]) {
            const headFaceZ = qRot(q, sp.headNormal)[2];
            if (headFaceZ > 0.14) {
              const screenPts = [];
              for (let k = 0; k < sp.pts.length; k++) {
                const nr = qRot(q, sp.normals[k] || sp.headNormal);
                const pr = projectCPU(sp.pts[k], scalePx, cx, cy);
                screenPts.push({ x: pr[0], y: pr[1], z: pr[2], k: pr[3], front: nr[2] > 0.08 });
              }
              const cellPx = (scalePx * 2 / board.n) * screenPts.at(-1).k;
              newHits.push({ id, screenPts, headPt: screenPts.at(-1), baseW: Math.max(8, Math.min(22, cellPx * 0.30)) });
            }
          }
        }
        hitCache = newHits;

        // 3. Draw 3D Burst Particles
        if (particles.length && particleGpu) {
          gl.uniform4f(locs.uHighlight, 0, 0, 0, 0);
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            const f = (now - pt.born) / pt.life;
            if (f >= 1) { particles.splice(i, 1); continue; }
            const pos = add(pt.p, scale(pt.v, f * 0.52));
            gl.uniform4f(locs.uAnim, 1, 0, pt.size * (1 - f * 0.5), 0);
            gl.uniform3fv(locs.uExitDir, pos);
            gl.uniform4f(locs.uHighlight, pt.color[0], pt.color[1], pt.color[2], 1.0);
            gl.uniform1f(locs.uAlpha, 1 - f);
            bindAndDraw(particleGpu);
          }
        }
      }

      const animating = flights.size > 0 || recoils.size > 0 || particles.length > 0 || slerpGoal !== null ||
        Math.abs(angVel[0]) > 0.0006 || Math.abs(angVel[1]) > 0.0006 || hintId >= 0;
      if (visible && animating) rafId = requestAnimationFrame(drawFrame);
      else rafId = 0;
    }

    function ensureLoop() {
      if (visible && !rafId) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    function stopLoop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    function segDist(x, y, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
    }

    function pickPiece(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left, y = clientY - rect.top;
      let bestId = -1, bestScore = Infinity;
      for (const h of hitCache) {
        let minDist = Infinity;
        for (let k = 1; k < h.screenPts.length; k++) {
          const a = h.screenPts[k - 1], b = h.screenPts[k];
          if (!a.front || !b.front) continue;
          minDist = Math.min(minDist, segDist(x, y, a, b));
        }
        if (h.headPt && h.headPt.front) {
          minDist = Math.min(minDist, Math.hypot(x - h.headPt.x, y - h.headPt.y) * 0.78);
        }
        const tol = Math.max(16, h.baseW * 1.25);
        if (minDist <= tol) {
          const score = minDist - (h.headPt ? h.headPt.z * 3.0 : 0);
          if (score < bestScore) { bestScore = score; bestId = h.id; }
        }
      }
      return bestId;
    }

    canvas.addEventListener('pointerdown', e => {
      if (!visible) return;
      canvas.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      slerpGoal = null;
      if (pointers.size === 1) {
        angVel = [0, 0];
        hoverId = pickPiece(e.clientX, e.clientY);
        drag = { ox: e.clientX, oy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, start: performance.now() };
        ensureLoop();
      } else if (pointers.size === 2) {
        hoverId = -1;
        const [a, b] = [...pointers.values()];
        drag = { multi: true, d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
      }
    });

    canvas.addEventListener('pointermove', e => {
      if (!visible || !pointers.has(e.pointerId) || !drag) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (drag.multi) {
        if (pointers.size === 2) {
          const [a, b] = [...pointers.values()];
          const nd = Math.hypot(a.x - b.x, a.y - b.y);
          setZoom(drag.z * (nd / Math.max(1, drag.d)));
          callbacks?.onZoomChange?.(zoom);
        }
        return;
      }
      const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
      if (Math.hypot(e.clientX - drag.ox, e.clientY - drag.oy) > 6) {
        drag.moved = true;
        hoverId = -1;
      }
      if (drag.moved) {
        const sens = 0.0075;
        const ay = dx * sens, ax = dy * sens;
        q = qNorm(qMul(qAxisAngle([1, 0, 0], ax), qMul(qAxisAngle([0, 1, 0], ay), q)));
        angVel = [ay * 0.72, ax * 0.72];
        ensureLoop();
      }
      drag.lx = e.clientX;
      drag.ly = e.clientY;
    });

    function onEnd(e, cancel) {
      if (!pointers.has(e.pointerId)) return;
      const g = drag;
      pointers.delete(e.pointerId);
      if (!pointers.size) drag = null;
      hoverId = -1;
      if (!cancel && g && !g.multi && !g.moved && Math.hypot(e.clientX - g.ox, e.clientY - g.oy) <= 7) {
        const hit = pickPiece(e.clientX, e.clientY);
        if (hit >= 0) callbacks?.onTapPiece?.(hit);
      }
      ensureLoop();
    }
    canvas.addEventListener('pointerup', e => onEnd(e, false));
    canvas.addEventListener('pointercancel', e => onEnd(e, true));
    canvas.addEventListener('wheel', e => {
      if (!visible) return;
      e.preventDefault();
      setZoom(zoom * (e.deltaY > 0 ? 0.92 : 1.08));
      callbacks?.onZoomChange?.(zoom);
    }, { passive: false });

    window.addEventListener('resize', () => { if (visible) { resize(); drawFrame(performance.now()); } });

    return {
      show(flag) {
        visible = Boolean(flag);
        canvas.hidden = !visible;
        canvas.style.display = visible ? 'block' : 'none';
        if (visible) { resize(); drawFrame(performance.now()); ensureLoop(); } else stopLoop();
      },
      setBoard,
      updateState,
      focusFace,
      triggerFlight,
      triggerRecoil,
      setZoom,
      getZoom,
      resetView() {
        slerpGoal = { from: q.slice(), to: qNorm(qMul(qAxisAngle([1, 0, 0], 0.42), qAxisAngle([0, 1, 0], -0.54))), start: performance.now(), dur: 320 };
        angVel = [0, 0];
        ensureLoop();
      },
      renderNow() { if (visible) drawFrame(performance.now()); },
      getStateSnapshot() { return { faces: FACES.length, hits: hitCache.length, q: q.slice(), zoom, theme: theme.id, styles: [...new Set(pieceThemes.map(t=>t.id))], webgl: Boolean(gl) }; }
    };
  }

  return {
    FACES,
    THEMES,
    SHOWCASE_SPECS,
    stepCell,
    compileBoard,
    solveBoard,
    generate,
    getLevel,
    restore,
    initialState,
    dispatch,
    explainHint,
    createViewport
  };
})();
if (typeof module !== 'undefined') module.exports = Cube3D;
