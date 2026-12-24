// Which tabs stand in a row that is too short for all of them. The others wait behind one key at its end ("2 more"), so
// that no name is ever cut and nothing is only to be found by moving the row. Pure; tests/core/tabs-fit.test.js.

// widths: one for each tab · room: the row's · keep: those that must stand there (the one in front, the prompt)
// more: the width of the key → the numbers of the tabs that wait
export function awayTabs(widths, room, keep = [], more = 0) {
  const sum = (list) => list.reduce((a, i) => a + widths[i], 0);
  const all = widths.map((_, i) => i);
  if (sum(all) <= room) return [];
  let stand = all;
  for (const i of all.toReversed()) {
    if (sum(stand) + more <= room) break;
    if (!keep.includes(i)) stand = stand.filter((x) => x !== i);
  }
  return all.filter((i) => !stand.includes(i));
}
