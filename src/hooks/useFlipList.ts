import { useCallback, useLayoutEffect, useRef } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useFlipList(orderKey: string, skipIds?: ReadonlySet<string>) {
  const nodeMapRef = useRef<Map<string, HTMLElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const cleanupFnsRef = useRef<Map<string, () => void>>(new Map());

  const setItemRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) {
        nodeMapRef.current.set(id, el);
      } else {
        nodeMapRef.current.delete(id);
        const cleanup = cleanupFnsRef.current.get(id);
        if (cleanup) {
          cleanup();
          cleanupFnsRef.current.delete(id);
        }
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const nextRects = new Map<string, DOMRect>();
    nodeMapRef.current.forEach((el, id) => {
      nextRects.set(id, el.getBoundingClientRect());
    });

    if (!prefersReducedMotion() && prevRectsRef.current.size > 0) {
      nodeMapRef.current.forEach((el, id) => {
        if (skipIds?.has(id)) return;
        const prev = prevRectsRef.current.get(id);
        const next = nextRects.get(id);
        if (!prev || !next) return;

        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

        const prevCleanup = cleanupFnsRef.current.get(id);
        if (prevCleanup) {
          prevCleanup();
          cleanupFnsRef.current.delete(id);
        }

        el.style.transition = 'none';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

        // Force layout commit before transitioning back to natural position
        void el.getBoundingClientRect();

        el.style.transition = 'transform var(--dur-base) var(--ease-out)';
        el.style.transform = 'translate3d(0, 0, 0)';

        const handleEnd = (event: TransitionEvent) => {
          if (event.target === el && event.propertyName === 'transform') {
            el.style.transition = '';
            el.style.transform = '';
            el.removeEventListener('transitionend', handleEnd);
            cleanupFnsRef.current.delete(id);
          }
        };
        el.addEventListener('transitionend', handleEnd);
        cleanupFnsRef.current.set(id, () => {
          el.removeEventListener('transitionend', handleEnd);
          el.style.transition = '';
          el.style.transform = '';
        });
      });
    }

    prevRectsRef.current = nextRects;
  }, [orderKey, skipIds]);

  return { setItemRef };
}
