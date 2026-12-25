// A picture that stands among the words: no more than looked at, as large as its place lets it be.
import { html, useLayoutEffect, useMeasured, useRef } from '../../lib.js';
import { Body } from '../diagram.js';

// The room a drawing has, inside its box's padding. Two rooms that take turns: the smaller one, a drawing made for it
// stands in both.
const room0 = { w: 0, h: 0 };
const near = (a, b) => Math.abs(a.w - b.w) < 2 && Math.abs(a.h - b.h) < 2;
const smaller = (a, b) => (a.w * a.h <= b.w * b.h ? a : b);
export function useRoom(ref) {
  const [room, set] = useMeasured(room0, { same: near, best: smaller });
  useLayoutEffect(() => {
    const el = ref.current;
    const look = () => { const css = getComputedStyle(el); const w = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight); const h = el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom); set({ w, h }); };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
  return room;
}

export function Small({ block, testid = 'desk-small-picture', narrow }) {
  const box = useRef();
  const room = useRoom(box);
  return html`<div class="d-block d-drawing d-small-drawing" ref=${box} data-testid=${testid}>${room.w > 0 && html`<${Body} block=${block} at=${-1} width=${room.w} room=${{ w: room.w, h: narrow ? 350 : 420 }} />`}</div>`;
}
