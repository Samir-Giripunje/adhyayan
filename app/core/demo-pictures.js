// A demo of the pictures and widgets the redesigned lessons need (docs/LESSON-DESIGN.md § 8, batch 3): memory
// pictures with lists inside lists and a function that keeps its default list, a traceback beside its numbered
// source with a tap question, fault toggles on a sequence, the queue simulator and the hash ring. The style guide
// shows each one; the smoke tests and the screenshot run serve them as a flow lesson (picturesTopic). The core tests
// hold every block to the gates the Referee runs, so the demo stays a correct example to copy. The content follows
// the pilot designs: py-mutability-aliasing (1b), py-reading-tracebacks, sd-message-queues (screens 3 and 7).
import { flowParts } from './lesson.js';
import { demoBase } from './demo-base.js';

// ── memory: a table of rows, and three arrows to one row ──────────────────────────────────────────────────────────
const G = 'global';
const row = (id, label) => ({ id, type: 'list', label });
const outer = (id, label, refs) => ({ id, type: 'list', label, fields: refs.map((r, i) => ({ name: String(i), ref: r })) });
export const MEM_TABLE = {
  type: 'diagram', id: 'dg-copied-table', kind: 'memory', title: 'A copied table shares its rows',
  alt: 'table and draft point at two different outer lists, but slot 0, 1 and 2 of both point at the same three row lists, so a change to a row through draft shows through table.',
  spec: {
    code: 'table = [[1200, 850], [430, 2150], [990, 75]]\ndraft = table.copy()\ndraft[0].append(300)',
    steps: [
      { line: 1, run: 'table = [[1200, 850], …]', label: 'One outer list holds three row lists', frames: [{ name: G, vars: [{ name: 'table', ref: 'ta' }] }],
        objects: [outer('ta', 'outer', ['r0', 'r1', 'r2']), row('r0', '[1200, 850]'), row('r1', '[430, 2150]'), row('r2', '[990, 75]')] },
      { line: 2, run: 'draft = table.copy()', label: 'A second outer list, the same rows', frames: [{ name: G, vars: [{ name: 'table', ref: 'ta' }, { name: 'draft', ref: 'dr' }] }],
        objects: [outer('ta', 'outer', ['r0', 'r1', 'r2']), outer('dr', 'outer copy', ['r0', 'r1', 'r2']), row('r0', '[1200, 850]'), row('r1', '[430, 2150]'), row('r2', '[990, 75]')] },
      { line: 3, run: 'draft[0].append(300)', label: 'The shared row changes for both', frames: [{ name: G, vars: [{ name: 'table', ref: 'ta' }, { name: 'draft', ref: 'dr' }] }],
        objects: [outer('ta', 'outer', ['r0', 'r1', 'r2']), outer('dr', 'outer copy', ['r0', 'r1', 'r2']), row('r0', '[1200, 850, 300]'), row('r1', '[430, 2150]'), row('r2', '[990, 75]')] },
    ],
  },
};

export const MEM_GRID = {
  type: 'diagram', id: 'dg-one-row-three-times', kind: 'memory', title: 'Three slots, one row',
  alt: 'counts points at an outer list whose three slots all point at the same row list, so setting counts[0][1] to 5 shows in every row.',
  spec: {
    code: 'counts = [[0] * 3] * 3\ncounts[0][1] = 5\nprint(counts)',
    steps: [
      { line: 1, run: 'counts = [[0] * 3] * 3', label: '* 3 repeats the arrow, not the row', frames: [{ name: G, vars: [{ name: 'counts', ref: 'o' }] }], objects: [outer('o', 'outer', ['r', 'r', 'r']), row('r', '[0, 0, 0]')] },
      { line: 2, run: 'counts[0][1] = 5', label: 'One row changes, so every slot shows it', frames: [{ name: G, vars: [{ name: 'counts', ref: 'o' }] }], objects: [outer('o', 'outer', ['r', 'r', 'r']), row('r', '[0, 5, 0]')] },
      { line: 3, run: 'print(counts)', label: 'Three slots print the one row', frames: [{ name: G, vars: [{ name: 'counts', ref: 'o' }] }], objects: [outer('o', 'outer', ['r', 'r', 'r']), row('r', '[0, 5, 0]')], output: ['[[0, 5, 0], [0, 5, 0], [0, 5, 0]]'] },
    ],
  },
};

// ── memory: the function made at the def line keeps its default list; two calls, two frames that come and go ──────
const fn = { id: 'fn', type: 'function', label: 'add_note', fields: [{ name: 'default notes', ref: 'd' }] };
const D = (label) => ({ id: 'd', type: 'list', label });
const call = (id, text) => ({ id, name: 'add_note', vars: [{ name: 'note', value: `"${text}"` }, { name: 'notes', ref: 'd' }] });
const glob = (more = []) => ({ name: G, vars: [{ name: 'add_note', ref: 'fn' }, ...more] });
export const MEM_DEFAULT = {
  type: 'diagram', id: 'dg-default-made-once', kind: 'memory', title: 'The default list is made once',
  alt: 'Running the def line makes the function add_note, which keeps an arrow to one empty list, its default for notes. Each call that leaves notes out gets an arrow to that same list, so the second call appends to the list the first call returned.',
  start: 1,
  pauses: [
    { before: 5, guess: true, turn: { type: 'turn', id: 'tn-demo-second-call', form: 'pick', prompt_md: 'The second call leaves `notes` out too. Where will `notes` point?',
      spec: { options: [
        { id: 'a', md: 'A new empty list', why_md: 'That is what `notes=[]` seems to promise, and the usual guess.' },
        { id: 'b', md: 'The default list, which already holds `"printer jam"`', correct: true, why_md: 'The function made that list once, when `def` ran, and keeps it.' }] },
      explain_md: 'The default was made when the `def` line ran. Every call that leaves `notes` out gets an arrow to that one list.' } },
  ],
  spec: {
    code: 'def add_note(note, notes=[]):\n    notes.append(note)\n    return notes\n\nmonday = add_note("printer jam")\ntuesday = add_note("late delivery")',
    steps: [
      { line: 1, run: 'def add_note(note, notes=[]):', label: 'def makes the function and its default list', frames: [glob()], objects: [fn, D('[]')] },
      { line: 5, run: 'add_note("printer jam")', label: 'The first call: notes gets the default', frames: [glob(), call('c1', 'printer jam')], objects: [fn, D('[]')] },
      { line: 2, run: 'notes.append(note)', label: 'The default list changes', frames: [glob(), call('c1', 'printer jam')], objects: [fn, D("['printer jam']")] },
      { line: 5, run: 'monday = add_note(…)', label: 'The call ends; monday names that list', frames: [glob([{ name: 'monday', ref: 'd' }])], objects: [fn, D("['printer jam']")] },
      { line: 6, run: 'add_note("late delivery")', label: 'The second call gets the same list', frames: [glob([{ name: 'monday', ref: 'd' }]), call('c2', 'late delivery')], objects: [fn, D("['printer jam']")] },
      { line: 2, run: 'notes.append(note)', label: 'It appends to the shared list', frames: [glob([{ name: 'monday', ref: 'd' }]), call('c2', 'late delivery')], objects: [fn, D("['printer jam', 'late delivery']")] },
      { line: 6, run: 'tuesday = add_note(…)', label: 'monday and tuesday: one list', frames: [glob([{ name: 'monday', ref: 'd' }, { name: 'tuesday', ref: 'd' }])], objects: [fn, D("['printer jam', 'late delivery']")] },
    ],
  },
};

// ── a traceback beside its source ─────────────────────────────────────────────────────────────────────────────────
// Real Python 3.12 output (the folders in the path as the design writes them).
const SALES = 'rows = [\n    "Rice,1200",\n    "Tea,950",\n    "Sugar,",\n    "Oil,700",\n]\n\ndef parse(row):\n    item, amount = row.split(",")\n    return item, int(amount)\n\ndef totals_by_item(rows):\n    totals = {}\n    for row in rows:\n        item, amount = parse(row)\n        totals[item] = totals.get(item, 0) + amount\n    return totals\n\nprint(totals_by_item(rows))';
const SALES_TB = `Traceback (most recent call last):
  File "/Users/you/reports/sales.py", line 19, in <module>
    print(totals_by_item(rows))
          ^^^^^^^^^^^^^^^^^^^^
  File "/Users/you/reports/sales.py", line 15, in totals_by_item
    item, amount = parse(row)
                   ^^^^^^^^^^
  File "/Users/you/reports/sales.py", line 10, in parse
    return item, int(amount)
                 ^^^^^^^^^^^
ValueError: invalid literal for int() with base 10: ''`;
export const TRACEBACK = {
  type: 'diagram', id: 'dg-sales-traceback', kind: 'traceback', title: 'The weekly report stops',
  alt: 'A traceback with three entries, sales.py lines 19, 15 and 10, ending in ValueError: invalid literal for int() with base 10, beside the 19-line script.',
  spec: {
    text: SALES_TB,
    sources: [{ file: 'sales.py', code: SALES }],
    labels: [{ part: 'header', text: 'A' }, { part: 1, text: 'B' }, { part: 2, text: 'C' }, { part: 3, text: 'D' }, { part: 'error', text: 'E' }],
    ask: {
      turn: { type: 'turn', id: 'tn-demo-where-stopped', form: 'pick', prompt_md: 'Where was Python when it stopped?',
        spec: { options: [
          { id: 'a', md: 'B: line 19, `print(totals_by_item(rows))`', why_md: 'That is where the chain started. It was waiting for `totals_by_item`.' },
          { id: 'b', md: 'C: line 15, `item, amount = parse(row)`', why_md: 'Line 15 was waiting for `parse` to finish.' },
          { id: 'c', md: 'D: line 10, `return item, int(amount)`', correct: true, why_md: 'The last entry is where Python was. The line under it says what went wrong.' }] },
        explain_md: 'Most recent call last: the bottom entry is the line that was running.' },
      targets: { a: 'entry:1', b: 'entry:2', c: 'entry:3' },
    },
  },
};

// Two files, a `~` marker, an entry with no markers; the question is a line of the program.
const TICKETS = 'from stats import average\n\ntickets = {"North": [4, 6, 5], "South": []}\n\ndef summary(tickets):\n    for team, counts in tickets.items():\n        print(team, average(counts))\n\nsummary(tickets)';
const TICKETS_TB = `Traceback (most recent call last):
  File "tickets.py", line 9, in <module>
    summary(tickets)
  File "tickets.py", line 7, in summary
    print(team, average(counts))
                ^^^^^^^^^^^^^^^
  File "stats.py", line 2, in average
    return sum(values) / len(values)
           ~~~~~~~~~~~~^~~~~~~~~~~~~
ZeroDivisionError: division by zero`;
export const TRACEBACK_LINES = {
  type: 'diagram', id: 'dg-tickets-traceback', kind: 'traceback', title: 'Division by zero, two files deep',
  alt: 'A traceback through tickets.py lines 9 and 7 into stats.py line 2, ending in ZeroDivisionError: division by zero, beside both files.',
  spec: {
    text: TICKETS_TB,
    sources: [{ file: 'tickets.py', code: TICKETS }, { file: 'stats.py', code: 'def average(values):\n    return sum(values) / len(values)' }],
    ask: {
      turn: { type: 'turn', id: 'tn-demo-which-data', form: 'pick', prompt_md: 'Which line holds the data that made `len(values)` zero?',
        spec: { options: [
          { id: 'a', md: 'Line 3: the `tickets` dictionary', correct: true, why_md: 'South has an empty list, and its average divides by `len([])`, which is 0.' },
          { id: 'b', md: 'Line 7: the `print` in the loop', why_md: 'Line 7 passes the counts along; it did not make them.' },
          { id: 'c', md: 'Line 9: `summary(tickets)`', why_md: 'That starts the loop. The empty list was already in the data.' }] },
        explain_md: 'The error is in `stats.py`, but the cause is the data: `"South": []`.' },
      targets: { a: 'line:tickets.py:3', b: 'line:tickets.py:7', c: 'line:tickets.py:9' },
    },
  },
};

// ── fault toggles on a sequence ───────────────────────────────────────────────────────────────────────────────────
export const FAULTS = {
  type: 'diagram', id: 'dg-print-job-faults', kind: 'sequence', title: 'Break the print job',
  alt: 'Checkout sends job 8812 to the queue, which stores it and confirms. The queue hands it to Worker A, which sends the files to the printer, gets printer OK, and acks; the queue then removes the job. You can put a crash, a slow step or a lost ack at five places.',
  spec: {
    participants: [{ id: 'co', label: 'Checkout' }, { id: 'q', label: 'Queue' }, { id: 'wa', label: 'Worker A' }, { id: 'pr', label: 'Printer' }],
    messages: [
      { from: 'co', to: 'q', label: 'send #8812' },
      { from: 'q', to: 'co', label: 'stored, confirm', kind: 'reply' },
      { from: 'co', kind: 'note', label: 'Order placed' },
      { from: 'q', to: 'wa', label: 'deliver #8812' },
      { from: 'wa', to: 'pr', label: 'send files' },
      { from: 'pr', to: 'wa', label: 'printer OK', kind: 'reply' },
      { from: 'wa', to: 'q', label: 'ack #8812' },
      { from: 'q', kind: 'note', label: 'removed' },
    ],
    faults: {
      prompt_md: 'Only the fault shown goes wrong; the next attempt always works. How many books get printed?',
      outcomes: ['no book', 'one book', 'two books'], ok: 'one book', predict: true,
      points: [
        { id: 'q-before-store', kind: 'crash', at: 'q', after: 1, label: 'Queue crashes before storing', outcome: 'one book', skip: [2, 3, 4, 5, 6, 7, 8],
          md: 'Checkout waited for the confirm and never got one, so it sends #8812 again, and that attempt works. Nothing was promised early.' },
        { id: 'a-before-send', kind: 'crash', at: 'wa', after: 4, label: 'A crashes before sending', outcome: 'one book', skip: [5, 6, 7, 8],
          md: 'Nothing reached the printer. The lease runs out, another worker gets #8812, and it prints once. This is the rescue a queue is for.' },
        { id: 'a-slow', kind: 'slow', at: 'wa', after: 4, label: 'A is slow', outcome: 'two books',
          md: 'Nobody crashed. A was slower than its lease, so the queue handed #8812 to another worker, and then A sent the files too.' },
        { id: 'a-after-ok', kind: 'crash', at: 'wa', after: 6, label: 'A crashes after printer OK', outcome: 'two books', skip: [7, 8],
          md: 'The printer had the files, but no ack reached the queue. The lease runs out and another worker sends them again.' },
        { id: 'ack-lost', kind: 'cut', between: ['wa', 'q'], after: 6, label: 'The ack is lost', outcome: 'two books', skip: [7, 8],
          md: 'A did everything right, but the queue never heard. To the queue a lost ack looks just like a crash: it hands the job out again.' },
      ],
    },
  },
};

// ── the queue simulator (sd-message-queues screen 7) ──────────────────────────────────────────────────────────────
export const QUEUE = {
  type: 'visual', id: 'v-sale-workers', widget: 'queue-sim', title: 'How many workers?',
  goal_md: 'Watch two things as you add workers: how high the hump gets, and what happens after the sale ends.',
  alt: 'A chart of jobs waiting against seconds since the sale started, 0 to 900, for 300 orders a second during a 60-second sale and 20 a second after, with a workers slider from 5 to 160.',
  params: {
    profile: [{ until: 60, rate: 300 }], arrivals: 20, workers: { value: 20, min: 5, max: 160, step: 1 }, job_s: 0.5,
    horizon: 900, y_max: 30000, peak_word: 'the sale', peak_label: 'sale ends', last_label: 'last sale order starts',
    x_label: 'seconds since the sale started', answer: 'This is my answer',
  },
  tasks: [
    { id: 't1', prompt: 'Find the fewest workers whose last sale order starts within 60 s, then press **This is my answer**.', when: { all: [{ var: 'answered', op: '==', value: 75 }] },
      aha_md: '75 workers start 150 jobs a second. The backlog peaks at 9,000 when the sale ends, and the last sale order starts 60 s later. 74 workers miss by 1.6 s.' },
    { id: 't2', prompt: 'Now set enough workers that no job ever waits.', when: { all: [{ var: 'workers', op: '>=', value: 150 }] },
      aha_md: '150 workers start 300 a second, so no line ever builds: twice the workers to save at most a minute of waiting.' },
    { id: 't3', prompt: 'Set 9 workers. What happens after the sale?', when: { all: [{ var: 'grows', op: '==', value: 1 }] },
      aha_md: 'The workers are slower than the 20 a second that keep arriving, so the backlog grows for ever and each order waits longer than the one before.' },
  ],
};

// ── the hash ring ─────────────────────────────────────────────────────────────────────────────────────────────────
export const RING = {
  type: 'visual', id: 'v-hash-ring', widget: 'hash-ring', title: 'Add a cache server',
  goal_md: 'Each key belongs to the first server clockwise from it. Switch server **D** on and watch which keys move.',
  alt: 'A ring of 360 positions with three cache servers A, B and C and twelve keys; a fourth server D can be switched on, and the count of keys that move is shown beside it, with hash mod N for comparison.',
  params: {
    size: 360, compare_mod: true,
    servers: [{ id: 'a', label: 'A', pos: 40 }, { id: 'b', label: 'B', pos: 160 }, { id: 'c', label: 'C', pos: 280 }],
    spare: [{ id: 'd', label: 'D', pos: 220 }],
    keys: [
      { id: 'k1', label: 'u1', pos: 12 }, { id: 'k2', label: 'u2', pos: 63 }, { id: 'k3', label: 'u3', pos: 95 }, { id: 'k4', label: 'u4', pos: 131 },
      { id: 'k5', label: 'u5', pos: 177 }, { id: 'k6', label: 'u6', pos: 196 }, { id: 'k7', label: 'u7', pos: 206 }, { id: 'k8', label: 'u8', pos: 243 },
      { id: 'k9', label: 'u9', pos: 268 }, { id: 'k10', label: 'u10', pos: 301 }, { id: 'k11', label: 'u11', pos: 329 }, { id: 'k12', label: 'u12', pos: 352 },
    ],
  },
  tasks: [
    { id: 't1', prompt: 'Switch server D on. How many keys move?', when: { all: [{ var: 'added', op: '==', value: 1 }, { var: 'removed', op: '==', value: 0 }] },
      aha_md: 'Only u5, u6 and u7 move: the keys between B and D, which C held and D now takes. The other nine stay where they were.' },
    { id: 't2', prompt: 'Now switch server B off instead (D off again).', when: { all: [{ var: 'removed', op: '==', value: 1 }, { var: 'added', op: '==', value: 0 }] },
      aha_md: 'B’s keys go to the next server clockwise, C. Keys on A and C do not move at all.' },
  ],
};

// The demo as a flow lesson, served in place of a real topic: it takes only that topic's id and course place (demoBase);
// the smoke tests use sd-cache-basics.
export function picturesTopic(base) {
  const t = {
    ...demoBase(base),
    title: 'Pictures and widgets',
    hook: { md: 'Every picture a redesigned lesson needs, one per step.' },
    answer: 'A demo of the batch 3 pictures and widgets.',
    flow: [
      { id: 's-table', kind: 'explain', title: 'A copied table', md: 'Two outer lists, three rows they share.', block: MEM_TABLE },
      { id: 's-grid', kind: 'explain', title: 'One row, three arrows', md: '`* 3` repeats the arrow.', block: MEM_GRID },
      { id: 's-default', kind: 'explain', title: 'The default list', md: 'Press **Next step** to run the program one step at a time.', block: MEM_DEFAULT },
      { id: 's-traceback', kind: 'example', title: 'Read the traceback', md: 'Point at an entry to see its line.', block: TRACEBACK },
      { id: 's-traceback-2', kind: 'example', title: 'Two files', md: 'Tap the line.', block: TRACEBACK_LINES },
      { id: 's-faults', kind: 'explain', title: 'Break it', md: 'Move the fault.', block: FAULTS },
      { id: 's-queue', kind: 'example', title: 'How many workers?', md: 'Size the workers for the wait.', block: QUEUE },
      { id: 's-ring', kind: 'example', title: 'Consistent hashing', md: 'Add a server.', block: RING },
    ],
    recap: { ask: 'Which picture helped most?', points: ['Pictures show hidden state.', 'Widgets let you try numbers.'], pitfall: 'None.' },
    deeper: [],
    visual_fit: { kind: 'memory', why: 'The demo leads with memory pictures.' },
  };
  return { ...t, parts: flowParts(t) };
}
