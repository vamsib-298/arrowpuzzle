'use strict';
// R002-03: independent bibliographic verification.
// 1) Re-verifies every DOI / arXiv id already in docs/research/VERIFIED_LITERATURE_REGISTRY.md.
// 2) Searches Crossref by exact title for new candidates (no DOI is typed from memory) and accepts a
//    match only when the normalised title, first-author surname and year agree.
// 3) Backward discovery: Crossref deposited reference lists. Forward discovery: OpenAlex `cites:` filter.
// Output: research/r002/results_r002_03_literature.json
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const registry = fs.readFileSync(path.join(root, 'docs/research/VERIFIED_LITERATURE_REGISTRY.md'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'ArrowAtlasResearchAudit/0.2 (bibliographic verification)' } });
      if (res.status === 404) return { status: 404 };
      if (res.ok) return { status: res.status, body: await res.json() };
    } catch {}
    await sleep(1500 * (attempt + 1));
  }
  return { status: 'network_error' };
}
async function getText(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try { const res = await fetch(url); if (res.ok) return await res.text(); } catch {}
    await sleep(1500 * (attempt + 1));
  }
  return null;
}

const crossrefMeta = m => ({
  doi: m.DOI,
  title: (m.title || [])[0] || '',
  authors: (m.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean),
  year: (m.issued?.['date-parts']?.[0]?.[0]) ?? (m['published-print']?.['date-parts']?.[0]?.[0]) ?? null,
  venue: (m['container-title'] || [])[0] || '',
  publisher: m.publisher || '',
  type: m.type,
  refs: m['references-count'] ?? null,
  citedBy: m['is-referenced-by-count'] ?? null,
  depositedReferences: (m.reference || []).length,
  referenceDois: (m.reference || []).map(r => r.DOI).filter(Boolean).map(d => d.toLowerCase())
});

const candidates = [
  // order theory, antimatroids, counting
  { area: 'order theory / greedoids', title: 'Greedoids', author: 'Korte', year: 1991 },
  { area: 'counting order ideals (#P)', title: 'The Complexity of Counting Cuts and of Computing the Probability that a Graph is Connected', author: 'Provan', year: 1983 },
  { area: 'incremental dependency updates', title: 'A dynamic topological sort algorithm for directed acyclic graphs', author: 'Pearce', year: 2007 },
  // graph structure
  { area: 'graph separators', title: 'A Separator Theorem for Planar Graphs', author: 'Lipton', year: 1979 },
  { area: 'treewidth', title: 'Graph minors. II. Algorithmic aspects of tree-width', author: 'Robertson', year: 1986 },
  { area: 'treewidth', title: 'A Linear-Time Algorithm for Finding Tree-Decompositions of Small Treewidth', author: 'Bodlaender', year: 1996 },
  { area: 'pathwidth', title: 'The vertex separation number of a graph equals its path-width', author: 'Kinnersley', year: 1992 },
  { area: 'graph canonicalization', title: 'Practical graph isomorphism, II', author: 'McKay', year: 2014 },
  { area: 'graph coloring', title: 'New methods to color the vertices of a graph', author: 'Brélaz', year: 1979 },
  { area: 'network flow', title: 'Theoretical Improvements in Algorithmic Efficiency for Network Flow Problems', author: 'Edmonds', year: 1972 },
  // search
  { area: 'pattern databases', title: 'Pattern Databases', author: 'Culberson', year: 1998 },
  { area: 'bidirectional search', title: 'Bidirectional Heuristic Search Reconsidered', author: 'Kaindl', year: 1997 },
  { area: 'bidirectional search', title: 'MM: A bidirectional search algorithm that is guaranteed to meet in the middle', author: 'Holte', year: 2017 },
  { area: 'state hashing', title: 'A New Hashing Method with Application for Game Playing', author: 'Zobrist', year: 1990 },
  { area: 'branch and bound', title: 'An Automatic Method of Solving Discrete Programming Problems', author: 'Land', year: 1960 },
  // verification / reduction
  { area: 'partial-order reduction', title: 'Partial-Order Methods for the Verification of Concurrent Systems', author: 'Godefroid', year: 1996 },
  { area: 'symmetry reduction', title: 'Symmetry and model checking', author: 'Emerson', year: 1996 },
  { area: 'model checking', title: 'Automatic verification of finite-state concurrent systems using temporal logic specifications', author: 'Clarke', year: 1986 },
  { area: 'lightweight formal methods', title: 'Alloy: a lightweight object modelling notation', author: 'Jackson', year: 2002 },
  { area: 'distributed ordering', title: 'Time, clocks, and the ordering of events in a distributed system', author: 'Lamport', year: 1978 },
  // SAT / SMT
  { area: 'SAT (CDCL)', title: 'GRASP: a search algorithm for propositional satisfiability', author: 'Marques-Silva', year: 1999 },
  { area: 'SAT (CDCL)', title: 'Chaff: engineering an efficient SAT solver', author: 'Moskewicz', year: 2001 },
  { area: 'SMT', title: 'Z3: An Efficient SMT Solver', author: 'de Moura', year: 2008 },
  // geometry
  { area: 'distance transforms', title: 'Distance Transforms of Sampled Functions', author: 'Felzenszwalb', year: 2012 },
  { area: 'robust predicates', title: 'Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates', author: 'Shewchuk', year: 1997 },
  { area: 'medial axis', title: 'Medial Axis Transformation of a Planar Shape', author: 'Lee', year: 1982 },
  // GF(2) puzzles
  { area: 'GF(2) puzzles', title: 'Linear cellular automata and the garden-of-eden', author: 'Sutner', year: 1989 },
  // randomness
  { area: 'deterministic PRNG', title: 'Fast splittable pseudorandom number generators', author: 'Steele', year: 2014 },
  // motion
  { area: 'minimum jerk', title: 'An organizing principle for a class of voluntary movements', author: 'Hogan', year: 1984 },
  { area: 'minimum snap', title: 'Minimum snap trajectory generation and control for quadrotors', author: 'Mellinger', year: 2011 },
  { area: 'arc length', title: 'Computing the arc length of parametric curves', author: 'Guenter', year: 1990 },
  // perception
  { area: 'colour-vision deficiency', title: 'Computerized simulation of color appearance for dichromats', author: 'Brettel', year: 1997 },
  { area: 'psychoacoustics', title: 'Subdivision of the Audible Frequency Range into Critical Bands (Frequenzgruppen)', author: 'Zwicker', year: 1961 },
  { area: 'haptics', title: 'Vibrotactile Display: Perception, Technology, and Applications', author: 'Choi', year: 2013 },
  { area: 'audio-haptic-visual synchrony', title: 'Perception of intersensory synchrony: A tutorial review', author: 'Vroomen', year: 2010 },
  // statistics / economy
  { area: 'Monte Carlo', title: 'The Monte Carlo Method', author: 'Metropolis', year: 1949 },
  { area: 'sensitivity analysis', title: 'Factorial Sampling Plans for Preliminary Computational Experiments', author: 'Morris', year: 1991 },
  { area: 'renewal theory', title: 'Renewal Theory and its Ramifications', author: 'Smith', year: 1958 }
];

function titleScore(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const xs = new Set(x.split(' ')), ys = new Set(y.split(' '));
  let inter = 0; for (const w of xs) if (ys.has(w)) inter++;
  return inter / Math.max(xs.size, ys.size);
}

async function verifyExisting() {
  const rows = [...registry.matchAll(/^\| `(LIT-\d+)` \| ([^|]+)\| (\d{4}) \| `([^`]+)` \|/gm)];
  const out = [];
  for (const [, id, authors, year, src] of rows) {
    if (src.startsWith('https://arxiv.org/abs/')) {
      const arx = src.split('/abs/')[1];
      const xml = await getText('https://export.arxiv.org/api/query?id_list=' + encodeURIComponent(arx));
      const title = xml?.match(/<entry>[\s\S]*?<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, ' ').trim() || null;
      const published = xml?.match(/<published>(\d{4})/)?.[1] || null;
      const names = [...(xml?.matchAll(/<name>([^<]+)<\/name>/g) || [])].map(m => m[1]);
      out.push({ id, source: src, ok: !!title, title, year: published ? Number(published) : null, registryYear: Number(year), authors: names, firstAuthorMatches: names.length > 0 && norm(names[0]).includes(norm(authors.split(/[;,]/)[0])) });
      await sleep(3100);
      continue;
    }
    const r = await getJson('https://api.crossref.org/works/' + encodeURIComponent(src));
    if (r.status !== 200) { out.push({ id, source: src, ok: false, status: r.status }); continue; }
    const m = crossrefMeta(r.body.message);
    const regFirst = norm(authors.split(/[;,]/)[0]);
    out.push({
      id, source: src, ok: true, title: m.title, year: m.year, registryYear: Number(year),
      yearMatches: m.year === Number(year), firstAuthor: m.authors[0] || null,
      firstAuthorMatches: m.authors.length ? norm(m.authors[0]).includes(regFirst) : null,
      venue: m.venue, type: m.type, refs: m.refs, citedBy: m.citedBy
    });
    await sleep(250);
  }
  return out;
}

async function searchCandidate(c) {
  const q = 'https://api.crossref.org/works?rows=8&select=DOI,title,author,issued,container-title,publisher,type,references-count,is-referenced-by-count&query.bibliographic=' + encodeURIComponent(c.title) + '&query.author=' + encodeURIComponent(c.author);
  const r = await getJson(q);
  if (r.status !== 200) return { ...c, status: 'search_failed:' + r.status };
  const items = r.body.message.items.map(crossrefMeta);
  const scored = items.map(m => ({ m, score: titleScore(m.title, c.title), authorOk: m.authors.some(a => norm(a).includes(norm(c.author))), yearDelta: m.year == null ? 99 : Math.abs(m.year - c.year) }));
  scored.sort((a, b) => (b.score - a.score) || (Number(b.authorOk) - Number(a.authorOk)) || (a.yearDelta - b.yearDelta) || ((b.m.citedBy || 0) - (a.m.citedBy || 0)));
  const best = scored[0];
  const accepted = !!best && best.score >= 0.85 && best.authorOk && best.yearDelta <= 1;
  if (!accepted) return { ...c, status: 'unverified', bestGuess: best ? { ...best.m, referenceDois: undefined, score: best.score, authorOk: best.authorOk, yearDelta: best.yearDelta } : null };
  // full record for backward references
  const full = await getJson('https://api.crossref.org/works/' + encodeURIComponent(best.m.doi));
  const meta = full.status === 200 ? crossrefMeta(full.body.message) : best.m;
  return { ...c, status: 'bibliographic_verified', titleScore: best.score, yearDelta: best.yearDelta, meta };
}

async function forward(doi) {
  const w = await getJson('https://api.openalex.org/works/doi:' + encodeURIComponent(doi));
  if (w.status !== 200) return { status: w.status };
  const id = w.body.id.split('/').pop();
  const citing = await getJson('https://api.openalex.org/works?filter=cites:' + id + '&sort=cited_by_count:desc&per-page=3&select=doi,display_name,publication_year,cited_by_count');
  return {
    openalex: id,
    citedByOpenAlex: w.body.cited_by_count,
    topCiting: citing.status === 200 ? citing.body.results.map(x => ({ title: x.display_name, year: x.publication_year, doi: x.doi?.replace('https://doi.org/', ''), citedBy: x.cited_by_count })) : []
  };
}

(async () => {
  const t0 = Date.now();
  const existing = await verifyExisting();
  const registryDois = new Set(existing.filter(e => !e.source.startsWith('http')).map(e => e.source.toLowerCase()));
  const found = [];
  for (const c of candidates) { found.push(await searchCandidate(c)); await sleep(300); }
  for (const f of found) {
    if (f.status !== 'bibliographic_verified') continue;
    f.backward = { deposited: f.meta.depositedReferences, refsInRegistry: f.meta.referenceDois.filter(d => registryDois.has(d)) };
    f.forward = await forward(f.meta.doi);
    delete f.meta.referenceDois;
    await sleep(200);
  }
  for (const e of existing) delete e.referenceDois;
  const summary = {
    existingChecked: existing.length,
    existingResolved: existing.filter(e => e.ok).length,
    existingYearMismatch: existing.filter(e => e.ok && e.registryYear !== e.year).map(e => ({ id: e.id, registry: e.registryYear, source: e.year })),
    existingFirstAuthorMismatch: existing.filter(e => e.ok && e.firstAuthorMatches === false).map(e => ({ id: e.id, source: e.firstAuthor || e.authors?.[0] })),
    candidates: candidates.length,
    candidatesVerified: found.filter(f => f.status === 'bibliographic_verified').length,
    candidatesUnverified: found.filter(f => f.status !== 'bibliographic_verified').map(f => f.title),
    ms: Date.now() - t0
  };
  const out = { generatedAt: new Date().toISOString(), method: 'Crossref REST (works/{doi}, works?query.bibliographic&query.author), arXiv API, OpenAlex cites: filter', summary, existing, found };
  fs.writeFileSync(path.join(__dirname, 'results_r002_03_literature.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(JSON.stringify(summary, null, 1));
})();
