"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Glyph = { ch: string; id: number; fresh: boolean };

let seq = 0;

/** Keeps the common prefix and suffix, marks the middle as new. */
function diff(prev: Glyph[], next: string): Glyph[] {
  const chars = [...next];
  let a = 0;
  while (a < prev.length && a < chars.length && prev[a].ch === chars[a]) a++;
  let b = 0;
  while (b < prev.length - a && b < chars.length - a && prev[prev.length - 1 - b].ch === chars[chars.length - 1 - b]) b++;
  return [
    ...prev.slice(0, a).map((g) => ({ ...g, fresh: false })),
    ...chars.slice(a, chars.length - b).map((ch) => ({ ch, id: ++seq, fresh: true })),
    ...prev.slice(prev.length - b).map((g) => ({ ...g, fresh: false })),
  ];
}

/**
 * Text that changes by diff: unchanged characters stay put, changed ones rise in,
 * and the box morphs to the new width instead of jumping.
 */
export function DiffText({ text, delay = 0, className = "" }: { text: string; delay?: number; className?: string }) {
  const [state, setState] = useState(() => ({ text, glyphs: [...text].map((ch) => ({ ch, id: ++seq, fresh: false })) }));
  // The old text holds until its turn in a stagger, so nothing blanks out while it waits.
  useEffect(() => {
    if (state.text === text) return;
    const swap = () => setState((s) => (s.text === text ? s : { text, glyphs: diff(s.glyphs, text) }));
    if (!delay) return swap();
    const t = setTimeout(swap, delay);
    return () => clearTimeout(t);
  }, [text, delay, state.text]);

  const inner = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const settled = useRef(false);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const t = requestAnimationFrame(() => (settled.current = true));
    return () => (ro.disconnect(), cancelAnimationFrame(t));
  }, []);

  let n = 0;
  return (
    <span
      className={`inline-block overflow-hidden whitespace-nowrap align-bottom ${settled.current ? "transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]" : ""} ${className}`}
      style={{ width: width ?? undefined }}
    >
      <span ref={inner} className="inline-block">
        {state.glyphs.map((g) =>
          g.fresh ? (
            <span key={g.id} className="diff-in inline-block whitespace-pre" style={{ ["--i" as string]: n++ }}>
              {g.ch}
            </span>
          ) : (
            <span key={g.id} className="whitespace-pre">{g.ch}</span>
          ),
        )}
      </span>
    </span>
  );
}

/** Slides a highlight between items of a row: the active pill morphs from one spot to the next. */
export function useSlider<T extends HTMLElement>(index: number) {
  const items = useRef<(T | null)[]>([]);
  const [box, setBox] = useState<{ left: number; width: number; animate: boolean } | null>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = items.current[index];
    if (!el) return setBox(null);
    const place = () => setBox({ left: el.offsetLeft, width: el.offsetWidth, animate: !first.current });
    place();
    first.current = false;
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index]);
  return { ref: (k: number) => (el: T | null) => void (items.current[k] = el), box };
}
