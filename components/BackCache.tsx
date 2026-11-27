"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, useTransition, type ReactNode } from "react";

/*
 * Back-navigation cache (work #61): show the last good data at once, then the fresh answer.
 *
 * Why Back reloaded: the pages render per request, so Next sends the HTML with `Cache-Control: no-store`. Chrome keeps
 * no-store pages out of its back/forward cache (bfcache reason MainResourceHasCacheControlNoStore; in `next dev` the
 * HMR WebSocket too), so coming back from web.teemeup.ai asks the server for the page again, and the data blocks
 * stream in behind their shimmer. The document header is left as it is (crawler-visible caching is protected, see
 * AGENTS.md); instead each data block keeps a copy of what it showed:
 *
 * - <BackCapture> sits inside a block that rendered good Site API data. It renders nothing; in the browser it saves the
 *   block's HTML (scripts removed: no JSON-LD, never the key, never an error body) in sessionStorage under the page
 *   path + block name, when the block mounts and again when the tab leaves the page (pagehide, not unload, so it does
 *   not block the bfcache).
 * - <BackRestore> wraps a block's shimmer (its <Suspense> fallback). On a document load the fallback is never hydrated
 *   (React waits for the data), so a tiny inline script right after the shimmer hides it and puts the saved copy in
 *   its place before the first paint. When the fresh block streams in, React swaps out the whole fallback, saved copy
 *   included: fresh data replaces the cached data, and tee times that are gone disappear. On a client-side
 *   navigation the same component renders the saved copy itself. The copy is a picture of the block (links work,
 *   buttons do nothing until the fresh block is there) and the tee sheet in it is marked "updating…".
 * - <BackFallback> wraps a block's "could not be loaded" state. If the fresh call failed but this tab has a saved copy,
 *   it shows the copy with a short note instead; the friendly "unavailable" state only when there is no copy.
 *
 * - When the browser does keep the page (bfcache: production Chrome restores even these no-store pages when nothing
 *   else blocks it, e.g. no open WebSocket), the old page comes back as it was, instantly. Then `pageshow` (persisted)
 *   asks the server for the page again in the background (router.refresh(): no shimmer, the old data stays on screen,
 *   filters and scroll stay) and the fresh data replaces it; the tee sheet says "updating…" until then. If that
 *   refresh fails, the failed blocks render <BackFallback>, which keeps the saved copy with its note.
 *
 * Tab session only (sessionStorage), keyed per page path and block. Crawlers have no sessionStorage: what they get is
 * unchanged (the script only runs in the shimmer, and changes nothing when there is no copy).
 */

const PREFIX = "tmu:back:v1:";
/** Larger copies are not kept (sessionStorage is ~5 MB per origin; a full course list is ~100 KB). */
const MAX_CHARS = 600_000;

type Kind = "hub" | "course" | "nearby" | "crumb";

export function backKey(path: string, block: Kind): string {
  return `${PREFIX}${path}#${block}`;
}

/** The elements of a block on the page, found by the block's own markup (the block adds no wrapper of its own). */
function blockElements(kind: Kind): Element[] {
  const sel = {
    hub: "#courses > :not(h2):not(script)",
    course: "main > .backdrop, main > .shell.grid",
    nearby: "#nearby",
    crumb: '.crumbs [aria-current="page"] > *',
  }[kind];
  return [...document.querySelectorAll(sel)].filter((el) => !el.closest("[data-back-cached]") && !el.matches("[data-sk], .back-note"));
}

function serialize(els: Element[]): string {
  return els
    .map((el) => {
      const c = el.cloneNode(true) as Element;
      c.querySelectorAll("script, [data-back-cached], .back-note, [data-sk]").forEach((n) => n.remove());
      c.querySelectorAll(".dock.show").forEach((n) => n.classList.remove("show"));
      return c.outerHTML;
    })
    .join("");
}

function read(key: string): string | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? ((JSON.parse(raw) as { html?: string }).html ?? null) : null;
  } catch {
    return null;
  }
}

/** The one background refresh to run when the browser restores the page from its bfcache (see the notes above). */
let refresher: (() => void) | null = null;
let listening = false;
function onPageShow(e: PageTransitionEvent) {
  if (e.persisted) refresher?.();
}

function useBackRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    const run = () => {
      document.documentElement.setAttribute("data-back-refreshing", "");
      start(() => router.refresh());
    };
    refresher = run;
    if (!listening) {
      listening = true;
      window.addEventListener("pageshow", onPageShow);
    }
    return () => {
      if (refresher === run) refresher = null;
      document.documentElement.removeAttribute("data-back-refreshing");
    };
  }, [router]);
  useEffect(() => {
    if (!pending) document.documentElement.removeAttribute("data-back-refreshing");
  }, [pending]);
}

/** Saves the block's HTML for this tab. Renders nothing (no change to the server HTML). */
export function BackCapture({ path, kind }: { path: string; kind: Kind }) {
  useBackRefresh();
  useEffect(() => {
    const key = backKey(path, kind);
    const save = () => {
      try {
        const html = serialize(blockElements(kind));
        if (!html || html.length > MAX_CHARS) return;
        // y: where the visitor was on the page, put back by the restore script before the first paint (Chrome's own
        // scroll restore on a reloaded document comes only after the page has loaded further).
        sessionStorage.setItem(key, JSON.stringify({ html, at: Date.now(), y: kind === "crumb" ? 0 : Math.round(window.scrollY) }));
      } catch {
        // Storage full or blocked: the page works as before, only without the copy.
      }
    };
    save();
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path, kind]);
  return null;
}

const noSubscribe = () => () => {};

/** The saved copy in the browser; null on the server and while hydrating (so both render the same thing). */
function useSaved(key: string): string | null {
  return useSyncExternalStore(noSubscribe, () => read(key), () => null);
}

/**
 * Inline script for a streamed document: hides the shimmer nodes before it (up to the start of the Suspense boundary)
 * and inserts the saved copy. Only reads sessionStorage; does nothing when there is no copy.
 */
function restoreScript(key: string, tag: "div" | "span"): string {
  return `(function(k){try{var r=sessionStorage.getItem(k);if(!r)return;var d=JSON.parse(r),h=d.html;if(!h)return;var s=document.currentScript,n=s.previousSibling;while(n&&n.nodeType!==8){if(n.nodeType===1&&n.tagName!=="TEMPLATE")n.style.display="none";n=n.previousSibling}var w=document.createElement("${tag}");w.setAttribute("data-back-cached","loading");w.innerHTML=h;s.parentNode.insertBefore(w,s);var e=performance.getEntriesByType("navigation")[0];if(d.y>0&&e&&e.type==="back_forward"&&scrollY<d.y)scrollTo({top:d.y,behavior:"instant"})}catch(e){}})(${JSON.stringify(key)})`;
}

/** A block's shimmer, replaced by this tab's saved copy of the block when there is one (see the notes above). */
export function BackRestore({ path, kind, children }: { path: string; kind: Kind; children: ReactNode }) {
  const key = backKey(path, kind);
  const saved = useSaved(key);
  // The script is only for the server HTML (and hydrating it); React never runs scripts it renders in the browser.
  const fromServer = useSyncExternalStore(noSubscribe, () => false, () => true);
  const Tag = kind === "crumb" ? "span" : "div";
  if (saved) return <Tag data-back-cached="loading" dangerouslySetInnerHTML={{ __html: saved }} />;
  return (
    <>
      {children}
      {fromServer && <script dangerouslySetInnerHTML={{ __html: restoreScript(key, Tag) }} />}
    </>
  );
}

/**
 * A block's "could not be loaded" state. With a saved copy in this tab, the copy stays on screen with a short note
 * instead (refresh failed). Never shows the API's answer.
 */
export function BackFallback({ path, kind, children }: { path: string; kind: Kind; children: ReactNode }) {
  useBackRefresh();
  const saved = useSaved(backKey(path, kind));
  if (!saved) return <>{children}</>;
  return (
    <>
      <p className="back-note" role="status">Could not refresh just now. Showing what you saw earlier; times and prices may have changed.</p>
      <div data-back-cached="stale" dangerouslySetInnerHTML={{ __html: saved }} />
    </>
  );
}
