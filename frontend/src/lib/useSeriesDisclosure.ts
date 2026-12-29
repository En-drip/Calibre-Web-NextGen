import { useEffect, useLayoutEffect, useRef, useState, startTransition, type MouseEvent } from 'react';

const DURATION = 300;
const EASING = 'cubic-bezier(.2, .7, .2, 1)';

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** How many cards fill the screen below an opened series. The rest are mounted
 *  once the motion is over, so a long series doesn't stall its first frame. */
export function firstBatchSize(cell: { width: number; height: number }, gridWidth: number, viewportHeight: number): number {
  if (cell.width <= 0 || cell.height <= 0) return 24;
  const columns = Math.max(1, Math.ceil(gridWidth / cell.width));
  const rows = Math.ceil(viewportHeight / cell.height) + 1;
  return Math.max(12, columns * rows);
}

/**
 * Opens and closes a series in the book grid in one movement.
 *
 * The layout changes once. The neighbouring cards then travel from their old
 * place to the new one with transforms only, so no frame needs a new layout.
 * `ready` holds the opening back until the books are there: the card doesn't
 * open onto a spinner and then jump to its real height.
 */
export function useSeriesDisclosure(ready: boolean) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [batch, setBatch] = useState(24);
  const before = useRef<Map<Element, DOMRect> | null>(null);
  const running = useRef<Animation[]>([]);

  const change = (next: boolean) => {
    const node = ref.current;
    const grid = node?.parentElement;
    if (node && grid) {
      if (next) setBatch(firstBatchSize(node.getBoundingClientRect(), grid.clientWidth, window.innerHeight));
      before.current = reducedMotion() ? null
        : new Map(Array.from(grid.children, (child) => [child, child.getBoundingClientRect()]));
    }
    setPending(false);
    setOpen(next);
  };

  useEffect(() => {
    if (pending && ready) change(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, ready]);

  useLayoutEffect(() => {
    const node = ref.current;
    const from = before.current;
    before.current = null;
    if (!node || !from || typeof node.animate !== 'function') return;
    running.current.forEach((animation) => animation.cancel());
    const height = window.innerHeight;
    // Read every position before the first write.
    const moves = [...from].filter(([child]) => child !== node && child.isConnected).map(([child, old]) => {
      const now = child.getBoundingClientRect();
      // A card coming from far outside the screen starts at its edge.
      const top = Math.min(Math.max(old.top, -old.height), height);
      return { child, x: old.left - now.left, y: top - now.top, seen: (old.top < height && old.bottom > 0)
        || (now.top < height && now.bottom > 0) };
    }).filter((move) => move.seen && (Math.abs(move.x) > 0.5 || Math.abs(move.y) > 0.5));
    const timing = { duration: DURATION, easing: EASING };
    running.current = moves.map(({ child, x, y }) =>
      child.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], timing));
    running.current.push(node.animate([{ opacity: 0 }, { opacity: 1 }], timing));
  }, [open]);

  // Everything past the first screenful, after the motion.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => startTransition(() => setBatch(Infinity)), DURATION + 50);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => () => running.current.forEach((animation) => animation.cancel()), []);

  const onClick = (event: MouseEvent) => {
    // React sets `open`, so the attribute and the content change in one frame.
    event.preventDefault();
    if (open) change(false);
    else if (ready) change(true);
    else setPending((waiting) => !waiting);
  };

  return { ref, open, pending, batch, onClick };
}
