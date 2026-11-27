import type { CSSProperties, ReactNode } from "react";
import { PrefillHeading, PrefillPhoto, PrefillText, type CoursePrefill } from "@/components/CoursePrefill";
import { Backdrop } from "@/components/FadeImage";
import { Icon } from "@/components/Icon";
import { Stores } from "@/components/SiteChrome";
import { BRAND } from "@/lib/config";
import { TIME_OF_DAY_LABELS } from "@/lib/tee-sheet-labels";

/**
 * Placeholders shown while a block waits for Site API data (the <Suspense> fallbacks of the pages).
 * Each one reuses the classes of the block it stands in for (.near, .locfilter, .prompt, .sheet, .slot ...), so it takes
 * the same room and nothing moves when the data arrives. Only what comes from the Site API shimmers (course names,
 * places, photos, counts, tee times, questions built from the course); fixed text and frames (labels, headings,
 * buttons, filter boxes, chips) are drawn as they will look, so they never shimmer and never blink on the swap. The sweep stops under prefers-reduced-motion (globals.css).
 * Hidden from screen readers; one polite "Loading ..." line per block says what is coming.
 * `data-sk` marks them for the no-JavaScript rule in app/layout.tsx.
 */

/** A shimmer bar the height of a line of text, `w` wide (any CSS length). */
export function SkText({ w, block }: { w: string; block?: boolean }) {
  return <span className={`sk sk-t${block ? " sk-block" : ""}`} style={{ width: w }} data-sk="" />;
}

/**
 * Several lines of text, one bar each, `ws` the widths. A flex column, so the bars' margins neither collapse with each
 * other nor with the parent's: n bars take exactly n lines of the parent's line height, like the text that replaces them.
 */
export function SkLines({ ws }: { ws: string[] }) {
  return <span className="sk-lines">{ws.map((w, i) => <SkText key={i} w={w} block />)}</span>;
}

function Busy({ label }: { label: string }) {
  return <span className="sr-only" role="status">{label}</span>;
}

/** One course card (photo, name, place), same grid as CourseCard. */
export function CardSkeleton({ i = 0 }: { i?: number }) {
  return (
    <div className="near" aria-hidden="true">
      <div className="ph sk" />
      <div>
        <div className="near-name"><SkText w={["72%", "58%", "80%", "66%"][i % 4]} /></div>
        <p><SkText w={["44%", "52%", "38%", "48%"][i % 4]} /></p>
      </div>
    </div>
  );
}

export function CardGridSkeleton({ n, className = "near-grid" }: { n: number; className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <CardSkeleton key={i} i={i} />)}
    </div>
  );
}

/**
 * Country / state / city selects of LocationFilter as they first show (fixed text, no shimmer). The options and counts
 * come with the data. `inert`: they look like the real ones but cannot be used before the data is there.
 */
function FilterSkeleton({ state = "All states", city }: { state?: string; city?: string }) {
  const boxes: [string, string, boolean][] = [["Country", "United States", false], ["State", state, false], ["City", city ?? "Choose a state first", !city]];
  return (
    <div className="locfilter" aria-hidden="true" inert>
      {boxes.map(([label, text, disabled]) => (
        <label key={label}>
          <span>{label}</span>
          <select name={`filter-${label.toLowerCase()}`} tabIndex={-1} disabled={disabled}><option>{text}</option></select>
        </label>
      ))}
    </div>
  );
}

/** /courses list: filter, "All golf courses", count, first cards. */
export function HubListSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div data-sk="">
      <Busy label="Loading golf courses…" />
      <FilterSkeleton />
      <div className="cardgroup" aria-hidden="true">
        <h3>All golf courses</h3>
        <p className="hub-count"><SkText w="6ch" /></p>
        <CardGridSkeleton n={cards} />
      </div>
    </div>
  );
}

/** State hub list: filter (the state is known from the URL), then a couple of city groups. */
export function RegionListSkeleton({ stateName }: { stateName: string }) {
  return (
    <div data-sk="">
      <Busy label="Loading golf courses…" />
      <FilterSkeleton state={stateName} city="All cities" />
      {[3, 3].map((n, g) => (
        <div className="cardgroup" key={g} aria-hidden="true">
          <h3><SkText w={g ? "9ch" : "12ch"} /></h3>
          <CardGridSkeleton n={n} />
        </div>
      ))}
    </div>
  );
}

/** Question pills of "Try asking Bob". Phones show three, like the real list. */
export function PromptsSkeleton({ n = 4 }: { n?: number }) {
  const widths = ["15rem", "21rem", "18rem", "23rem", "17rem", "20rem"];
  return (
    <div className="prompts" aria-hidden="true" data-sk="">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="prompt sk" data-desktop-only={i >= 3 ? "" : undefined} style={{ "--w": widths[i % widths.length] } as CSSProperties} />
      ))}
    </div>
  );
}

/** Tee time tiles of the tee sheet (the date picker in TeeTimeBrowser has its own copy, to stay out of the client bundle). */
export function SlotsSkeleton({ n = 8 }: { n?: number }) {
  return (
    <ul className="times" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <li key={i} className="slot sk" />)}
    </ul>
  );
}

/**
 * Tee sheet of TeeTimeBrowser as it first renders (3 days + "More", price ribbon, filters, times, day summary, note),
 * so the rail and everything under it keep their place when the course arrives.
 */
function SheetSkeleton({ name }: { name: ReactNode }) {
  return (
    <div className="sheet" aria-hidden="true">
      <div className="sheet-head">
        <h2>Open tee times at {name}</h2>
        <p>Tap a time to book it with Bob. Prices are per player.</p>
        <div className="days" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
          {/* Same rows as the real tiles (three days, then "More" with its calendar icon), so they get their height. */}
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="day sk">
              {i < 3 ? <span className="dow">&nbsp;</span> : <Icon name="calendar-dots" />}
              <span className="md">&nbsp;</span>
              <span className="ct">&nbsp;</span>
            </span>
          ))}
        </div>
      </div>
      <div className="sheet-body">
        <div className="ribbon">
          <div className="ribbon-top"><span>Price through the day</span></div>
          <span className="sk sk-ribbon" />
        </div>
        <div className="filters">
          {/* Fixed labels, drawn as the real chips ("Any" selected). The time-of-day counts come with the data; their
              room is kept (invisible "00") so the chips do not widen when the numbers fade in. */}
          <div className="frow">
            <span className="flabel">Time of day</span>
            <div className="chips tod">
              {TIME_OF_DAY_LABELS.map((l, i) => <span key={l} className="chip" aria-pressed={i === 0}>{l}<small className="num" style={{ visibility: "hidden" }}>00</small></span>)}
            </div>
          </div>
          <div className="frow">
            <span className="flabel">Players</span>
            <div className="chips">{[0, 1, 2, 3, 4].map((n) => <span key={n} className="chip round num" aria-pressed={n === 0}>{n === 0 ? "Any" : n}</span>)}</div>
          </div>
        </div>
        <div className="dayline"><h3><SkText w="55%" /></h3></div>
        {/* Live courses show 0-26 times on the first day (median about 7); 8 is the typical sheet. On desktop the sheet
            has a fixed max height, on phones the difference is below the fold. */}
        <SlotsSkeleton n={8} />
        <p className="daysum"><SkLines ws={["100%", "62%"]} /></p>
        <p className="fine"><SkLines ws={["100%", "40%"]} /></p>
      </div>
    </div>
  );
}

/**
 * Name or place of the course for a skeleton: the server's list value when it has one, else what the clicked card left
 * in this tab (client-side navigation), else the shimmer bar.
 */
function known(path: string, prefill: CoursePrefill | null | undefined, field: "name" | "place", w: string): ReactNode {
  if (prefill) return prefill[field];
  return <PrefillText path={path} field={field} fallback={<SkText w={w} />} />;
}

/**
 * Course page body while the course loads: hero, tee sheet, "Try asking Bob" and "About". Laid out as a course with a
 * photo (what the live Site API sends for most courses), so the hero keeps its height when the data arrives. The photo
 * itself is part of the course block (no placeholder needed: it sits behind the hero and takes no room).
 * Shimmer only where the course goes: its name (the h1 is mostly the name, and its line breaks depend on it), place,
 * questions, description, facts and tee times. The fixed words around them, the buttons, labels and chips show as is.
 * Prefill (feature #36): name, place and hero photo come from the course list when it is known (`prefill` from the
 * server's cached list, or the card clicked in this tab, see components/CoursePrefill), so they show at once; only
 * what the list does not have shimmers.
 */
export function CourseBodySkeleton({ path, prefill }: { path: string; prefill?: CoursePrefill | null }) {
  // "Book {name} tee times with Bob" in 15ch wraps to three lines at both widths for most names.
  const h1Bars = <div className="sk-h1"><SkText w="12ch" /><SkText w="13ch" /><SkText w="8ch" /></div>;
  const name = (w: string) => known(path, prefill, "name", w);
  return (
    <>
    {prefill ? prefill.photo && <Backdrop photo={prefill.photo} /> : <PrefillPhoto path={path} />}
    <div className={`shell grid ${prefill && !prefill.photo ? "no-photo" : "has-photo"}`} data-sk="">
      <Busy label="Loading course and tee times…" />
      <section className="hero" aria-hidden="true">
        {prefill ? <h1>Book {prefill.name} tee times <em>with Bob</em></h1> : <PrefillHeading path={path} fallback={h1Bars} />}
        <p className="where"><Icon name="map-pin" /><span>Tee times · {known(path, prefill, "place", "10ch")}</span></p>
        <p className="sub">{BRAND.tagline}</p>
        <div className="cta">
          <span className="btn btn-primary"><Icon name="chat-circle-dots" /><span>Ask Bob about {name("7ch")}</span></span>
          <span className="btn btn-ghost">See open tee times</span>
        </div>
        <Stores />
      </section>
      <aside className="rail"><SheetSkeleton name={name("9ch")} /></aside>
      <div className="story" aria-hidden="true">
        <section className="ask on-dark">
          <div className="ask-head">
            <div className="bob"><span><img src="/brand/teemeupai_logo.svg" alt="" width={128} height={29} /></span></div>
            <h2>Try asking Bob</h2>
          </div>
          <PromptsSkeleton n={6} />
          <Stores />
        </section>
        <section className="about">
          <h2>About {name("9ch")}</h2>
          <p className="lead"><SkLines ws={["100%", "94%", "70%"]} /></p>
          <dl className="facts">
            {["Address", "Phone", "Holes"].map((l) => <div key={l}><dt>{l}</dt><dd><SkText w="80%" /></dd></div>)}
          </dl>
        </section>
      </div>
    </div>
    </>
  );
}

/** "Golf courses near ..." section of the course page. The course name is prefilled like the body's. */
export function NearbySkeleton({ path, prefill }: { path: string; prefill?: CoursePrefill | null }) {
  return (
    <section className="shell nearby" data-sk="">
      <Busy label="Loading nearby golf courses…" />
      <h2 className="section-h" aria-hidden="true">Golf courses near {known(path, prefill, "name", "9ch")}</h2>
      <CardGridSkeleton n={3} className="near-grid feature" />
    </section>
  );
}
