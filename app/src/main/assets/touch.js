'use strict';
const Touch = (() => {
  function segment(x, y, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
  }

  function pick(x, y, traces, tolerance, gap) {
    const hits = [];
    for (const [id, lines] of traces) {
      let distance = Infinity;
      for (const p of lines) {
        for (let i = 1; i < p.length; i++) {
          distance = Math.min(distance, segment(x, y, p[i - 1], p[i]));
        }
      }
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

  return { segment, pick, samplePath, prepareTravel, roundedPolyline };
})();
if (typeof module !== 'undefined') module.exports = Touch;
