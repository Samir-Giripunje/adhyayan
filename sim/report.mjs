const G = ['G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
const mark = (c, g) => ({ pass: '✓', fail: '✗', partial: '(✓)', 'n/e': '·' }[c.status?.[g]] ?? '·');
const ratios = (c) => Object.entries(c.courses).map(([k, ev]) => `${k.slice(0, 3)} ${ev.g1.ratio ?? '∞'}`).join(' · ');

function why(c) {
  const out = [];
  for (const [course, ev] of Object.entries(c.courses)) {
    if (ev.G2 && !ev.G2.pass) out.push(`${course} G2: deferral ${(ev.G2.defer_share * 100).toFixed(1)}% of study days, age p95 ${ev.G2.age_p95}`);
    if (ev.G3 && !ev.G3.pass) out.push(`${course} G3: peak 4-week reviews ${ev.G3.peak_4wk_review_min} > R ${ev.G3.R}`);
    if (ev.G4 && !ev.G4.pass) out.push(`${course} G4: share mean ${ev.G4.share_mean}, p95 ${ev.G4.share_p95}, unit wait ${ev.G4.unit_wait_median}/${ev.G4.unit_wait_p90}, budget wait ${ev.G4.budget_wait_max}`);
    if (ev.G5 && !ev.G5.pass) out.push(`${course} G5: Retained ${ev.G5.retained_share}`);
    if (ev.G6 && !ev.G6.pass) {
      const k = Object.entries(ev.G6.counts).filter(([, v]) => v).map(([n, v]) => `${n} ${v}`);
      out.push(`${course} G6: ${[...k, ev.G6.incomplete ? `${ev.G6.incomplete} seeds incomplete at 3A` : null, ev.G6.p90_over_median > 1.3 ? `p90/median ${ev.G6.p90_over_median}` : null].filter(Boolean).join(', ')}`);
    }
  }
  if (c.g7 && !c.g7.pass) out.push(`G7: (a) ${c.g7.a.pass ? '✓' : '✗'} ${c.g7.a.margin_se} SE · (b) worst ${c.g7.b.worst_pct}% ${c.g7.b.margin_sd} SD · (c) slope ${c.g7.c.slope} · ${c.g7.d.pass ? 'conclusive' : 'inconclusive'}`);
  return out.join('; ');
}

export function markdown(report, summary) {
  const L = [];
  L.push('# Sim gate report (§6.6)', '');
  L.push(`Report \`${summary.hash}\` · ${report.minutes} min wall on ${report.workers} workers · seeds per cell ${report.seeds.per_cell} (chosen rows confirmed at ${report.seeds.confirm}), G7 ${report.seeds.g7_first} × 26 weeks of the stream, extended to ${report.seeds.g7} when a margin is under 4 SE, stream reports ${report.seeds.stream} × 52 weeks. Learner model and seeds from the engine's \`sim/sim.mjs\` (\`ASSUME\`, \`mulberry\`), run through the real planner, assembler, blueprint, analysis and evidence modules.`, '');
  L.push('## Chosen rows (`framework/admission.json`)', '', '| D | R | s | K | Lifted from | Validated |', '|---|---|---|---|---|---|');
  for (const r of summary.rows) {
    const p = summary.chosen[`${r.D}|${r.R}`];
    L.push(`| ${r.D} | ${r.R} | ${r.s} | ${r.k} | ${r.lifted_from ?? ''} | ${p.fallback ? (p.validated ? 'fallback, passes' : '**unvalidated**') : p.confirmed === false ? 'failed confirmation' : 'yes'} |`);
  }
  L.push('', `Validated: **${summary.validated}**.`, '');
  L.push('## Every evaluated cell', '', '`·` = not evaluated; `(✓)` = passed on the courses that ran before the lazy ladder stopped at a failing course. G7 runs only after G2–G6 pass on all three courses. G1 is reported, not gated: median completion ÷ the closed form A.', '', '| D | Sit | R | s | K | Seeds | G1 (emb · ml · dsa) | G2 | G3 | G4 | G5 | G6 | G7 | Binding m1 / sustained (ML) | Why it failed |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of report.cells) {
    const b = c.binding?.ml ? `${c.binding.ml.month1} / ${c.binding.ml.sustained}` : '';
    L.push(`| ${c.D} | ${c.sittings} | ${c.R} | ${c.s} | ${c.k} | ${c.confirm || report.seeds.per_cell} | ${ratios(c)} | ${G.map((g) => mark(c, g)).join(' | ')} | ${b} | ${why(c)} |`);
  }
  L.push('', '## Controls (K 3, R 15, s 0.30; printed, not gated)', '', '| D | Sit | G1 (emb · ml · dsa) | G2 | G3 | G4 | G5 | G6 | Notes |', '|---|---|---|---|---|---|---|---|---|');
  for (const c of report.controls) L.push(`| ${c.D} | ${c.sittings} | ${ratios(c)} | ${G.slice(0, 5).map((g) => mark(c, g)).join(' | ')} | ${why(c)} |`);
  const p = report.progress;
  L.push('', '## Progress cell (D 30, 1 sitting, R 15, the chosen s and K(60); G6 progress clauses only)', '', `s ${p.s}, K ${p.k}: **${p.pass.G6 ? 'pass' : 'fail'}**. ${Object.entries(p.courses).map(([k, ev]) => `${k}: median ${ev.g1.median_weeks} weeks (A ${ev.g1.A}), p90/median ${ev.G6.p90_over_median}, incomplete ${ev.G6.incomplete}, 10-day stalls ${ev.G6.stall_seeds}, 3-day closures ${ev.G6.closed3_seeds}`).join(' · ')}`, '');
  L.push('## Pace (the 52-week reference stream, one 12-day break in weeks 10–40)', '', '| D | R | s | K | Topics/study day, month 1 | Sustained (months 4+) | Binding m1 / sustained | Deferral w14–26 | w40–52 |', '|---|---|---|---|---|---|---|---|---|');
  for (const s of report.streams) L.push(`| ${s.D} | ${s.R} | ${s.s} | ${s.k} | ${s.pace.month1} | ${s.pace.sustained} | ${s.pace.binding1} / ${s.pace.bindingSustained} | ${(s.deferral_weeks_14_26 * 100).toFixed(1)}% | ${(s.deferral_weeks_40_52 * 100).toFixed(1)}% |`);
  L.push('', 'FP §9.3 reported 1.8% / 8.4% deferral with catch-up on; the gate runs catch-up off.', '');
  L.push('## Findings', '', ...report.findings.map((f) => `- ${f}`), '');
  return `${L.join('\n')}\n`;
}
