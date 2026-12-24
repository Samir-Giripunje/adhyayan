// Where a notice ("+20 XP", "Your progress was loaded …") stands: in the bar, in room that holds nothing: beside the
// name of the lesson, on the pages between the course and the keys on the right. Only where there is no such room does it
// stand over the name, which steps back while it is there. The bar of a page is looked for again while the
// notice shows, since it may outlive the page it was made on. A page without such a bar keeps the place of the sheet.
import { useRef, useLayoutEffect } from '../lib.js';

const GAP = 14;
const LEAST = 230; // narrower than this no notice can be read
const BESIDE = 190; // (beside the name it may go on a second line, so it needs less)

// The free stretch of a bar: { left, right } or null
const drawn = (el) => (getComputedStyle(el).display === 'contents' ? [...el.children].flatMap(drawn) : el.getClientRects().length ? [el] : []);
function roomIn(bar) {
  const box = bar.getBoundingClientRect();
  if (!box.height || box.bottom < 1) return null;
  const name = bar.querySelector(':scope > [data-notices]');
  const at = [...bar.children].flatMap(drawn).filter((el) => el !== name).map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left);
  // beside the name: the widest gap that nothing stands in, the name's own letters counted
  if (name) {
    const words = document.createRange();
    words.selectNodeContents(name);
    const n = name.getBoundingClientRect(), w = words.getBoundingClientRect();
    const taken = [...at, { left: n.left, right: Math.min(n.right, w.right) }].sort((a, b) => a.left - b.left);
    let end = box.left, free = null;
    for (const r of [...taken, { left: box.right, right: box.right }]) {
      if (r.left - end - 2 * GAP > (free ? free.right - free.left : 0)) free = { left: end + GAP, right: r.left - GAP };
      end = Math.max(end, r.right);
    }
    if (free && free.right - free.left >= BESIDE) return { ...free, box, beside: true };
    const { left } = name.getBoundingClientRect();
    const before = at.filter((r) => r.left <= left).map((r) => r.right + 4);
    return { left: Math.max(left, ...before), right: Math.min(box.right, ...at.map((r) => r.left).filter((x) => x > left)) - GAP, box, name };
  }
  return at.slice(1).map((r, i) => ({ left: at[i].right + GAP, right: r.left - GAP, box })).sort((a, b) => (b.right - b.left) - (a.right - a.left))[0] || null;
}

export function useNoticePlace(shown) {
  const host = useRef();
  useLayoutEffect(() => {
    if (!shown) return undefined;
    let named = null;
    const free = () => { named?.removeAttribute('data-noticed'); named = null; };
    const put = () => {
      const el = host.current;
      if (!el) return;
      const bar = document.querySelector('.d-bar') || document.querySelector('.topbar'); // (the desk lies over the app's own bar)
      const found = bar && roomIn(bar);
      const room = found && (found.beside || found.right - found.left >= LEAST) ? found : null;
      if (named !== (room?.name || null)) free();
      el.toggleAttribute('data-in-bar', !!room);
      el.style.cssText = room ? `left:${Math.round(room.left)}px;right:auto;bottom:auto;top:${Math.round(room.box.top)}px;height:${Math.round(room.box.height)}px;max-width:${Math.round(room.right - room.left)}px` : '';
      if (room?.name) { named = room.name; named.setAttribute('data-noticed', ''); }
    };
    put();
    const again = setInterval(put, 250);
    window.addEventListener('resize', put);
    return () => { clearInterval(again); window.removeEventListener('resize', put); free(); };
  }, [shown]);
  return host;
}
