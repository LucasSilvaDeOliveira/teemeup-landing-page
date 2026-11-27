"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { CourseCard } from "@/components/CourseCard";
import { Icon } from "@/components/Icon";
import { LocationFilter, type LocationTree } from "@/components/LocationFilter";
import type { CardData } from "@/lib/hub";
import { WEB_APP_TAB } from "@/lib/tee-time-link";

/** One card plus where it is, so the list can filter it without asking the server. */
export type HubItem = { card: CardData; region: string; city: string };

type Props = {
  tree: LocationTree;
  country: string;
  /** Every listed course, already in display order. Nothing is dropped: cards past the page size are only hidden. */
  items: HubItem[];
  pageSize?: number;
  /** Shown with the "no courses" message when the list is empty (the Site API timed out, or nothing is listed). */
  emptyAsk?: { label: string; href: string };
};

/**
 * What the golfer had on the list when they left it: filter, how many cards "Show more" had opened, and the scroll
 * position. Kept in memory for this tab only (module scope survives client-side navigation, not a reload), so coming
 * back to /courses (Back, or the "Courses" crumb) shows the same view at once. A reload or a fresh visit starts clean.
 */
type Saved = { state: string | null; city: string; shown: number; scrollY: number };
let saved: Saved | null = null;

/** Start the next visit of /courses with a clean view (the state hub's "All states" choice moves here on purpose). */
export function forgetCourseListView() {
  saved = null;
}

/**
 * The all-courses list with its location filter. Filtering happens in the browser over the full list (about 40
 * courses today), so picking a state changes only this list: no navigation, no reload, no extra API call. The choice is
 * kept in the URL (?state=nc&city=charlotte, via history.replaceState, no scroll jump) so a shared link opens the same
 * view. The server render contains every card, so crawlers see the whole list; state pages stay at
 * /courses/{country}/{region}, linked below the list, and the canonical of /courses?state=… is /courses.
 */
export function HubCourseList({ tree, country, items, pageSize = 24, emptyAsk }: Props) {
  // Coming back in the same tab: start from the saved view, so the first frame is already right (no full list first,
  // no shimmer). The first load of the tab has nothing saved, so it matches the server render (hydration).
  const [restored] = useState(() => saved);
  const [state, setState] = useState<string | null>(restored?.state ?? null);
  const [city, setCity] = useState(restored?.city ?? "");
  const [shown, setShown] = useState(restored?.shown ?? pageSize);

  const c = tree.find((x) => x.code === country) ?? tree[0];
  const s = c?.states.find((x) => x.code === state) ?? null;

  // Coming back: the cards are already in place in this commit, so put the scroll back before the first paint, and
  // make the URL match the filter again (the "Courses" crumb links to plain /courses).
  useLayoutEffect(() => {
    if (!restored) return;
    // "instant": the page has scroll-behavior: smooth, which would glide there (and lose to the browser's own restore).
    window.scrollTo({ top: restored.scrollY, behavior: "instant" });
    const q = new URLSearchParams(window.location.search);
    q.delete("state");
    q.delete("city");
    if (restored.state) q.set("state", restored.state);
    if (restored.state && restored.city) q.set("city", restored.city);
    const qs = q.toString();
    history.replaceState(history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
  }, [restored]);

  // Remember the view while the list is on screen. A layout effect, so the listener is gone before the next page
  // scrolls to its top.
  useLayoutEffect(() => {
    const keep = () => { saved = { state, city, shown, scrollY: window.scrollY }; };
    keep();
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [state, city, shown]);

  // First load of the tab: take the state and city from the URL (the server render is the same for every query string).
  useEffect(() => {
    if (restored) return;
    const q = new URLSearchParams(window.location.search);
    const st = c?.states.find((x) => x.code === q.get("state")?.toLowerCase()) ?? null;
    if (!st) return;
    setState(st.code);
    const ci = q.get("city")?.toLowerCase() ?? "";
    if (st.cities.some((x) => x.id === ci)) setCity(ci);
  }, [c, restored]);

  const apply = (nextState: string | null, nextCity: string) => {
    setState(nextState);
    setCity(nextCity);
    setShown(pageSize);
    const q = new URLSearchParams(window.location.search);
    q.delete("state");
    q.delete("city");
    if (nextState) q.set("state", nextState);
    if (nextState && nextCity) q.set("city", nextCity);
    const qs = q.toString();
    history.replaceState(history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
  };

  const visible = items.filter((x) => (!state || x.region === state) && (!city || x.city === city));
  const rank = new Map(visible.map((x, i) => [x, i]));
  const place = s ? (city ? `${s.cities.find((x) => x.id === city)?.name}, ${s.code.toUpperCase()}` : s.name) : null;

  // Fallback when the list came back empty (e.g. the Site API timed out; lib/courses.ts then caches the page for 30 s
  // only): a message instead of empty selects and "0 courses".
  if (items.length === 0) {
    return (
      <div className="empty" role="status">
        <p>The course list is not available right now. Please try again in a minute, or ask Bob.</p>
        {emptyAsk && <a className="btn btn-primary" href={emptyAsk.href} {...WEB_APP_TAB}>{emptyAsk.label}</a>}
      </div>
    );
  }

  return (
    <>
      <LocationFilter
        tree={tree}
        country={c?.code ?? country}
        state={state}
        city={city}
        onCountry={() => apply(null, "")}
        onState={(code) => apply(code, "")}
        onCity={(id) => apply(state, id)}
      />
      <div className="cardgroup" id="course-list" aria-live="polite">
        <h3>{place ? `Golf courses in ${place}` : "All golf courses"}</h3>
        <p className="hub-count">{visible.length === 1 ? "1 course" : `${visible.length} courses`}</p>
        <div className="near-grid">
          {items.map((x) => {
            const i = rank.get(x);
            return <CourseCard key={x.card.href} card={x.card} heading="h4" hidden={i === undefined || i >= shown} />;
          })}
        </div>
        {visible.length > shown && (
          <button type="button" className="btn btn-ghost hub-more" onClick={() => setShown((n) => n + pageSize)}>
            Show more courses ({visible.length - shown} more)
          </button>
        )}
        {s && (
          <Link className="all" href={s.path} prefetch={false}>See every golf course in {s.name}, by city<Icon name="arrow-right" /></Link>
        )}
      </div>
    </>
  );
}
