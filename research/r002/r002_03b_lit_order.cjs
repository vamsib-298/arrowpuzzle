'use strict';
/**
 * R002-03b (agent LIT-A): literature expansion for order theory, antimatroids/greedoids,
 * graph algorithms, heuristic search, partial-order reduction and puzzle complexity.
 *
 * For every candidate: fetch Crossref works/<doi>, check title similarity and first/any author
 * surname and year against the expected values; fall back to a Crossref bibliographic query when
 * the DOI fails. Then fetch OpenAlex works/doi:<doi> for a second, independent metadata match.
 * Entries already present in results_r002_03_literature.json or VERIFIED_LITERATURE_REGISTRY.md
 * are skipped. A small OpenAlex forward/backward citation discovery is run on seed papers.
 *
 * Reproduce: node research\r002\r002_03b_lit_order.cjs   (network: api.crossref.org, api.openalex.org)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(__dirname, 'results_r002_03b_lit_order.json');
const UA = 'ArrowAtlas-R002-literature-check/1.0 (research script; node fetch)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const doiRe = /10\.\d{4,9}\/[^\s"'|<>\]`]+/g;
const known = new Set();
const knownTitles = [];
for (const f of ['research/r002/results_r002_03_literature.json', 'docs/research/VERIFIED_LITERATURE_REGISTRY.md']) {
  const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (let m of t.match(doiRe) || []) {
    m = m.replace(/[.,;*]+$/, '');
    // DOIs such as 10.1016/0004-3702(85)90084-0 contain parentheses; drop only unbalanced trailing ')'.
    while (m.endsWith(')') && (m.match(/\(/g) || []).length < (m.match(/\)/g) || []).length) m = m.slice(0, -1);
    known.add(m.replace(/[.,;]+$/, '').toLowerCase());
  }
}
{
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/r002/results_r002_03_literature.json'), 'utf8'));
  for (const e of [...j.existing, ...j.found]) if (e.title) knownTitles.push(e.title);
}

// Candidate list: expected metadata written from memory, every field is checked against Crossref/OpenAlex.
// agent = R002 agent report the source relates to; method = Arrow Atlas method it supports.
const C = [
  // --- order theory, linear extensions, Dilworth, ideals ---
  ['10.1137/S0097539791202647', 'Generating linear extensions fast', 'Pruesse', 1994, 'Linear-extension enumeration (order ideals / solution counting)', 'R002-02 proof audit; A04L'],
  ['10.1016/S0012-365X(98)00333-1', 'Faster random generation of linear extensions', 'Bubley', 1999, 'Approximate counting/sampling of linear extensions (solution-count difficulty proxy)', 'R002-02; A04F'],
  ['10.1007/BF00383443', 'On the conductance of order Markov chains', 'Karzanov', 1991, 'Linear-extension sampling Markov chain (counting proxy)', 'R002-02'],
  ['10.2307/2033375', 'Note on Dilworth\'s decomposition theorem for partially ordered sets', 'Fulkerson', 1956, 'Dilworth width via bipartite matching', 'A04F (width parameters)'],
  ['10.1023/B:ORDE.0000026489.93166.cb', 'Recognition Algorithms for Orders of Small Width and Graphs of Small Dilworth Number', 'Felsner', 2003, 'Dilworth width algorithms', 'A04F'],
  ['10.1016/0012-365X(93)90164-O', 'On the calculation of transitive reduction-closure of orders', 'Habib', 1993, 'Transitive reduction of blocker DAG', 'A04G; A04D'],
  // --- antimatroids / greedoids / shelling ---
  ['10.1007/3-540-10854-8_22', 'Mathematical structures underlying greedy algorithms', 'Korte', 1981, 'Greedoid/antimatroid view of monotone (escape-first) removal', 'A04A (escape-first dominance)'],
  ['10.1017/CBO9780511662041.009', 'Introduction to Greedoids', 'Björner', 1992, 'Antimatroid shelling = feasible removal sequences', 'A04A'],
  ['10.1016/0095-8956(87)90061-X', 'A circuit set characterization of antimatroids', 'Dietrich', 1987, 'Antimatroid characterisation of removal orders', 'A04A'],
  ['10.1007/BF02482912', 'Meet-distributive lattices and the anti-exchange closure', 'Edelman', 1980, 'Lattice of feasible sets of an antimatroid (order-ideal lattice of removals)', 'A04A; R002-02'],
  ['10.1016/0890-5401(89)90067-9', 'Approximate counting, uniform generation and rapidly mixing Markov chains', 'Sinclair', 1989, 'FPRAS framework behind linear-extension counting estimates', 'R002-02'],
  ['10.1016/j.artint.2005.12.002', 'Breadth-first heuristic search', 'Zhou', 2006, 'Memory-bounded frontier search for A* state explosion', 'A04C; A04K'],
  // --- dominators / flowgraphs ---
  ['10.1137/S0097539797317263', 'Dominators in Linear Time', 'Alstrup', 1999, 'Dominator tree of dependency/state graph', 'A04D (dominators)'],
  ['10.1145/115372.115320', 'Efficiently computing static single assignment form and the control dependence graph', 'Cytron', 1991, 'Dominance frontiers', 'A04D'],
  ['10.1145/1460299.1460314', 'Applications of Boolean matrices to the analysis of flow diagrams', 'Prosser', 1959, 'Origin of dominator relation', 'A04D'],
  ['10.1145/1146809.1146812', 'Finding dominators in practice', 'Georgiadis', 2006, 'Practical dominator algorithms (iterative vs Lengauer-Tarjan)', 'A04D'],
  // --- scheduling / critical path ---
  ['10.1287/opre.9.3.296', 'Critical-Path Planning and Scheduling: Mathematical Basis', 'Kelley', 1961, 'Critical path (longest chain) in blocker DAG', 'A04F; difficulty metrics'],
  ['10.1287/opre.9.6.841', 'Parallel Sequencing and Assembly Line Problems', 'Hu', 1961, 'Level/critical-path scheduling of precedence DAG', 'A04F'],
  ['10.1007/BF00288685', 'Optimal scheduling for two-processor systems', 'Coffman', 1972, 'Precedence-constrained scheduling (Coffman-Graham layering)', 'A04F'],
  // --- incremental topological order ---
  ['10.1145/2071379.2071382', 'Incremental Cycle Detection, Topological Ordering, and Strong Component Maintenance', 'Haeupler', 2012, 'Incremental topological order (createIncrementalGraph)', 'A04G (incremental dependency updates)'],
  ['10.1145/2756553', 'A New Approach to Incremental Cycle Detection and Related Problems', 'Bender', 2016, 'Incremental cycle detection/topological order', 'A04G'],
  // --- heuristic search ---
  ['10.1145/3828.3830', 'Generalized best-first search strategies and the optimality of A*', 'Dechter', 1985, 'A* optimality with admissible/consistent heuristics', 'A04K (heuristics); A04C'],
  ['10.1016/0004-3702(70)90007-X', 'Heuristic search viewed as path finding in a graph', 'Pohl', 1970, 'Weighted heuristic search / A* analysis', 'A04K; A04C'],
  ['10.1016/0004-3702(77)90013-3', 'On the complexity of admissible search algorithms', 'Martelli', 1977, 'Node re-expansion with inconsistent heuristics', 'A04K'],
  ['10.1016/S0004-3702(01)00092-3', 'Disjoint pattern database heuristics', 'Korf', 2002, 'Additive pattern databases', 'A04K'],
  ['10.1613/jair.1480', 'Additive Pattern Database Heuristics', 'Felner', 2004, 'Additive pattern databases', 'A04K'],
  ['10.1016/j.artint.2006.09.003', 'Maximizing over multiple pattern databases speeds up heuristic search', 'Holte', 2006, 'Max over multiple PDB heuristics', 'A04K'],
  ['10.1016/S0004-3702(01)00094-7', 'Time complexity of iterative-deepening-A*', 'Korf', 2001, 'IDA* node-count prediction', 'A04K; A04C'],
  ['10.1016/S0004-3702(01)00109-6', 'Sokoban: Enhancing general single-agent search methods using domain knowledge', 'Junghanns', 2001, 'Domain-specific pruning in single-agent puzzle search', 'A04A; A04K'],
  ['10.1016/j.artint.2011.02.001', 'Inconsistent heuristics in theory and practice', 'Felner', 2011, 'Admissible but inconsistent heuristics', 'A04K'],
  ['10.1109/34.297949', 'Enhanced iterative-deepening search', 'Reinefeld', 1994, 'Transposition tables in IDA*', 'A04C; A04E'],
  ['10.1016/S0004-3702(01)00108-4', 'Planning as heuristic search', 'Bonet', 2001, 'Domain-independent heuristics for rules-2 planning', 'A04K; A04L'],
  ['10.1613/jair.1705', 'The Fast Downward Planning System', 'Helmert', 2006, 'Planning-system baseline for rules-2 as planning', 'A04L'],
  ['10.1016/0004-3702(94)90081-7', 'The computational complexity of propositional STRIPS planning', 'Bylander', 1994, 'Complexity of rules-2 as STRIPS planning', 'A04L; A04K'],
  // --- partial-order reduction ---
  ['10.1007/3-540-53863-1_36', 'Stubborn sets for reduced state space generation', 'Valmari', 1991, 'Commutation-based state-space reduction (escape-first pruning)', 'A04A'],
  ['10.1007/3-540-56922-7_34', 'All from one, one for all: on model checking using representatives', 'Peled', 1993, 'Ample sets / partial-order reduction', 'A04A'],
  ['10.1145/1040305.1040315', 'Dynamic partial-order reduction for model checking software', 'Flanagan', 2005, 'Dynamic partial-order reduction', 'A04A'],
  ['10.1145/2535838.2535845', 'Optimal dynamic partial order reduction', 'Abdulla', 2014, 'Optimal POR (one execution per trace)', 'A04A'],
  ['10.1007/3-540-17906-2_30', 'Trace theory', 'Mazurkiewicz', 1987, 'Trace equivalence of commuting removals', 'A04A; R002-02'],
  // --- exact cover / treewidth ---
  ['10.1016/0020-0190(79)90016-4', 'A technique for implementing backtrack algorithms and its application', 'Hitotumatu', 1979, 'Origin of dancing-links list trick', 'A04M (DLX); P05-EXACT'],
  ['10.1137/0608024', 'Complexity of Finding Embeddings in a k-Tree', 'Arnborg', 1987, 'Treewidth NP-hardness / exact algorithm', 'A04F'],
  ['10.1016/j.ic.2009.03.008', 'Treewidth computations I. Upper bounds', 'Bodlaender', 2010, 'Treewidth upper-bound heuristics (min-degree/min-fill)', 'A04F'],
  // --- puzzle complexity ---
  ['10.1016/S0304-3975(01)00173-6', 'Rush Hour is PSPACE-complete, or "Why you should generously tip parking lot attendants"', 'Flake', 2002, 'Complexity of sliding/removal puzzles (rules-2)', 'A04L; A04K'],
  ['10.1016/S0747-7171(08)80001-6', 'The (n2-1)-puzzle and related relocation problems', 'Ratner', 1990, 'NP-hardness of optimal sliding puzzles', 'A04K'],
  ['10.1007/BF03025367', 'Minesweeper is NP-complete', 'Kaye', 2000, 'Puzzle complexity reductions', 'P05 puzzle families'],
  ['10.1007/3-540-44683-4_3', 'Playing Games with Algorithms: Algorithmic Combinatorial Game Theory', 'Demaine', 2001, 'Survey of puzzle complexity', 'A04L; P05'],
  ['10.1201/b10581', 'Games, Puzzles, and Computation', 'Hearn', 2009, 'Constraint-logic framework for puzzle complexity', 'A04L; A04K'],
  ['10.1016/0095-8956(74)90098-7', 'Graph puzzles, homotopy, and the alternating group', 'Wilson', 1974, 'Permutation groups of token puzzles', 'P05-REV'],
  ['10.2307/2369492', 'Notes on the "15" puzzle', 'Johnson', 1879, 'Parity invariants of reversible puzzles', 'P05-REV'],
  ['10.3233/ICG-2008-31103', 'A Survey of NP-Complete Puzzles', 'Kendall', 2008, 'Survey of puzzle NP-completeness', 'P05'],
  // --- statistics ---
  ['10.1080/01621459.1927.10502953', 'Probable Inference, the Law of Succession, and Statistical Inference', 'Wilson', 1927, 'Wilson score interval', 'E08-DES; A04C; M06-FRAME'],
  ['10.1080/00031305.1998.10480550', 'Approximate Is Better than "Exact" for Interval Estimation of Binomial Proportions', 'Agresti', 1998, 'Binomial interval choice (Wilson vs exact)', 'E08-DES; M06-FRAME'],
  ['10.1214/ss/1009213286', 'Interval Estimation for a Binomial Proportion', 'Brown', 2001, 'Binomial interval coverage (recommends Wilson)', 'E08-DES; M06-FRAME'],
];

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]+>/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function sim(a, b) { // token Jaccard
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 1));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 1));
  let i = 0; for (const w of A) if (B.has(w)) i++;
  return A.size + B.size === 0 ? 0 : i / (A.size + B.size - i);
}

let last = 0;
async function getJSON(url) {
  const wait = 400 - (Date.now() - last); if (wait > 0) await sleep(wait);
  last = Date.now();
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 404) return { status: 404 };
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * (k + 1)); continue; }
      if (!r.ok) return { status: r.status };
      return { status: 200, json: await r.json() };
    } catch (e) { await sleep(1500); }
  }
  return { status: -1 };
}

function crossrefInfo(m) {
  const year = (m.issued && m.issued['date-parts'] && m.issued['date-parts'][0][0]) ||
    (m['published-print'] && m['published-print']['date-parts'][0][0]) || null;
  return {
    doi: String(m.DOI).toLowerCase(),
    title: (m.title || [])[0] || '',
    authors: (m.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name || ''),
    families: (m.author || []).map((a) => a.family || a.name || ''),
    year,
    venue: (m['container-title'] || [])[0] || '',
    publisher: m.publisher || '',
    type: m.type || '',
    url: m.URL || ('https://doi.org/' + m.DOI),
    citedBy: m['is-referenced-by-count'],
  };
}

async function checkCandidate([doi, eTitle, eAuthor, eYear, method, agent]) {
  const rec = { requestedDoi: doi, expected: { title: eTitle, author: eAuthor, year: eYear }, method, relatedAgent: agent };
  let cr = await getJSON('https://api.crossref.org/works/' + encodeURIComponent(doi));
  let info = cr.status === 200 ? crossrefInfo(cr.json.message) : null;
  rec.crossrefStatus = cr.status;
  const good = (i) => i && sim(i.title, eTitle) >= 0.5 && i.families.some((f) => norm(f).includes(norm(eAuthor)) || norm(eAuthor).includes(norm(f) || '#'));
  if (!good(info)) {
    const q = `https://api.crossref.org/works?rows=5&query.bibliographic=${encodeURIComponent(eTitle)}&query.author=${encodeURIComponent(eAuthor)}`;
    const s = await getJSON(q);
    rec.searchUsed = true;
    const items = s.status === 200 ? s.json.message.items.map(crossrefInfo) : [];
    const hit = items.find((i) => good(i) && (!i.year || !eYear || Math.abs(i.year - eYear) <= 2));
    if (hit) info = hit;
    else { rec.verdict = 'REJECTED_NO_MATCH'; rec.searchTop = items.slice(0, 3).map((i) => ({ doi: i.doi, title: i.title, year: i.year })); return rec; }
  }
  rec.doi = info.doi;
  rec.crossref = info;
  rec.titleSimilarity = +sim(info.title, eTitle).toFixed(3);
  rec.yearDelta = info.year && eYear ? info.year - eYear : null;
  const oa = await getJSON('https://api.openalex.org/works/doi:' + encodeURIComponent(info.doi));
  rec.openalexStatus = oa.status;
  if (oa.status === 200) {
    const w = oa.json;
    rec.openalex = {
      id: w.id, title: w.title || w.display_name, year: w.publication_year, type: w.type,
      authors: (w.authorships || []).map((a) => a.author && a.author.display_name),
      venue: w.primary_location && w.primary_location.source && w.primary_location.source.display_name,
      citedBy: w.cited_by_count, referencedWorks: (w.referenced_works || []).length,
      openAccess: w.open_access && w.open_access.is_oa, oaUrl: w.open_access && w.open_access.oa_url,
      hasAbstractIndex: !!w.abstract_inverted_index,
    };
    rec.openalexTitleSimilarity = +sim(rec.openalex.title, info.title).toFixed(3);
  }
  const yearOk = rec.yearDelta === null || Math.abs(rec.yearDelta) <= 2;
  rec.verdict = yearOk ? 'BIBLIOGRAPHIC_VERIFIED' : 'REJECTED_YEAR_MISMATCH';
  rec.duplicateOfExisting = known.has(info.doi) || knownTitles.some((t) => sim(t, info.title) >= 0.9);
  if (rec.duplicateOfExisting) rec.verdict = 'SKIPPED_DUPLICATE';
  return rec;
}

// Forward/backward discovery on seeds that are already verified in R002-03 (leads only, not entries).
const SEEDS = [
  ['10.1007/bf00383444', 'Brightwell & Winkler, Counting linear extensions'],
  ['10.1016/s0004-3702(01)00092-3', 'Korf & Felner, Disjoint pattern database heuristics'],
];
async function discovery() {
  const out = [];
  for (const [doi, label] of SEEDS) {
    const w = await getJSON('https://api.openalex.org/works/doi:' + doi);
    if (w.status !== 200) { out.push({ seed: doi, label, status: w.status }); continue; }
    const id = w.json.id.split('/').pop();
    const fwd = await getJSON(`https://api.openalex.org/works?filter=cites:${id}&sort=cited_by_count:desc&per-page=8&select=id,doi,title,publication_year,cited_by_count`);
    const refs = (w.json.referenced_works || []).slice(0, 25).map((u) => u.split('/').pop());
    let back = [];
    if (refs.length) {
      const b = await getJSON(`https://api.openalex.org/works?filter=openalex_id:${refs.join('|')}&sort=cited_by_count:desc&per-page=8&select=id,doi,title,publication_year,cited_by_count`);
      back = b.status === 200 ? b.json.results : [];
    }
    out.push({
      seed: doi, label, openalexId: id, citedBy: w.json.cited_by_count,
      forwardTop: fwd.status === 200 ? fwd.json.results : [], backwardTop: back,
    });
  }
  return out;
}

(async () => {
  const t0 = Date.now();
  const entries = [];
  for (const c of C) {
    const r = await checkCandidate(c);
    entries.push(r);
    console.log(`${r.verdict.padEnd(24)} ${(r.doi || r.requestedDoi).padEnd(36)} ${(r.crossref ? r.crossref.title : r.expected.title).slice(0, 70)}`);
  }
  const disc = await discovery();
  for (const d of disc) {
    console.log(`DISCOVERY ${d.label}: forward ${(d.forwardTop || []).length}, backward ${(d.backwardTop || []).length}`);
    for (const x of [...(d.forwardTop || []), ...(d.backwardTop || [])]) {
      const dd = (x.doi || '').replace('https://doi.org/', '').toLowerCase();
      console.log(`   ${known.has(dd) ? 'KNOWN' : 'lead '} ${x.publication_year} ${dd} ${String(x.title).slice(0, 70)} (cites ${x.cited_by_count})`);
    }
  }
  const counts = {};
  for (const e of entries) counts[e.verdict] = (counts[e.verdict] || 0) + 1;
  const res = {
    agent: 'LIT-A', generatedAt: new Date().toISOString(), runtimeMs: Date.now() - t0,
    method: 'Crossref works/<doi> + title Jaccard>=0.5 + author surname + |year delta|<=2; fallback Crossref query.bibliographic+query.author; second source OpenAlex works/doi:. Review level is BIBLIOGRAPHIC_VERIFIED only (no abstracts or full texts were read by this script).',
    excludedKnownDois: known.size, candidates: C.length, counts, entries, discovery: disc,
  };
  fs.writeFileSync(OUT, JSON.stringify(res, null, 2));
  console.log('counts', JSON.stringify(counts), 'runtimeMs', res.runtimeMs);
})();
