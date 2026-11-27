"use client";

import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Backdrop } from "@/components/FadeImage";

/**
 * Course-card data carried from a list to the course page (feature #36), so the course page shows the name, place and
 * photo at once instead of a shimmer. Two sources, same shape:
 * - the server: the course page looks the course up in the cached course list (lib/courses.ts, 5 minutes) and, when
 *   it is there before the course call answers, renders the skeleton with these values. Works on a direct visit.
 * - this in-tab store: a click on a CourseCard (hub list, state hub, "Golf courses near") remembers the card under its
 *   href, and the skeleton reads it during the client-side navigation. Module scope: kept across client navigation,
 *   gone on a reload (then the server source, or the old shimmer, applies). Never in the URL.
 * The full Site API course still replaces these values when it arrives.
 */
export type CoursePrefill = {
  name: string;
  /** "City, ST" (no distance). */
  place: string;
  photo: { url: string; alt: string; width: number; height: number } | null;
};

const cards = new Map<string, CoursePrefill>();
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Remember a card's data for its course page (called on click, before the navigation starts). */
export function rememberCourse(href: string, p: CoursePrefill) {
  cards.set(href, p);
  listeners.forEach((fn) => fn());
}

/** Card data remembered for this course path in this tab. undefined while hydrating (the server never has it). */
function useRemembered(path: string): CoursePrefill | undefined {
  return useSyncExternalStore(subscribe, () => cards.get(path), () => undefined);
}

/** One prefilled text (name or place) inside a skeleton: the remembered value, else the given shimmer. */
export function PrefillText({ path, field, fallback }: { path: string; field: "name" | "place"; fallback: ReactNode }) {
  const p = useRemembered(path);
  return p ? <>{p[field]}</> : <>{fallback}</>;
}

/** The skeleton's h1: the real "Book {name} tee times with Bob" when the name is known, else the shimmer lines. */
export function PrefillHeading({ path, fallback }: { path: string; fallback: ReactNode }) {
  const p = useRemembered(path);
  return p ? <h1>Book {p.name} tee times <em>with Bob</em></h1> : <>{fallback}</>;
}

/** The hero photo in the skeleton, from the remembered card (same markup as the course body's). */
export function PrefillPhoto({ path }: { path: string }) {
  const p = useRemembered(path);
  return p?.photo ? <Backdrop photo={p.photo} /> : null;
}

/**
 * Wrapper of a block that streams in with the course. `prefilled` (set by the server when its skeleton already showed
 * list data) or a remembered card for `path` adds the `prefilled` class: the name, place and photo that the skeleton
 * already drew then do not fade in again on the swap (see .pf in globals.css).
 */
export function PrefillScope({
  path,
  prefilled,
  as: Tag = "div",
  className,
  style,
  children,
  ...rest
}: {
  path: string;
  prefilled: boolean;
  as?: "div" | "section" | "span";
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id?: string;
  "aria-labelledby"?: string;
}) {
  const remembered = useRemembered(path) !== undefined;
  const cls = [className, prefilled || remembered ? "prefilled" : ""].filter(Boolean).join(" ");
  return <Tag className={cls || undefined} style={style} {...rest}>{children}</Tag>;
}
