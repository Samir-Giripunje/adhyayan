// A map for the tests of near-cells: about 400 places, a crowded town and thin fields, the same every time. Round the
// dot of the lesson's case (3.0, 3.8, on a line between two squares) the places are laid by hand: the nearest one is
// 32 m away, just over the line, and the nearest one in the dot's own square is 420 m away.
export function places(total = 400) {
  let seed = 7;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const two = (v) => Math.round(v * 100) / 100;
  const out = [[2.97, 3.79], [3.42, 3.8], [2.81, 3.95], [2.66, 3.62], [2.55, 4.02]];
  const clear = ([x, y]) => !(x >= 2.5 && x <= 4 && Math.hypot(x - 3, y - 3.8) < 0.43);
  const add = (x, y) => { const p = [two(x), two(y)]; if (p[0] >= 0 && p[0] <= 8 && p[1] >= 0 && p[1] <= 8 && clear(p)) out.push(p); };
  const bell = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  while (out.length < total * 0.42) add(2.5 + bell() * 0.95, 4.6 + bell() * 0.9);
  while (out.length < total * 0.55) add(5.6 + bell() * 0.6, 2.2 + bell() * 0.5);
  while (out.length < total) add(rand() * 8, rand() * 8);
  return out;
}
