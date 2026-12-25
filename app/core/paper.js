// The `paper` block: words that somebody wrote or said, as one sheet: a card, a letter, a talk or a page to sign. What
// is wrong with one (in a sentence), what it says in plain text, and which lines a view of it has. Pure;
// tests/core/paper.test.js. Drawn by app/views/desk/paper-block.js, and by each look's paper.css.
export const PAPER_FORMS = ['card', 'letter', 'talk', 'page'];
export const PAPER_NAMES = { card: 'The card', letter: 'The letter', talk: 'The talk', page: 'The page' };

const str = (x) => (Array.isArray(x) ? x.join('\n') : String(x ?? ''));

export function paperBlockIssues(b) {
  const out = [];
  const say = (m) => out.push(`paper${b.title ? ` “${b.title}”` : ''}: ${m}`);
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (!PAPER_FORMS.includes(b.form)) say(`form is one of ${PAPER_FORMS.join(', ')}`);
  if (b.form === 'letter' && !b.from) say('a letter needs from: who wrote it');
  if (b.form && b.form !== 'letter' && !b.title) say('it needs a title (only a letter goes without)');
  if (!lines.length) say('it has no lines');
  if (b.fields && b.form !== 'card') say('only a card has fields');
  if (b.sign && !['page', 'letter'].includes(b.form)) say('only a page or a letter is signed (take out sign)');
  if (b.sign_opens && !b.sign) say('sign_opens needs sign: there is no signature to wake');
  const ids = new Set();
  lines.forEach((l, i) => {
    const at = `line ${i + 1}${l?.id ? ` (${l.id})` : ''}`;
    if (l.id) { if (ids.has(l.id)) say(`${at} has the id of an earlier line`); ids.add(l.id); }
    if (l.head != null && (l.md != null || l.values != null || l.label != null)) say(`${at} is a subheading (head), so it has nothing else`);
    if (l.head == null && l.md == null && l.values == null && l.label == null) say(`${at} has nothing to show (md, values, head, or a label for a blank still to be filled)`);
    if (l.values != null && b.form !== 'card') say(`${at}: only a card has values`);
    if (l.values != null && l.md != null) say(`${at} has both md and values; take one`);
    if (l.values != null && (!b.fields || l.values.length !== b.fields.length)) say(`${at} has ${l.values.length} values, and the card names ${b.fields?.length ?? 0} fields`);
    if ((l.was != null || l.gone) && !b.before) say(`${at} has ${l.was != null ? 'was' : 'gone'}, which needs before: { name, now }`);
    if (l.new && (l.was != null || l.gone)) say(`${at} is new, so it cannot be changed or gone too`);
  });
  if (b.before && !lines.some((l) => l.new || l.was != null || l.gone)) say('before has nothing to show: no line is new, changed or gone');
  return out;
}

// The lines of one view. view: 'now' or 'before'. lit: line ids a later screen points at (a sheet shown again): those
// lines are lit, the others stand quiet, and nothing is marked new or changed.
export function paperLines(b, { view = 'now', lit = null } = {}) {
  const pointed = lit?.length ? new Set(lit) : null;
  let n = 0;
  return (b.lines || []).filter((l) => !(view === 'before' && l.new)).map((l, i) => {
    const key = l.id || `l${i}`;
    if (l.head != null) return { key, n: ++n, head: l.head };
    const state = view === 'before' || pointed ? (view === 'now' && l.gone ? 'gone' : null) : l.new ? 'new' : l.gone ? 'gone' : l.was != null ? 'changed' : null;
    return {
      key, n: ++n, id: l.id, label: l.label, who: l.who, at: l.at, opens: l.opens, state,
      md: view === 'before' && l.was != null ? l.was : l.md, values: l.values, was: state === 'changed' ? l.was : null,
      blank: l.md == null && l.values == null, lit: !!pointed && pointed.has(l.id), quiet: !!pointed && !pointed.has(l.id),
    };
  });
}

// The sheet in plain text, for the tutor, the critic and the reveal rule
export function paperText(b) {
  const head = [b.title, b.from && `From ${b.from}`, b.to && `To ${b.to}`, b.at].filter(Boolean).join(' · ');
  const line = (l) => {
    if (l.head != null) return `${str(l.head)}:`;
    const lead = [l.at, l.who, l.label].filter(Boolean).join(' ');
    const said = l.values ? l.values.map((v, i) => `${b.fields?.[i] ?? ''}: ${str(v)}`).join('; ') : str(l.md);
    const note = l.new ? ' (new)' : l.gone ? ' (taken out)' : l.was != null ? ` (changed, was: ${str(l.was)})` : '';
    return `${lead ? `${lead}: ` : ''}${said}${note}`;
  };
  return [head, ...(b.lines || []).map(line), b.signed && `Signed: ${b.signed}`].filter(Boolean).join('\n');
}

const sheetsIn = (screen) => (screen?.blocks || []).filter((b) => b?.type === 'paper');

// Every sheet of a lesson, and what a screen's `lit` points at
export function paperIssues(topic) {
  const list = topic?.screens || topic?.flow || [];
  return list.flatMap((s, i) => {
    const at = `${topic.screens ? 'screen' : 'step'} ${i + 1}`;
    const own = [...sheetsIn(s), ...(s?.block?.type === 'paper' ? [s.block] : [])].flatMap(paperBlockIssues).map((m) => `${at}: ${m}`);
    if (s?.lit == null) return own;
    const from = list.find((y) => y?.id === s.beside);
    if (!from) return [...own, `${at}: lit needs beside, a screen with a sheet`];
    const ids = new Set(sheetsIn(from).flatMap((b) => (b.lines || []).map((l) => l.id)));
    if (!ids.size) return [...own, `${at}: lit needs beside to name a screen with a sheet`];
    return [...own, ...s.lit.filter((x) => !ids.has(x)).map((x) => `${at}: lit names “${x}”, and the sheet of “${s.beside}” has no line with that id`)];
  });
}
