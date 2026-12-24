// Where a picture of names and values stands when its program stands with it, so that its words stay readable. Pure;
// tests/core/picture-fit.test.js. The answer is the same at every step: the drawing never moves or changes size.
export const SMALLEST = 12;                 // px: no word of the drawing is drawn smaller
export const TYPE_PX = 13;                  // the smallest type set in a drawing (css: .d-mem)
export const LEAST = SMALLEST / TYPE_PX;    // so it may be scaled down this far
const CODE_WIDE = 190;                      // px: the least a program beside its drawing is read in
const CODE_WANT = 400;                      // px: beside it, the drawing is not enlarged at the program's cost below this
const CODE_SHORT = 5;                       // lines: fewer under a drawing, and it goes beside instead
const CODE_ENOUGH = 10;                     // lines: a program under its drawing never asks for more

// w, h: the drawing's own size. room: { w, h } for the program and the drawing together (h without what stands beside
// them: title, printed lines, foot). pad: { x, y } the drawing's box adds. line: the program's line height. lines: how many.
// -> { beside, w, h }  the drawing's box in px (w null: the whole width)
export function fit({ w, h, room, pad, line, lines, big }) {
  const list = (n) => n * line + 16;
  const wide = Math.min(big, (room.w - pad.x) / w);
  const need = h * Math.min(LEAST, wide) + pad.y;
  const under = room.h - need;
  // beside: when too little of the program would stand under it, or when there is width to spare and under it the
  // program would be cut short (a narrow tall drawing, as of calls inside calls)
  const roomy = room.w - CODE_WANT - pad.x >= w * LEAST;
  const beside = room.w - CODE_WIDE - pad.x >= w * LEAST && under < list(Math.min(lines, roomy ? CODE_ENOUGH : CODE_SHORT));
  if (beside) {
    const k = Math.max(LEAST, Math.min(big, (room.w - CODE_WANT - pad.x) / w, (room.h - pad.y) / h));
    return { beside, w: Math.ceil(w * k + pad.x), h: null };
  }
  const most = h * wide + pad.y;
  const want = room.h - list(Math.min(lines, CODE_ENOUGH));
  const tall = Math.min(Math.max(want, need), most, room.h - list(Math.min(lines, 3)));
  return { beside, w: null, h: Math.ceil(tall) };
}
