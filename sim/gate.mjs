#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makePool } from './pool.mjs';
import { emptyAgg, mergeAgg, evaluate, evaluateG7, paceOf, byMonth, deferralBetween } from './criteria.mjs';
import { loadGolden, closedFormA, rMinutes } from './harness.mjs';
import { closedForm } from '../app/core/closedform.js';
import { markdown } from './report.mjs';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
const ROOT = new URL('../', import.meta.url);
const SEEDS = +flag('seeds', 400);
const CONFIRM = +flag('confirm', 1000);
const G7_SEEDS = +flag('g7-seeds', 4000);
const G7_FIRST = +flag('g7-first', 1000);
const STREAM_SEEDS = +flag('stream-seeds', 101);
const CHUNK = +flag('chunk', 8);
const OUT = new URL(`${flag('out', 'sim/out')}/`, ROOT);
const COURSES = ['embeddings', 'ml', 'dsa'];
const S_LADDER = [0.40, 0.35, 0.30];
const K_LADDER = [12, 10, 8, 6];
const ROWS = [{ D: 60, rc: '25%' }, { D: 60, rc: '15' }, { D: 120, rc: '15' }, { D: 120, rc: '25%' }, { D: 180, rc: '15' }, { D: 180, rc: '25%' }];

const pool = makePool(flag('workers') ? +flag('workers') : undefined);
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(5)} s]`, ...a);
const golden = Object.fromEntries(COURSES.map((c) => [c, loadGolden(c)]));
const aggCache = new Map();

async function runSeeds(src, cell, from, to, opts = {}) {
  const jobs = [];
  for (let a = from; a <= to; a += CHUNK) jobs.push(pool.run({ src, cell, from: a, to: Math.min(to, a + CHUNK - 1), opts }));
  const res = await Promise.all(jobs);
  return res.reduce((acc, r) => mergeAgg(acc, r.agg), emptyAgg());
}

const cellKey = (c) => `${c.D}|${c.sittings}|${c.R}|${c.s}|${c.K}`;

async function courseAgg(course, cell, n, opts = {}) {
  const key = `${course}|${cellKey(cell)}|${JSON.stringify(opts)}`;
  const have = aggCache.get(key);
  if (have && have.n >= n) return have.agg;
  const from = have ? have.n + 1 : 1;
  const add = await runSeeds(course, cell, from, n, opts);
  const agg = have ? mergeAgg(have.agg, add) : add;
  aggCache.set(key, { n, agg });
  return agg;
}

function A(course, D, s) {
  return closedFormA(golden[course], D, s) ?? closedForm(golden[course].comps, { D, days: 4, s }).weeks;
}

async function evalCell(cell, { n = SEEDS, lazy = true, g7 = true, progressOnly = false } = {}) {
  const res = { D: cell.D, sittings: cell.sittings, R: cell.rc, s: cell.s, k: cell.K, courses: {}, evaluated: [] };
  let ok = true;
  for (const c of COURSES) {
    const agg = await courseAgg(c, cell, n, { monotone: !progressOnly });
    const ev = evaluate(agg, { A: A(c, cell.D, cell.s), R: cell.R, s: cell.s, progressOnly });
    res.courses[c] = ev;
    const pass = progressOnly ? ev.G6.pass : ['G2', 'G3', 'G4', 'G5', 'G6'].every((g) => ev[g].pass);
    if (!pass) { ok = false; if (lazy) break; }
  }
  const crit = progressOnly ? ['G6'] : ['G2', 'G3', 'G4', 'G5', 'G6'];
  const ran = Object.values(res.courses);
  const full = ran.length === COURSES.length;
  res.status = Object.fromEntries(['G2', 'G3', 'G4', 'G5', 'G6', 'G7'].map((g) => [g, !crit.includes(g) ? 'n/e' : ran.some((ev) => ev[g]?.pass === false) ? 'fail' : full ? 'pass' : 'partial']));
  res.pass = Object.fromEntries(Object.entries(res.status).map(([g, v]) => [g, v === 'pass']));
  res.evaluated = [...crit];
  res.g1_ratio = Math.max(...ran.map((ev) => ev.g1.ratio ?? 99));
  res.ok = progressOnly ? res.pass.G6 : ok;
  if (ok && g7 && !progressOnly) await runG7(res, cell);
  res.binding = Object.fromEntries(Object.entries(res.courses).map(([c, ev]) => [c, ev.reported ? { month1: ev.reported.pace.binding1, sustained: ev.reported.pace.bindingSustained } : null]));
  log(`cell D ${cell.D} · sittings ${cell.sittings} · R ${cell.R} · s ${cell.s} · K ${cell.K}${progressOnly ? ' (progress)' : ''}: ${res.ok ? 'PASS' : 'fail'} · ${Object.entries(res.courses).map(([c, ev]) => `${c} G1 ${ev.g1.ratio}${progressOnly ? ` G6 ${ev.G6.pass ? '✓' : '✗'}` : ` ${['G2', 'G3', 'G4', 'G5', 'G6'].map((g) => `${g}${ev[g].pass ? '✓' : '✗'}`).join(' ')}`}`).join(' | ')}${res.g7 ? ` | G7 ${res.g7.pass ? '✓' : '✗'}` : ''}`);
  return res;
}

async function runG7(res, cell) {
  let agg = await courseAgg('stream-26', cell, Math.min(G7_FIRST, G7_SEEDS), { weeks: 26, xpWeeks: 26 });
  res.g7 = evaluateG7(agg.xp);
  if (!res.g7.d.pass && G7_SEEDS > G7_FIRST) {
    agg = await courseAgg('stream-26', cell, G7_SEEDS, { weeks: 26, xpWeeks: 26 });
    res.g7 = evaluateG7(agg.xp);
  }
  res.pass.G7 = res.g7.pass;
  res.status.G7 = res.g7.pass ? 'pass' : 'fail';
  res.evaluated.push('G7');
  res.ok = res.ok && res.g7.pass;
  log(`  G7 D ${cell.D} · sittings ${cell.sittings} · s ${cell.s} · K ${cell.K}: ${res.g7.pass ? 'pass' : 'fail'} (${res.g7.seeds} seeds; worst rolling ${res.g7.b.worst_pct}%, margins ${res.g7.a.margin_se} / ${res.g7.b.margin_sd} / ${res.g7.c.margin_sd})`);
  return res;
}

const report = { schema: 'adhy.gate-report/1', workers: pool.size, engine_sim: 'sim/vendor/sim.mjs (vendored engine simulator, read-only import: mulberry, ASSUME)', seeds: { per_cell: SEEDS, confirm: CONFIRM, g7: G7_SEEDS, g7_first: G7_FIRST, stream: STREAM_SEEDS }, cells: [], controls: [], progress: null, rows: [], streams: [], findings: [], started: new Date().toISOString() };

const chosen = {};
for (const row of ROWS) {
  const R = rMinutes(row.D, row.rc);
  const alias = ROWS.find((r) => r !== row && r.D === row.D && rMinutes(r.D, r.rc) === R && chosen[`${r.D}|${r.rc}`]);
  if (alias) { chosen[`${row.D}|${row.rc}`] = { ...chosen[`${alias.D}|${alias.rc}`], alias: alias.rc }; log(`row D ${row.D} R ${row.rc} = row R ${alias.rc} (both R = ${R})`); continue; }
  let pick = null;
  for (const s of S_LADDER) {
    for (const K of K_LADDER) {
      const rs = [];
      for (const sittings of [1, 2]) {
        const r = await evalCell({ D: row.D, sittings, R, rc: row.rc, s, K }, { g7: false });
        rs.push(r);
        if (!r.ok) break;
      }
      if (rs.length === 2 && rs.every((r) => r.ok)) for (const r of rs) await runG7(r, { D: row.D, sittings: r.sittings, R, rc: row.rc, s, K });
      report.cells.push(...rs);
      if (rs.length === 2 && rs.every((r) => r.ok)) { pick = { s, k: K }; break; }
    }
    if (pick) break;
  }
  if (!pick) {
    const fb = [];
    for (const sittings of [1, 2]) fb.push(await evalCell({ D: row.D, sittings, R, rc: row.rc, s: 0.30, K: 3 }));
    report.cells.push(...fb);
    pick = { s: 0.30, k: 3, fallback: true, validated: fb.every((x) => x.ok) };
    report.findings.push(`D ${row.D}, R ${row.rc}: no (s, K) on the ladder passed; fallback K = 3 at s = 0.30 ${pick.validated ? 'passes' : 'is UNVALIDATED (one card per topic, R1, is not built)'}.`);
  }
  chosen[`${row.D}|${row.rc}`] = pick;
  log(`row D ${row.D} R ${row.rc}: chosen s ${pick.s}, K ${pick.k}`);
}

if (CONFIRM > SEEDS) {
  for (const row of ROWS) {
    const p = chosen[`${row.D}|${row.rc}`];
    if (p.alias || p.fallback) continue;
    for (const sittings of [1, 2]) {
      const r = await evalCell({ D: row.D, sittings, R: rMinutes(row.D, row.rc), rc: row.rc, s: p.s, K: p.k }, { n: CONFIRM, g7: false });
      r.confirm = CONFIRM;
      report.cells.push(r);
      if (!r.ok) report.findings.push(`D ${row.D}, R ${row.rc}, sittings ${sittings}: the chosen (s ${p.s}, K ${p.k}) failed its ${CONFIRM}-seed confirmation (${Object.entries(r.pass).filter(([g, v]) => !v && g !== 'G7').map(([g]) => g).join(', ')}).`);
      p.confirmed = (p.confirmed ?? true) && r.ok;
    }
  }
}

for (const D of [60, 120, 180]) for (const sittings of [1, 2]) report.controls.push({ ...(await evalCell({ D, sittings, R: 15, rc: '15', s: 0.30, K: 3 }, { lazy: false, g7: false })), control: true });

const s60 = chosen['60|15'];
report.progress = await evalCell({ D: 30, sittings: 1, R: 15, rc: '15', s: s60.s, K: s60.k }, { progressOnly: true });

for (const row of ROWS) {
  const p = chosen[`${row.D}|${row.rc}`];
  if (p.alias) continue;
  const agg = await courseAgg('stream', { D: row.D, sittings: 1, R: rMinutes(row.D, row.rc), s: p.s, K: p.k }, STREAM_SEEDS, { weeks: 52, breakDays: 12 });
  report.streams.push({ D: row.D, R: row.rc, s: p.s, k: p.k, seeds: STREAM_SEEDS, deferral_weeks_14_26: deferralBetween(agg, 14, 26), deferral_weeks_40_52: deferralBetween(agg, 40, 52), pace: paceOf(agg, { from: 4 }), by_month: byMonth(agg) });
  log(`stream D ${row.D} R ${row.rc}: pace month 1 ${report.streams.at(-1).pace.month1}, sustained ${report.streams.at(-1).pace.sustained}; deferral w14–26 ${report.streams.at(-1).deferral_weeks_14_26}, w40–52 ${report.streams.at(-1).deferral_weeks_40_52}`);
}

const kRows = [];
for (const rc of ['15', '25%']) {
  let maxK = 0;
  for (const D of [60, 120, 180]) {
    const p = chosen[`${D}|${rc}`];
    const k = Math.max(p.k, maxK);
    kRows.push({ D, R: rc, s: p.s, k, ...(k !== p.k ? { lifted_from: p.k } : {}) });
    if (k !== p.k) report.findings.push(`K(${D}, R ${rc}) lifted from ${p.k} to ${k} (K(D) = max over D′ ≤ D).`);
    maxK = k;
  }
}
report.rows = kRows;
report.finished = new Date().toISOString();
report.minutes = Math.round((Date.now() - t0) / 600) / 100;
const validated = ROWS.every((r) => { const p = chosen[`${r.D}|${r.rc}`]; return !p.fallback || p.validated; }) && report.progress.pass.G6;
if (!report.progress.pass.G6) report.findings.push('The progress cell (D 30) fails G6’s progress clauses.');
for (const c of report.cells.filter((x) => !x.ok && !x.confirm)) {
  const why = Object.entries(c.courses).flatMap(([course, ev]) => ['G2', 'G3', 'G4', 'G5', 'G6'].filter((g) => ev[g] && !ev[g].pass).map((g) => `${course} ${g}`));
  c.failed_on = [...why, ...(c.g7 && !c.g7.pass ? ['stream G7'] : [])];
}
const body = JSON.stringify(report, null, 2);
const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('gate-report.json', OUT), `${body}\n`);
const admission = {
  rule: 'forecast', horizon_days: 14, s_ladder: [0.4, 0.35, 0.3], s_pregate: 0.4, k_pregate: 6, hands_on_floor: 0.1, cards: 'per-kc',
  cells: [...report.cells, ...report.controls, report.progress].map((c) => ({ D: c.D, sittings: c.sittings, R: c.R, s: c.s, k: c.k, pass: c.pass, g1_ratio: c.g1_ratio, ...(c === report.progress ? { progress_only: true } : {}) })),
  k_by_D: kRows, validated, report_hash: hash,
  findings: report.findings.length ? report.findings : ['Every row passed its first evaluated rung.'],
};
if (!has('no-write')) writeFileSync(new URL('framework/admission.json', ROOT), `${JSON.stringify(admission, null, 2)}\n`);
const summary = { chosen, rows: kRows, hash, validated, minutes: report.minutes };
writeFileSync(new URL('gate-summary.json', OUT), `${JSON.stringify(summary, null, 2)}\n`);
writeFileSync(new URL('GATE_REPORT.md', OUT), markdown(report, summary));
log(`done in ${report.minutes} min · report ${hash} · validated ${validated}`);
for (const r of kRows) log(`  K(${r.D}, R ${r.R}) = ${r.k} at s ${r.s}${r.lifted_from ? ` (lifted from ${r.lifted_from})` : ''}`);
for (const f of report.findings) log(`  finding: ${f}`);
await pool.close();
