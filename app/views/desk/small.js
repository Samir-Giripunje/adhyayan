// A picture that stands among the words: no more than looked at, as large as its place lets it be.
import { html, useLayoutEffect, useRef, useState } from '../../lib.js';
import { Body } from '../diagram.js';

// The room a drawing has, inside its box's padding.
export function useRoom(ref) {
  const [room, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    const look = () => { const css = getComputedStyle(el); const w = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight); const h = el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom); set((r) => (Math.abs(r.w - w) < 2 && Math.abs(r.h - h) < 2 ? r : { w, h })); };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
  return room;
}

export function Small({ block, testid = 'desk-small-picture' }) {
  const box = useRef();
  const room = useRoom(box);
  return html`<div class="d-block d-drawing d-small-drawing" ref=${box} data-testid=${testid}>${room.w > 0 && html`<${Body} block=${block} at=${-1} width=${room.w} room=${{ w: room.w, h: 420 }} />`}</div>`;
}
