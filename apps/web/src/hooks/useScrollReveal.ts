import { useLayoutEffect, useRef } from 'react';

/**
 * Brand motion on scroll: every `[data-reveal]` inside the container rises as it comes into view
 * (from below going down, from above going back up) and fades once it is fully out. The look lives
 * in index.css. State is kept in `data-reveal`, which React never rewrites.
 * Does nothing when the user prefers reduced motion. Pass whatever re-creates the elements as `key`.
 */
export function useScrollReveal<T extends HTMLElement>(key?: unknown) {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    const hiddenState = (rect: DOMRect) => (rect.bottom <= 0 ? 'above' : 'below');

    for (const el of items) {
      const index = el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : 0;
      el.style.setProperty('--reveal-order', String(index % 6));
      const rect = el.getBoundingClientRect();
      // What is already on screen starts settled, so nothing blinks on load.
      el.dataset.reveal = rect.bottom > 0 && rect.top < window.innerHeight ? 'in' : hiddenState(rect);
    }

    // Enter once 12% is visible; leave only when fully out.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (!entry.isIntersecting) el.dataset.reveal = hiddenState(entry.boundingClientRect);
          else if (entry.intersectionRatio >= 0.12) el.dataset.reveal = 'in';
        }
      },
      { threshold: [0, 0.12] },
    );
    items.forEach((el) => observer.observe(el));

    // A jump (nav link) can pass an element without the observer seeing it: aim it by position.
    const aim = () => {
      for (const el of items) {
        if (el.dataset.reveal === 'in') continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom <= 0) el.dataset.reveal = 'above';
        else if (rect.top >= window.innerHeight) el.dataset.reveal = 'below';
      }
    };
    window.addEventListener('scroll', aim, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', aim);
      items.forEach((el) => (el.dataset.reveal = ''));
    };
  }, [key]);

  return ref;
}
