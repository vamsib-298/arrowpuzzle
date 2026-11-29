'use strict';
/**
 * C006-08 Rendering Architecture Benchmark (Option A: Arrow Atlas SVG vs Option B: WebView Canvas 2D)
 * Runs inside real headless Edge-Chromium over CDP on identical Arrow Atlas boards (6x6, 12x12, 24x24, 48x48).
 */
const fs = require('node:fs');
const path = require('node:path');
const { launch } = require('../lib/cdp.cjs');
const Generator = require('../../app/src/main/assets/generator.js');

async function run() {
  const boards = [
    { name: 'small_6x6', b: Generator.generateBoard(1101, { width: 6, height: 6, count: 6, maxLength: 4, cache: false }) },
    { name: 'medium_12x12', b: Generator.generateBoard(1102, { width: 12, height: 12, count: 22, maxLength: 6, cache: false }) },
    { name: 'large_24x24', b: Generator.generateBoard(1103, { width: 24, height: 24, count: 80, maxLength: 6, cache: false }) },
    { name: 'extreme_48x48', b: Generator.generateBoard(1104, { width: 48, height: 48, count: 260, maxLength: 6, cache: false }) }
  ].map(x => ({ name: x.name, n: x.b.n, arrows: x.b.arrows }));

  const browser = await launch({ width: 390, height: 800, scale: 2, mobile: true });
  try {
    await browser.wait('document.querySelectorAll("#board [role=button]").length === 4');
    const results = {};

    for (const item of boards) {
      const res = await browser.js(`(async () => {
        const spec = ${JSON.stringify(item)};
        const b = Engine.compile(spec.n, spec.arrows);
        board = b;
        state = Engine.initial(b, 'classic');
        cam = { z: 1, x: 0, y: 0 };
        shapeCache.clear();
        cachedBoardKey = null;

        // Option A: SVG initial + 20 redraws + 20 zoomed redraws + 24 flight frames
        const tSvgInit0 = performance.now();
        drawBoard();
        svg.getBoundingClientRect();
        const svgInitMs = performance.now() - tSvgInit0;

        const svgRedraws = [];
        for (let i = 0; i < 20; i++) {
          const t0 = performance.now();
          drawBoard(true);
          svgRedraws.push(performance.now() - t0);
        }

        cam = { z: 2.2, x: 18, y: -14 };
        const svgZoomRedraws = [];
        for (let i = 0; i < 20; i++) {
          const t0 = performance.now();
          drawBoard(true);
          svgZoomRedraws.push(performance.now() - t0);
        }
        const svgDomNodes = svg.querySelectorAll('*').length;
        const svgCullStats = { ...window._renderStats };
        cam = { z: 1, x: 0, y: 0 };

        // Option B: Equivalent Canvas 2D renderer in the same viewport & DPR
        let cvs = document.getElementById('_benchCanvas');
        if (!cvs) {
          cvs = document.createElement('canvas');
          cvs.id = '_benchCanvas';
          cvs.style.cssText = 'position:fixed;left:0;top:0;width:360px;height:360px;pointer-events:none;opacity:0.01';
          document.body.appendChild(cvs);
        }
        const dpr = window.devicePixelRatio || 2;
        cvs.width = 360 * dpr;
        cvs.height = 360 * dpr;
        const ctx = cvs.getContext('2d');
        const sp = (b.n - 1) * unit + 2 * pad;

        function drawCanvas(zoom, cx, cy) {
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, 360, 360);
          const len = sp / zoom;
          const vx = (sp - len) / 2 + cx, vy = (sp - len) / 2 + cy;
          const sc = 360 / len;
          ctx.scale(sc, sc);
          ctx.translate(-vx, -vy);
          // Dot grid
          ctx.fillStyle = '#cbd1bd';
          for (let c = 0; c < b.n * b.n; c++) {
            const px = pad + (c % b.n) * unit, py = pad + Math.floor(c / b.n) * unit;
            if (px < vx - unit || px > vx + len + unit || py < vy - unit || py > vy + len + unit) continue;
            ctx.fillRect(px - 1.1, py - 1.1, 2.2, 2.2);
          }
          ctx.strokeStyle = '#193f36';
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let id = 0; id < b.arrows.length; id++) {
            const pts = b.arrows[id].map(c => [pad + (c % b.n) * unit, pad + Math.floor(c / b.n) * unit]);
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length - 1; i++) {
              const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
              const d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], l1 = Math.hypot(d1x, d1y) || 1;
              const d2x = p2[0] - p1[0], d2y = p2[1] - p1[1], l2 = Math.hypot(d2x, d2y) || 1;
              const r = Math.min(7.5, l1 * 0.42, l2 * 0.42);
              ctx.lineTo(p1[0] - (d1x / l1) * r, p1[1] - (d1y / l1) * r);
              ctx.quadraticCurveTo(p1[0], p1[1], p1[0] + (d2x / l2) * r, p1[1] + (d2y / l2) * r);
            }
            const last = pts[pts.length - 1], prev = pts[pts.length - 2];
            ctx.lineTo(last[0], last[1]);
            const dx = last[0] - prev[0], dy = last[1] - prev[1], l = Math.hypot(dx, dy) || 1;
            const vx0 = dx / l, vy0 = dy / l;
            ctx.moveTo(last[0] - vx0 * 7 - vy0 * 5, last[1] - vy0 * 7 + vx0 * 5);
            ctx.lineTo(last[0], last[1]);
            ctx.lineTo(last[0] - vx0 * 7 + vy0 * 5, last[1] - vy0 * 7 - vx0 * 5);
            ctx.stroke();
          }
          ctx.restore();
        }

        const tCvsInit0 = performance.now();
        drawCanvas(1, 0, 0);
        const cvsInitMs = performance.now() - tCvsInit0;

        const cvsRedraws = [];
        for (let i = 0; i < 20; i++) {
          const t0 = performance.now();
          drawCanvas(1, 0, 0);
          cvsRedraws.push(performance.now() - t0);
        }

        const cvsZoomRedraws = [];
        for (let i = 0; i < 20; i++) {
          const t0 = performance.now();
          drawCanvas(2.2, 18, -14);
          cvsZoomRedraws.push(performance.now() - t0);
        }

        const memMB = performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null;
        const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return Number(s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))].toFixed(3)); };
        return {
          arrows: b.arrows.length,
          svg: {
            initMs: Number(svgInitMs.toFixed(3)),
            redrawP50Ms: pct(svgRedraws, 0.5),
            redrawP95Ms: pct(svgRedraws, 0.95),
            zoomRedrawP50Ms: pct(svgZoomRedraws, 0.5),
            zoomRedrawP95Ms: pct(svgZoomRedraws, 0.95),
            domNodesAt2x: svgDomNodes,
            cullStatsAt2x: svgCullStats
          },
          canvas2d: {
            initMs: Number(cvsInitMs.toFixed(3)),
            redrawP50Ms: pct(cvsRedraws, 0.5),
            redrawP95Ms: pct(cvsRedraws, 0.95),
            zoomRedrawP50Ms: pct(cvsZoomRedraws, 0.5),
            zoomRedrawP95Ms: pct(cvsZoomRedraws, 0.95),
            domNodes: 1
          },
          jsHeapMB: memMB
        };
      })()`);
      results[item.name] = res;
    }

    const out = { timestamp: new Date().toISOString(), userAgent: await browser.js('navigator.userAgent'), results };
    const outPath = path.join(__dirname, 'results_rendering_svg_vs_canvas.json');
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await browser.close();
  }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
