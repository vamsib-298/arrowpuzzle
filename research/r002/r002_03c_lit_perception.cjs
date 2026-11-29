'use strict';
// R002-03c (agent LIT-B): literature expansion for perception, colour, CVD, psychoacoustics, haptics,
// touch targets / Fitts' law, motion and game feel.
// - No DOI is typed from memory: every candidate is searched on Crossref by title + author surname and is
//   accepted only when normalised-title overlap >= 0.85, an author surname matches and |year delta| <= 1.
// - DOIs already in results_r002_03_literature.json (and results_r002_03b_lit_order.json if present) are skipped.
// - OpenAlex: abstract (inverted index -> text) when available, referenced_works overlap with known DOIs
//   (backward), and top citing works via filter=cites: (forward discovery leads, NOT accepted entries).
// Rate limit: >= 350 ms between requests (< 3 req/s).
// Reproduce: node research\r002\r002_03c_lit_perception.cjs
// Output: research/r002/results_r002_03c_lit_perception.json
const fs = require('node:fs');
const path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const UA = { 'User-Agent': 'ArrowAtlasResearchAudit/0.2 (bibliographic verification; mailto:none)' };

let lastReq = 0;
async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastReq + 350 - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    try {
      const res = await fetch(url, { headers: UA });
      if (res.status === 404) return { status: 404 };
      if (res.ok) return { status: res.status, body: await res.json() };
    } catch {}
    await sleep(1500 * (attempt + 1));
  }
  return { status: 'network_error' };
}

const R = 'research/r002/agents/';
// supports = Arrow Atlas method; report = related R002 agent report
const candidates = [
  // colour science / CVD
  { title: 'Digital video colourmaps for checking the legibility of displays by dichromats', author: 'Viénot', year: 1999, supports: 'CVD simulation (Viénot/Brettel single-plane dichromat projection)', report: R + 'G07-CVD.md' },
  { title: 'The development of the CIE 2000 colour-difference formula: CIEDE2000', author: 'Luo', year: 2001, supports: 'CIEDE2000 palette separation checks', report: R + 'G07-CVD.md' },
  { title: 'Perceptually uniform color space for image signals including high dynamic range and wide gamut', author: 'Safdar', year: 2017, supports: 'Perceptual colour spaces (OKLab/OKLCH alternatives: Jzazbz)', report: R + 'G07-CVD.md' },
  { title: 'An efficient naturalness-preserving image-recoloring method for dichromats', author: 'Kuhn', year: 2008, supports: 'CVD-safe recolouring of arrow palettes', report: R + 'G07-CVD.md' },
  { title: 'Worldwide prevalence of red-green color deficiency', author: 'Birch', year: 2012, supports: 'CVD prevalence (why CVD themes matter)', report: R + 'G07-CVD.md' },
  { title: 'Colour vision deficiency', author: 'Simunovic', year: 2010, supports: 'CVD types (protan/deutan/tritan) background', report: R + 'G07-CVD.md' },
  { title: 'The spectral sensitivities of the middle- and long-wavelength-sensitive cones derived from measurements in observers of known genotype', author: 'Stockman', year: 2000, supports: 'Cone fundamentals underlying LMS-based CVD simulation', report: R + 'G07-CVD.md' },
  { title: 'Spectral sensitivity of the foveal cone photopigments between 400 and 500 nm', author: 'Smith', year: 1975, supports: 'Smith-Pokorny cone fundamentals used by Brettel/Viénot LMS transform', report: R + 'G07-CVD.md' },
  // motion / animation / reduced motion
  { title: 'Smoothness maximization along a predefined path accurately predicts the speed profiles of complex arm movements', author: 'Todorov', year: 1998, supports: 'Minimum-jerk timing along curved arrow paths', report: R + 'M06-FRAME.md' },
  { title: 'Signal-dependent noise determines motor planning', author: 'Harris', year: 1998, supports: 'Smooth (minimum-variance) motion profiles; alternative to minimum jerk', report: R + 'M06-FRAME.md' },
  { title: 'The law relating the kinematic and figural aspects of drawing movements', author: 'Lacquaniti', year: 1983, supports: 'Speed vs curvature (two-thirds power law) for curved arrow motion', report: R + 'M06-FRAME.md' },
  { title: 'Principles of traditional animation applied to 3D computer animation', author: 'Lasseter', year: 1987, supports: 'Easing / anticipation / follow-through (spring-damper feel)', report: R + 'M06-FRAME.md' },
  { title: 'Animation: from cartoons to the user interface', author: 'Chang', year: 1993, supports: 'UI animation principles (slow-in/slow-out, arcs)', report: R + 'M06-FRAME.md' },
  { title: 'Animated Transitions in Statistical Data Graphics', author: 'Heer', year: 2007, supports: 'Staged transition timing', report: R + 'M06-FRAME.md' },
  { title: 'Temporal distortion for animated transitions', author: 'Dragicevic', year: 2011, supports: 'Slow-in/slow-out pacing evidence', report: R + 'M06-FRAME.md' },
  { title: 'A discussion of cybersickness in virtual environments', author: 'LaViola', year: 2000, supports: 'Reduced motion / vestibular discomfort rationale', report: R + 'M06-FRAME.md' },
  { title: 'Simulator Sickness Questionnaire: An Enhanced Method for Quantifying Simulator Sickness', author: 'Kennedy', year: 1993, supports: 'Measuring motion discomfort (reduced-motion evaluation)', report: R + 'M06-FRAME.md' },
  // Fitts / touch targets
  { title: "Fitts' Law as a Research and Design Tool in Human-Computer Interaction", author: 'MacKenzie', year: 1992, supports: "Fitts' law (Shannon formulation) for tap targets", report: R + 'A04J.md' },
  { title: "Towards a standard for pointing device evaluation, perspectives on 27 years of Fitts' law research in HCI", author: 'Soukoreff', year: 2004, supports: "Effective width / throughput for touch-target evaluation", report: R + 'A04J.md' },
  { title: 'Target size study for one-handed thumb use on small touchscreen devices', author: 'Parhi', year: 2006, supports: 'Minimum touch target size (~9.6 mm)', report: R + 'A04J.md' },
  { title: 'Understanding touch', author: 'Holz', year: 2011, supports: 'Touch offset / perceived input point', report: R + 'A04J.md' },
  { title: 'Shift: a technique for operating pen-based interfaces using touch', author: 'Vogel', year: 2007, supports: 'Occlusion / fat-finger problem for small arrows', report: R + 'A04J.md' },
  { title: 'Improving the accuracy of touch screens: an experimental evaluation of three strategies', author: 'Potter', year: 1988, supports: 'Take-off / land-on selection strategies', report: R + 'A04J.md' },
  { title: '100,000,000 taps: analysis and improvement of touch performance in the large', author: 'Henze', year: 2011, supports: 'Systematic tap offsets on phones; target size vs error rate', report: R + 'A04J.md' },
  { title: 'The bubble cursor: enhancing target acquisition by dynamic resizing of the cursor\'s activation area', author: 'Grossman', year: 2005, supports: 'Nearest-target (Voronoi) hit resolution alternative to exact triangle hit', report: R + 'A04J.md' },
  { title: 'Modeling the functional area of the thumb on mobile touchscreen surfaces', author: 'Bergstrom-Lehtovirta', year: 2014, supports: 'Thumb reach for one-handed play', report: R + 'A04J.md' },
  { title: 'Empirical evaluation for finger input properties in multi-touch interaction', author: 'Wang', year: 2009, supports: 'Finger contact area / orientation for hit tests', report: R + 'A04J.md' },
  // latency / synchrony / haptics
  { title: 'Designing for low-latency direct-touch input', author: 'Ng', year: 2012, supports: 'Touch-to-visual latency budget', report: R + 'G07-PERF.md' },
  { title: 'How fast is fast enough?: a study of the effects of latency in direct-touch pointing tasks', author: 'Jota', year: 2013, supports: 'Perceptible touch latency thresholds', report: R + 'G07-PERF.md' },
  { title: 'Towards the Temporally Perfect Virtual Button: Touch-Feedback Simultaneity and Perceived Quality in Mobile Touchscreen Press Interactions', author: 'Kaaresoja', year: 2014, supports: 'Haptic/audio/visual feedback latency and simultaneity windows', report: R + 'G07-HAPTIC.md' },
  { title: 'Temporal frequency characteristics of synchrony-asynchrony discrimination of audio-visual signals', author: 'Fujisaki', year: 2005, supports: 'Audio-visual synchrony thresholds', report: R + 'G07-SOUND.md' },
  { title: 'Audio-tactile superiority over visuo-tactile and audio-visual combinations in the temporal resolution of synchrony perception', author: 'Fujisaki', year: 2009, supports: 'Audio-haptic synchrony thresholds', report: R + 'G07-HAPTIC.md' },
  { title: 'Audiotactile temporal order judgments', author: 'Zampini', year: 2005, supports: 'Audio-tactile temporal order thresholds', report: R + 'G07-HAPTIC.md' },
  { title: 'Investigating the effectiveness of tactile feedback for mobile touchscreens', author: 'Hoggan', year: 2008, supports: 'Benefit of haptic feedback on touchscreen taps', report: R + 'G07-HAPTIC.md' },
  { title: 'Tactile feedback for mobile interactions', author: 'Brewster', year: 2007, supports: 'Phone vibration feedback for button presses', report: R + 'G07-HAPTIC.md' },
  { title: 'A first investigation into the effectiveness of Tactons', author: 'Brown', year: 2005, supports: 'Distinct vibration patterns (haptic(kind) vocabulary)', report: R + 'G07-HAPTIC.md' },
  { title: 'Vibrotactile sensitivity and the frequency response of the Pacinian corpuscle', author: 'Verrillo', year: 1966, supports: 'Vibrotactile frequency sensitivity (~250 Hz peak)', report: R + 'G07-HAPTIC.md' },
  // psychoacoustics / auditory UI
  { title: 'A re-determination of the equal-loudness relations for pure tones', author: 'Robinson', year: 1956, supports: 'Equal-loudness contours (pre-ISO 226)', report: R + 'G07-SOUND.md' },
  { title: 'Equal-loudness-level contours for pure tones', author: 'Suzuki', year: 2004, supports: 'ISO 226:2003 basis for tone loudness balancing', report: R + 'G07-SOUND.md' },
  { title: 'On the psychophysical law', author: 'Stevens', year: 1957, supports: 'Loudness power law (sone scaling of SFX volumes)', report: R + 'G07-SOUND.md' },
  { title: 'Derivation of auditory filter shapes from notched-noise data', author: 'Glasberg', year: 1990, supports: 'ERB critical bands (tone spacing / masking)', report: R + 'G07-SOUND.md' },
  { title: 'Earcons and Icons: Their Structure and Common Design Principles', author: 'Blattner', year: 1989, supports: 'Earcon design for game SFX', report: R + 'G07-SOUND.md' },
  { title: 'Auditory Icons: Using Sound in Computer Interfaces', author: 'Gaver', year: 1986, supports: 'Auditory icons for SFX', report: R + 'G07-SOUND.md' },
  { title: 'An evaluation of earcons for use in auditory human-computer interfaces', author: 'Brewster', year: 1993, supports: 'Earcon recognisability', report: R + 'G07-SOUND.md' },
  // game feel / juice
  { title: 'Game Feel', author: 'Swink', year: 2008, supports: 'Game feel (responsiveness, polish)', report: R + 'M06-FRAME.md' },
  { title: 'Designing Game Feel: A Survey', author: 'Pichlmair', year: 2022, supports: 'Game feel / juice taxonomy', report: R + 'M06-FRAME.md' },
  { title: 'Juicy Game Design: Understanding the Impact of Visual Embellishments on Player Experience', author: 'Hicks', year: 2019, supports: 'Effect of "juice" on player experience', report: R + 'M06-FRAME.md' }
];

function titleScore(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const xs = new Set(x.split(' ')), ys = new Set(y.split(' '));
  let inter = 0; for (const w of xs) if (ys.has(w)) inter++;
  return inter / Math.max(xs.size, ys.size);
}
const meta = m => ({
  doi: String(m.DOI || '').toLowerCase(),
  title: (m.title || [])[0] || '',
  authors: (m.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean),
  year: m.issued?.['date-parts']?.[0]?.[0] ?? null,
  venue: (m['container-title'] || [])[0] || '',
  publisher: m.publisher || '',
  type: m.type,
  citedBy: m['is-referenced-by-count'] ?? null
});
const peerReview = t => ({
  'journal-article': 'peer-reviewed journal article',
  'proceedings-article': 'peer-reviewed conference paper',
  'book': 'book (editorial review, not journal peer review)',
  'monograph': 'book (editorial review, not journal peer review)',
  'book-chapter': 'book chapter (editorial review)',
  'posted-content': 'preprint (not peer reviewed)'
}[t] || 'unknown');

function knownDois() {
  const s = new Set();
  const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'results_r002_03_literature.json'), 'utf8'));
  for (const e of a.existing || []) if (e.source && !e.source.startsWith('http')) s.add(e.source.toLowerCase());
  for (const f of a.found || []) if (f.meta?.doi) s.add(f.meta.doi.toLowerCase());
  const bPath = path.join(__dirname, 'results_r002_03b_lit_order.json');
  let sibling = 0;
  if (fs.existsSync(bPath)) {
    const txt = fs.readFileSync(bPath, 'utf8');
    for (const m of txt.matchAll(/10\.\d{4,9}\/[^\s"']+/g)) { s.add(m[0].toLowerCase()); sibling++; }
  }
  return { set: s, sibling, siblingFile: fs.existsSync(bPath) };
}

const abstractText = inv => {
  if (!inv) return null;
  const words = [];
  for (const [w, pos] of Object.entries(inv)) for (const p of pos) words[p] = w;
  return words.join(' ');
};

async function search(c) {
  const q = 'https://api.crossref.org/works?rows=10&select=DOI,title,author,issued,container-title,publisher,type,is-referenced-by-count&query.bibliographic=' +
    encodeURIComponent(c.title) + '&query.author=' + encodeURIComponent(c.author);
  const r = await getJson(q);
  if (r.status !== 200) return { status: 'search_failed:' + r.status };
  const sur = norm(c.author);
  const scored = r.body.message.items.map(meta).map(m => ({
    m, score: titleScore(m.title, c.title),
    authorOk: m.authors.some(a => norm(a).includes(sur)),
    yearDelta: m.year == null ? 99 : Math.abs(m.year - c.year)
  }));
  scored.sort((a, b) => (b.score - a.score) || (b.authorOk - a.authorOk) || (a.yearDelta - b.yearDelta) || ((b.m.citedBy || 0) - (a.m.citedBy || 0)));
  const ok = scored.filter(s => s.score >= 0.85 && s.authorOk && s.yearDelta <= 1);
  if (!ok.length) {
    const b = scored[0];
    return { status: 'rejected_unmatched', bestGuess: b ? { ...b.m, score: +b.score.toFixed(2), authorOk: b.authorOk, yearDelta: b.yearDelta } : null };
  }
  // prefer non-chapter, non-"components" records with the original-year
  ok.sort((a, b) => (b.score - a.score) || (a.yearDelta - b.yearDelta) || ((b.m.citedBy || 0) - (a.m.citedBy || 0)));
  return { status: 'BIBLIOGRAPHIC_VERIFIED', titleScore: +ok[0].score.toFixed(2), yearDelta: ok[0].yearDelta, meta: ok[0].m, alternatives: ok.slice(1, 3).map(s => s.m.doi) };
}

async function openalex(doi, known) {
  const w = await getJson('https://api.openalex.org/works/doi:' + encodeURIComponent(doi) + '?select=id,cited_by_count,referenced_works,abstract_inverted_index,open_access,primary_location');
  if (w.status !== 200) return { status: w.status };
  const id = w.body.id.split('/').pop();
  const refs = w.body.referenced_works || [];
  let refDois = [];
  if (refs.length) {
    const ids = refs.slice(0, 50).map(x => x.split('/').pop()).join('|');
    const rr = await getJson('https://api.openalex.org/works?filter=openalex:' + ids + '&per-page=50&select=doi');
    if (rr.status === 200) refDois = rr.body.results.map(x => (x.doi || '').replace('https://doi.org/', '').toLowerCase()).filter(Boolean);
  }
  const citing = await getJson('https://api.openalex.org/works?filter=cites:' + id + '&sort=cited_by_count:desc&per-page=3&select=doi,display_name,publication_year,cited_by_count');
  return {
    openalex: id,
    citedByOpenAlex: w.body.cited_by_count,
    oa: w.body.open_access ? { isOa: w.body.open_access.is_oa, status: w.body.open_access.oa_status, url: w.body.open_access.oa_url } : null,
    abstract: abstractText(w.body.abstract_inverted_index),
    backward: { referencedWorks: refs.length, resolvedDois: refDois.length, refsAlreadyKnown: refDois.filter(d => known.has(d)) },
    forwardTopCiting: citing.status === 200 ? citing.body.results.map(x => ({ title: x.display_name, year: x.publication_year, doi: x.doi?.replace('https://doi.org/', ''), citedBy: x.cited_by_count })) : []
  };
}

(async () => {
  const t0 = Date.now();
  const known = knownDois();
  const initialKnown = new Set(known.set);
  const rows = [];
  for (const c of candidates) {
    const s = await search(c);
    const row = { query: { title: c.title, author: c.author, year: c.year }, supports: c.supports, relatedReport: c.report, ...s };
    if (s.status === 'BIBLIOGRAPHIC_VERIFIED') {
      if (initialKnown.has(s.meta.doi)) row.status = 'skipped_duplicate';
      else if (rows.some(r => r.meta?.doi === s.meta.doi && r.status === 'BIBLIOGRAPHIC_VERIFIED')) row.status = 'skipped_duplicate_in_batch';
      else {
        row.url = 'https://doi.org/' + s.meta.doi;
        row.peerReview = peerReview(s.meta.type);
        row.reviewLevel = 'BIBLIOGRAPHIC_VERIFIED';
      }
    }
    rows.push(row);
    console.error(`${row.status.padEnd(28)} ${c.author} ${c.year} ${row.meta?.doi || ''}`);
  }
  const acceptedDois = new Set(rows.filter(r => r.reviewLevel).map(r => r.meta.doi));
  const allKnown = new Set([...initialKnown, ...acceptedDois]);
  for (const r of rows) {
    if (!r.reviewLevel) continue;
    r.openalex = await openalex(r.meta.doi, allKnown);
    if (r.openalex.abstract) r.reviewLevel = 'BIBLIOGRAPHIC_VERIFIED+ABSTRACT_FETCHED';
  }
  const accepted = rows.filter(r => r.reviewLevel);
  const summary = {
    candidates: candidates.length,
    knownDoisSkippedSource: { primary: 'results_r002_03_literature.json', siblingFile: known.siblingFile, siblingDoiMatches: known.sibling, totalKnown: initialKnown.size },
    accepted: accepted.length,
    acceptedWithAbstract: accepted.filter(r => r.openalex?.abstract).length,
    acceptedOpenAccess: accepted.filter(r => r.openalex?.oa?.isOa).length,
    duplicatesSkipped: rows.filter(r => r.status.startsWith('skipped')).map(r => `${r.query.author} ${r.query.year} ${r.meta.doi}`),
    rejected: rows.filter(r => r.status.startsWith('rejected') || r.status.startsWith('search_failed')).map(r => ({ q: `${r.query.author} ${r.query.year}: ${r.query.title}`, status: r.status, best: r.bestGuess ? `${r.bestGuess.doi} | ${r.bestGuess.title} | ${r.bestGuess.year} | score ${r.bestGuess.score} authorOk ${r.bestGuess.authorOk}` : null })),
    ms: Date.now() - t0
  };
  const out = {
    generatedAt: new Date().toISOString(),
    agent: 'LIT-B',
    method: 'Crossref works?query.bibliographic+query.author (accept: title overlap>=0.85, author surname match, |dYear|<=1); OpenAlex works/doi: (abstract_inverted_index, referenced_works, open_access); OpenAlex filter=cites: (forward leads only). Review level BIBLIOGRAPHIC_VERIFIED+ABSTRACT_FETCHED means the abstract text was retrieved, not that the paper was read.',
    summary, entries: rows
  };
  fs.writeFileSync(path.join(__dirname, 'results_r002_03c_lit_perception.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(JSON.stringify(summary, null, 1));
})();
