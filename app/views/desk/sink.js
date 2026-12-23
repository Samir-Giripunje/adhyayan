// A box that shows its newest line: it stays at its end while things are added, until he scrolls up himself.
import { useRef, useLayoutEffect, useEffect } from '../../lib.js';

export function useSink(deps) {
  const box = useRef();
  const down = useRef(true);
  useEffect(() => {
    const el = box.current;
    const look = () => { down.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; };
    el.addEventListener('scroll', look, { passive: true });
    return () => el.removeEventListener('scroll', look);
  }, []);
  useLayoutEffect(() => { if (down.current) box.current.scrollTop = box.current.scrollHeight; }, deps);
  return box;
}
