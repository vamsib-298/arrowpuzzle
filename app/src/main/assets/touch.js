'use strict';
const Touch = (() => {
  function segment(x, y, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
  }

  function pointInTriangle(px, py, a, b, c) {
    const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]);
    const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1]);
    const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1]);
    const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
    const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    // All three orientations vanish only for a zero-area triangle; its edges are then the whole shape.
    if (!hasNeg && !hasPos) return false;
    return !(hasNeg && hasPos);
  }

  function triangleDistance(x, y, a, b, c) {
    if (pointInTriangle(x, y, a, b, c)) return 0;
    return Math.min(segment(x, y, a, b), segment(x, y, b, c), segment(x, y, c, a));
  }

  function arrowHeadTriangle(headPt, prevPt, headLen = 7, halfWing = 5) {
    const dx = headPt[0] - prevPt[0], dy = headPt[1] - prevPt[1];
    const len = Math.hypot(dx, dy) || 1;
    const vx = dx / len, vy = dy / len;
    return [
      [headPt[0] - vx * headLen - vy * halfWing, headPt[1] - vy * headLen + vx * halfWing],
      [headPt[0], headPt[1]],
      [headPt[0] - vx * headLen + vy * halfWing, headPt[1] - vy * headLen - vx * halfWing]
    ];
  }

  function polyDistance(x, y, lines) {
    let distance = Infinity;
    for (const p of lines) {
      for (let i = 1; i < p.length; i++) {
        distance = Math.min(distance, segment(x, y, p[i - 1], p[i]));
      }
    }
    return distance;
  }

  function buildIndex(specs, { pad = 15, gap = 28, headLen = 7, halfWing = 5 } = {}) {
    const buckets = new Map();
    const items = [];
    for (const spec of specs) {
      const lines = spec.lines;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of lines) {
        for (const pt of p) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
      const primary = lines[0];
      const tri = spec.headTri || (primary && primary.length >= 2
        ? arrowHeadTriangle(primary[primary.length - 1], primary[primary.length - 2], headLen, halfWing)
        : null);
      if (tri) {
        for (const pt of tri) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
      const item = { id: spec.id, lines, headTri: tri, bbox: [minX, minY, maxX, maxY] };
      const itemIdx = items.length;
      items.push(item);

      const bx0 = Math.floor((minX - pad) / gap);
      const bx1 = Math.floor((maxX - pad) / gap);
      const by0 = Math.floor((minY - pad) / gap);
      const by1 = Math.floor((maxY - pad) / gap);
      for (let by = by0; by <= by1; by++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          const k = bx + ',' + by;
          let list = buckets.get(k);
          if (!list) { list = []; buckets.set(k, list); }
          list.push(itemIdx);
        }
      }
    }
    return { pad, gap, items, buckets };
  }

  function pickIndexed(x, y, index, tolerance, gap, { scale = 1, headBias = 0.84 } = {}) {
    const pad = index.pad, cell = index.gap;
    const minBx = Math.floor((x - tolerance - pad) / cell);
    const maxBx = Math.floor((x + tolerance - pad) / cell);
    const minBy = Math.floor((y - tolerance - pad) / cell);
    const maxBy = Math.floor((y + tolerance - pad) / cell);
    const seen = new Set();
    const hits = [];
    for (let by = minBy; by <= maxBy; by++) {
      for (let bx = minBx; bx <= maxBx; bx++) {
        const list = index.buckets.get(bx + ',' + by);
        if (!list) continue;
        for (const itemIdx of list) {
          if (seen.has(itemIdx)) continue;
          seen.add(itemIdx);
          const item = index.items[itemIdx];
          const [minX, minY, maxX, maxY] = item.bbox;
          if (x < minX - tolerance || x > maxX + tolerance || y < minY - tolerance || y > maxY + tolerance) continue;
          const shaftDist = polyDistance(x, y, item.lines);
          const headDist = item.headTri ? triangleDistance(x, y, item.headTri[0], item.headTri[1], item.headTri[2]) : Infinity;
          const rawDist = Math.min(shaftDist, headDist);
          if (rawDist > tolerance) continue;
          const effDist = headDist === 0 ? 0 : Math.min(shaftDist, headDist * headBias);
          hits.push({ id: item.id, distance: effDist, rawDist, headDist });
        }
      }
    }
    hits.sort((a, b) => a.distance - b.distance || a.rawDist - b.rawDist);
    if (!hits.length) {
      return { id: -1, rawId: -1, distanceCss: Infinity, marginCss: Infinity, ambiguous: false, candidates: [] };
    }
    const top = hits[0];
    const second = hits[1];
    const margin = second ? second.distance - top.distance : Infinity;
    const clearHeadWin = top.headDist === 0 && (!second || second.headDist > gap * 0.65);
    const ambiguous = !clearHeadWin && Boolean(second && margin <= gap && second.rawDist <= tolerance * 0.92);
    return {
      id: ambiguous ? -2 : top.id,
      rawId: top.id,
      distanceCss: Number((top.rawDist * scale).toFixed(2)),
      marginCss: Number((margin * scale).toFixed(2)),
      ambiguous,
      candidates: hits.slice(0, 3).map(h => ({ id: h.id, distanceCss: Number((h.rawDist * scale).toFixed(2)) }))
    };
  }

  function pick(x, y, traces, tolerance, gap) {
    const hits = [];
    for (const [id, lines] of traces) {
      const distance = polyDistance(x, y, lines);
      if (distance <= tolerance) hits.push({ id, distance });
    }
    hits.sort((a, b) => a.distance - b.distance);
    if (!hits.length) return -1;
    return hits.length > 1 && hits[1].distance - hits[0].distance <= gap ? -2 : hits[0].id;
  }

  function prepareTravel(points) {
    const offsets = [0];
    for (let i = 1; i < points.length; i++) {
      offsets.push(offsets[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    const length = offsets.at(-2);
    function next(t) {
      let lo = 1, hi = points.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (offsets[mid] <= t) lo = mid + 1; else hi = mid;
      }
      return lo;
    }
    function point(t, i) {
      if (i >= points.length) return points.at(-1);
      const a = points[i - 1], b = points[i];
      const denom = offsets[i] - offsets[i - 1];
      const f = denom > 0 ? (t - offsets[i - 1]) / denom : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    return travel => {
      const first = next(travel), last = next(travel + length), out = [point(travel, first)];
      for (let i = first; i < last && offsets[i] < travel + length; i++) out.push(points[i]);
      out.push(point(travel + length, last));
      return out;
    };
  }

  function samplePath(points, travel) { return prepareTravel(points)(travel); }

  /** Builds an SVG path string with smooth quadratic Bezier rounded corners at orthogonal bends. */
  function roundedPolyline(pts, radius = 8) {
    if (!pts.length) return '';
    if (pts.length === 1) return 'M' + pts[0][0] + ',' + pts[0][1];
    let d = 'M' + pts[0][0].toFixed(2) + ',' + pts[0][1].toFixed(2);
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      const d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], l1 = Math.hypot(d1x, d1y);
      const d2x = p2[0] - p1[0], d2y = p2[1] - p1[1], l2 = Math.hypot(d2x, d2y);
      const cross = d1x * d2y - d1y * d2x;
      if (l1 < 0.01 || l2 < 0.01 || Math.abs(cross) < 0.01) {
        d += ' L' + p1[0].toFixed(2) + ',' + p1[1].toFixed(2);
        continue;
      }
      const r = Math.min(radius, l1 * 0.42, l2 * 0.42);
      const ax = p1[0] - (d1x / l1) * r, ay = p1[1] - (d1y / l1) * r;
      const bx = p1[0] + (d2x / l2) * r, by = p1[1] + (d2y / l2) * r;
      d += ' L' + ax.toFixed(2) + ',' + ay.toFixed(2) + ' Q' + p1[0].toFixed(2) + ',' + p1[1].toFixed(2) + ' ' + bx.toFixed(2) + ',' + by.toFixed(2);
    }
    const last = pts[pts.length - 1];
    d += ' L' + last[0].toFixed(2) + ',' + last[1].toFixed(2);
    return d;
  }

  return {
    segment, pick, samplePath, prepareTravel, roundedPolyline,
    triangleDistance, arrowHeadTriangle, buildIndex, pickIndexed
  };
})();
if (typeof module !== 'undefined') module.exports = Touch;
