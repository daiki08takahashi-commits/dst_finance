/* movement: everything glides from where it was to where it is now */
import { useLayoutEffect, useRef } from 'react';
import { still } from '../lib/ui.js';

const EASE = 'cubic-bezier(.22,.8,.24,1)';

/* the dark pill under the chosen tab slides to the next one */
export const useGlide = (selector, vertical) => {
  const box = useRef(null),
    was = useRef(null);
  useLayoutEffect(() => {
    const now = box.current?.querySelector(selector);
    if (!now) return void (was.current = null);
    const next = [now.offsetLeft, now.offsetTop, now.offsetWidth],
      old = was.current;
    was.current = next;
    if (!old || still()) return;
    const dx = old[0] - next[0],
      dy = vertical ? old[1] - next[1] : 0;
    if (!dx && !dy) return;
    now.animate(
      [
        { transform: `translate(${dx}px,${dy}px)`, width: old[2] + 'px' },
        { transform: 'none', width: next[2] + 'px' }
      ],
      { duration: 420, easing: EASE, pseudoElement: '::before' }
    );
    if (!vertical) now.animate([{ color: 'var(--ink)' }, { offset: 0.5 }], { duration: 300 });
  });
  return box;
};

/* a circle fills from its last value to the new one */
export const useFill = p => {
  const ref = useRef(null),
    was = useRef(null);
  useLayoutEffect(() => {
    const first = was.current === null,
      from = was.current ?? 0;
    was.current = p;
    if (from === p || still()) return;
    ref.current.animate([{ strokeDashoffset: 100 - from }, { strokeDashoffset: 100 - p }], {
      duration: first ? 1100 : 600,
      delay: first ? 100 : 0,
      easing: EASE,
      fill: 'backwards'
    });
  }, [p]);
  return ref;
};

/* an amount counts up or down to its new value */
export const useCount = (value, show) => {
  const ref = useRef(null),
    was = useRef(null);
  useLayoutEffect(() => {
    const from = was.current ?? value * 0.6,
      node = ref.current.firstChild;
    was.current = value;
    if (from === value || !node || still()) return;
    const start = performance.now();
    let id;
    const step = t => {
      const q = Math.max(0, Math.min(1, (t - start) / 650));
      node.nodeValue = show(from + (value - from) * (1 - (1 - q) ** 4));
      if (q < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return ref;
};

/* a new page slides in; a new tab inside a page moves only what is under it */
export const useSlide = (page, part, dir) => {
  const ref = useRef(null),
    was = useRef({});
  useLayoutEffect(() => {
    const old = was.current;
    was.current = { page, part };
    if (still() || (old.page === page && old.part === part)) return;
    const parts = old.page === page ? ref.current.querySelectorAll(':scope>:not(.head):not(.seg)') : [ref.current];
    parts.forEach(x =>
      x.animate(
        [
          { opacity: 0, transform: `translateX(${22 * (dir || 1)}px)` },
          { opacity: 1, transform: 'none' }
        ],
        { duration: 420, easing: EASE }
      )
    );
  });
  return ref;
};
