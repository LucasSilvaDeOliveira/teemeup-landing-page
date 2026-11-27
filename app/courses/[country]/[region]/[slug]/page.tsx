import { Suspense, type CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackCapture, BackFallback, BackRestore } from "@/components/BackCache";
import { CourseCard } from "@/components/CourseCard";
import { PrefillScope, PrefillText, type CoursePrefill } from "@/components/CoursePrefill";
import { DataBoundary, LoadFailed } from "@/components/DataBoundary";
import { Backdrop } from "@/components/FadeImage";
import { CourseBodySkeleton, NearbySkeleton, SkText } from "@/components/Skeletons";
import { Icon, type IconName } from "@/components/Icon";
import { AskBob, Site, SiteFooter, SiteHeader, Stores } from "@/components/SiteChrome";
import { TeeTimeBrowser } from "@/components/TeeTimeBrowser";
import { addDays, todayAt, toDayView, tzLabel, type DayView } from "@/lib/day-view";
import { BRAND, absoluteUrl, coursePath, indexingAllowed, showGate } from "@/lib/config";
import { indexabilityProblems, isListed } from "@/lib/course-data";
import type { CourseData } from "@/lib/course-data";
import { getCourse, getNearby, listCourses, teeTimeWindowDays } from "@/lib/courses";
import { askBobPrompts, chatLink, formatPhone, metaDescription, milesBetween, metaTitle, openSlots } from "@/lib/derive";
import { courseJsonLd, jsonLdString } from "@/lib/seo";
import { courseCard, coursePlace, hubChatLink } from "@/lib/hub";
import { regionName, regionPath } from "@/lib/regions";
import { resolveAccent } from "@/lib/theme";
import { POLICY_ICONS, amenityIcon } from "@/lib/icons";
import { WEB_APP_TAB } from "@/lib/tee-time-link";

/*
 * Rendered per request, not ISR (see app/courses/page.tsx): the header shows at once and the course and nearby blocks
 * stream in. No generateStaticParams (it would block every request in `next dev`). The course call carries the tee
 * times, so it is no-store: every view calls the Site API (work #25). The course list (nearby block) keeps its 5-minute
 * cache in lib/courses.ts. When the browser shows a copy of this page it already had (Back / Forward), the tee sheet
 * asks /api/tee-times for fresh days on its own (see TeeTimeBrowser).
 */

type Props = { params: Promise<{ country: string; region: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region, slug } = await params;
  const c = await getCourse(country, region, slug);
  if (!c) {
    // No course list either: the Site API is down, not the course unknown. Keep the page (noindex), no 404.
    if (await siteListEmpty()) return { title: `Golf tee times | Book with Bob | ${BRAND.name}`, robots: { index: false, follow: true } };
    // Crawlers that wait for metadata get a real 404 status; browsers get the page's streamed not-found view.
    notFound();
  }
  const path = coursePath({ country, region, slug });
  const canonical = absoluteUrl(path);
  const title = metaTitle(c);
  const description = metaDescription(c);
  const indexable = indexabilityProblems(c).length === 0;
  return {
    title,
    description,
    robots: { index: indexable && indexingAllowed, follow: true },
    alternates: {
      canonical: canonical ?? undefined,
      types: { "text/markdown": `${path}/index.md` },
    },
    openGraph: { type: "website", siteName: BRAND.name, title, description, url: canonical ?? undefined, images: c.facts.photos[0] ? [{ url: c.facts.photos[0].url, width: c.facts.photos[0].width, height: c.facts.photos[0].height, alt: c.facts.photos[0].alt }] : undefined },
    twitter: { card: c.facts.photos[0] ? "summary_large_image" : "summary", title, description, images: c.facts.photos[0] ? [c.facts.photos[0].url] : undefined },
  };
}

/** True when the course list came back empty (timeout / network error / 404 fallback). Same per-request call as the list. */
async function siteListEmpty() {
  return (await listCourses()).length === 0;
}

/** Course colour (if any) for the parts that stream in with the course; see .brand-scope in globals.css. */
function brandStyle(c: CourseData): CSSProperties | undefined {
  return c.facts.themeColor ? ({ "--brand": resolveAccent(c.facts.themeColor).accent } as CSSProperties) : undefined;
}

/** Development banner (NEXT_PUBLIC_SHOW_GATE=1): is this page indexable, and why not. */
async function CourseGate({ course }: { course: Promise<CourseData | null> }) {
  const c = await course;
  if (!c) return null;
  const problems = indexabilityProblems(c);
  return `Publication gate: ${problems.length === 0 ? "indexable" : `noindex (${problems.join("; ")})`}${indexingAllowed ? "" : " · Site-wide noindex (no NEXT_PUBLIC_SITE_URL, or NEXT_PUBLIC_NOINDEX=1)"}`;
}

/**
 * What the course list already knows about this course (name, place, photo), for the skeletons (feature #36).
 * `fromList`: it came from the list before the course call answered, so the prefilled skeleton was on screen.
 */
type Prefill = { data: CoursePrefill; fromList: boolean } | null;

function prefillOf(c: CourseData): CoursePrefill {
  return { name: c.facts.name, place: coursePlace(c), photo: c.facts.photos[0] ?? null };
}

/**
 * Whichever answers first: the course in the course list (5-minute cache, usually ready at once; it is the same call
 * the nearby block makes, so no extra Site API call) or the course itself. A course not in the list waits for the
 * course call. Never rejects.
 */
function coursePrefill(course: Promise<CourseData | null>, list: Promise<CourseData[]>, country: string, region: string, slug: string): Promise<Prefill> {
  const fromCourse: Promise<Prefill> = course.then((c) => (c ? { data: prefillOf(c), fromList: false } : null), () => null);
  const fromList: Promise<Prefill> = list.then(
    (all) => {
      const hit = all.find((c) => c.facts.country === country && c.facts.region === region && c.facts.slug === slug);
      return hit ? { data: prefillOf(hit), fromList: true } : fromCourse;
    },
    () => fromCourse,
  );
  return Promise.race([fromCourse, fromList]);
}

/** Longest the page shell waits for the prefill (the cached list) before it streams without it. */
const PREFILL_WAIT_MS = 60;

/** The promise's value if it settles within `ms`, else undefined (the promise keeps running). */
async function settleWithin<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), ms); });
  try {
    return await Promise.race([p, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Last breadcrumb: the course name, as soon as the list or the course has it; until then the card's name or a shimmer. */
async function CourseCrumb({ prefill, path }: { prefill: Promise<Prefill>; path: string }) {
  const name = (await prefill)?.data.name;
  if (!name) return null;
  return (
    <>
      <PrefillScope as="span" path={path} prefilled={false} className="reveal pf">{name}</PrefillScope>
      <BackCapture path={path} kind="crumb" />
    </>
  );
}

/** Course body skeleton with the list's name, place and photo when the list answers first, then the course body. */
async function PrefilledBody({ prefill, course, ask, path }: { prefill: Promise<Prefill>; course: Promise<CourseData | null>; ask: { label: string; href: string }; path: string }) {
  const p = await prefill;
  return (
    <Suspense fallback={<BackRestore path={path} kind="course"><CourseBodySkeleton path={path} prefill={p?.data} /></BackRestore>}>
      <CourseBody course={course} ask={ask} path={path} prefilled={p?.fromList ?? false} />
    </Suspense>
  );
}

/** Same for the nearby block: its heading carries the course name. */
async function PrefilledNearby({ prefill, course, path }: { prefill: Promise<Prefill>; course: Promise<CourseData | null>; path: string }) {
  const p = await prefill;
  return (
    <Suspense fallback={<BackRestore path={path} kind="nearby"><NearbySkeleton path={path} prefill={p?.data} /></BackRestore>}>
      <NearbyBlock course={course} path={path} prefilled={p?.fromList ?? false} />
    </Suspense>
  );
}

/**
 * Hero photo (Backdrop: positioned against .page, painted under the header, fades in once loaded), hero, tee sheet, questions for Bob, facts, policies, FAQ and the JSON-LD. Streams in as one block (one
 * swap); <CourseBodySkeleton> until then, then a short opacity fade of the new content only (.reveal-parts).
 */
async function CourseBody({ course, ask, path, prefilled }: { course: Promise<CourseData | null>; ask: { label: string; href: string }; path: string; prefilled: boolean }) {
  const c = await course;
  if (!c) {
    // Course and course list both missing: the Site API timed out or is down. Say so inside the page instead of a 404.
    // With a saved copy in this tab (Back from the web app), that copy stays with a note instead (work #61).
    if (await siteListEmpty()) return <BackFallback path={path} kind="course"><div className="shell" style={{ paddingBlock: 48 }}><LoadFailed what="This course" ask={ask} /></div></BackFallback>;
    notFound();
  }

  const f = c.facts;
  const prompts = askBobPrompts(c).map((q) => ({ q, href: chatLink(c, { q }) }));
  const days = c.ops.teeTimes.filter((d) => openSlots(d).length > 0);
  const p = c.ops.policies;
  const policyLines = (["cancellation", "dressCode", "carts", "walking", "groupingNote"] as const)
    .filter((k) => p[k])
    .map((k): { icon: IconName; text: string } => ({ icon: POLICY_ICONS[k], text: p[k] as string }));
  if (p.maxPlayers) policyLines.push({ icon: POLICY_ICONS.maxPlayers, text: `Up to ${p.maxPlayers} players per booking.` });
  if (p.bookingWindowDays) policyLines.push({ icon: POLICY_ICONS.bookingWindowDays, text: `Tee times open ${p.bookingWindowDays} days ahead.` });
  const dayViews: DayView[] = days.map((day) => toDayView(c, day));
  const firstDate = todayAt(f.timeZone);
  const picker = {
    api: `/api/tee-times?${new URLSearchParams({ country: f.country, region: f.region, slug: f.slug }).toString()}`,
    min: firstDate,
    max: addDays(firstDate, teeTimeWindowDays(c) - 1),
    // q and date are filled in by the client with the button's own text and the picked day (work #51).
    askHref: chatLink(c, { q: "__Q__", date: "__DATE__" }),
  };
  const photo = f.photos[0] ?? null;
  // q = the button's visible text, with the real course name (work #51).
  const bobGeneral = chatLink(c, { q: `Ask Bob about ${f.name}` });
  const yardRange = f.optional?.yardsMin && f.optional?.yardsMax ? { min: f.optional.yardsMin, max: f.optional.yardsMax } : null;
  const place = coursePlace(c);

  return (
    <>
    {photo && <Backdrop photo={photo} />}
    {/* has-photo / no-photo set the hero height; the skeleton assumes a photo (most live courses have one).
        reveal-parts: only the parts that replace shimmer bars fade in (.rv marks course data inside fixed text); the
        frame and fixed text the skeleton already showed (tee sheet card, Ask Bob box, buttons, tagline, store badges,
        labels, chips) stay fully visible, so nothing blinks (see globals.css). PrefillScope adds `prefilled` when the
        skeleton already showed the list's name and place: the .pf parts then do not fade in again. */}
    <PrefillScope path={path} prefilled={prefilled} className={`shell grid brand-scope reveal-parts ${photo ? "has-photo" : "no-photo"}`} style={brandStyle(c)}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(courseJsonLd(c)) }} />
      <section className="hero">
        <h1 className="pf">Book {f.name} tee times <em>with Bob</em></h1>
        <p className="where"><Icon name="map-pin" /><span>Tee times · <span className="rv pf">{place}</span></span></p>
        <p className="sub">{BRAND.tagline}</p>
        <div className="cta">
          <a className="btn btn-primary" href={bobGeneral} {...WEB_APP_TAB}><Icon name="chat-circle-dots" /><span>Ask Bob about <span className="rv pf">{f.name}</span></span></a>
          {dayViews.length > 0 && <a className="btn btn-ghost" href="#times">See open tee times</a>}
        </div>
        <Stores links={c.teemeup} />
      </section>

      {dayViews.length > 0 && (
        <aside className="rail" id="times" aria-labelledby="times-h">
          <TeeTimeBrowser name={f.name} days={dayViews} tz={tzLabel(f.timeZone)} picker={picker} renderId={crypto.randomUUID()} />
        </aside>
      )}

      <div className="story">
        {prompts.length > 0 && <AskBob prompts={prompts} links={c.teemeup} />}

        <section className="about" aria-labelledby="about-h">
          <h2 id="about-h">About <span className="rv pf">{f.name}</span></h2>
          {f.description && <p className="lead">{f.description}</p>}
          <dl className="facts">
            <div className="wide"><dt>Address</dt><dd>{f.address.street}, {place} {f.address.postalCode}</dd></div>
            {f.phone && <div><dt>Phone</dt><dd><a className="num" href={`tel:${f.phone}`}>{formatPhone(f.phone)}</a></dd></div>}
            <div><dt>Holes</dt><dd>{f.holes}{f.par ? ` · par ${f.par}` : ""}</dd></div>
            {f.designer && <div><dt>Architect</dt><dd>{f.designer}</dd></div>}
            {f.yearOpened && <div><dt>Opened</dt><dd>{f.yearOpened}</dd></div>}
            {yardRange && <div><dt>Tees</dt><dd className="num">{yardRange.min.toLocaleString("en-US")}–{yardRange.max.toLocaleString("en-US")} yards</dd></div>}
            {f.website && <div><dt>Club website</dt><dd><a href={f.website} rel="noopener">{f.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a></dd></div>}
          </dl>
          <a className="btn btn-line" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${f.name} ${f.address.street} ${f.city} ${f.region}`)}`} rel="noopener">
            <Icon name="navigation-arrow" />Get directions
          </a>
        </section>

        {(f.amenities.length > 0 || policyLines.length > 0) && (
          <div className="duo">
            {f.amenities.length > 0 && (
              <section aria-labelledby="site-h">
                <h2 id="site-h">What is on site</h2>
                <ul className="amen">
                  {f.amenities.map((a) => <li key={a}><span className="badge"><Icon name={amenityIcon(a)} /></span>{a}</li>)}
                </ul>
              </section>
            )}
            {policyLines.length > 0 && (
              <section aria-labelledby="rules-h">
                <h2 id="rules-h">Booking policies</h2>
                <ul className="rules">
                  {policyLines.map((l) => <li key={l.text}><Icon name={l.icon} />{l.text}</li>)}
                </ul>
              </section>
            )}
          </div>
        )}

        {c.ops.faq.length > 0 && (
          <section aria-labelledby="faq-h">
            <h2 id="faq-h">Questions golfers ask</h2>
            <div className="faq">
              {c.ops.faq.map((q) => (
                <div key={q.q}><h3>{q.q}</h3><p>{q.a}</p></div>
              ))}
            </div>
          </section>
        )}
      </div>
    </PrefillScope>
    <BackCapture path={path} kind="course" />
    </>
  );
}

/**
 * "Golf courses near ...". Needs the course list as well (to resolve the nearby ids), which can be the slowest call
 * (chat-v3 cold cache), so it streams on its own: the course itself never waits for it.
 */
async function NearbyBlock({ course, path, prefilled }: { course: Promise<CourseData | null>; path: string; prefilled: boolean }) {
  const c = await course;
  // Course call failed: keep this tab's saved copy of the block (no note; the course block above carries it).
  if (!c) return <BackFallback path={path} kind="nearby">{null}</BackFallback>;
  const f = c.facts;
  const nearby = (await getNearby(c))
    .filter(isListed)
    .map((n) => ({ n, miles: f.geo && n.facts.geo ? milesBetween(f.geo, n.facts.geo) : null }))
    .sort((a, b) => (a.miles ?? 1e9) - (b.miles ?? 1e9));
  if (nearby.length === 0) return null;
  return (
    <>
    <PrefillScope as="section" path={path} prefilled={prefilled} className="shell nearby brand-scope" id="nearby" aria-labelledby="near-h" style={brandStyle(c)}>
      {/* The heading's fixed words were already in the skeleton: only the name (unless prefilled) and the cards fade in. */}
      <h2 id="near-h" className="section-h">Golf courses near <span className="reveal pf">{f.name}</span></h2>
      <div className={`near-grid reveal${nearby.length === 3 ? " feature" : ""}`}>
        {nearby.map(({ n, miles }) => <CourseCard key={n.facts.slug} card={courseCard(n, miles)} />)}
      </div>
      <Link className="all reveal" href={regionPath(f.country, f.region)} prefetch={false}>See all golf courses in {regionName(f.country, f.region)}<Icon name="arrow-right" /></Link>
    </PrefillScope>
    <BackCapture path={path} kind="nearby" />
    </>
  );
}

/**
 * Course page. The header (logo, breadcrumbs up to the state) and footer come from the URL and render at once. The
 * course (one fast by-slug call) and the nearby courses (the course list, slower when chat-v3's cache is cold) are
 * requested in parallel and stream in as separate blocks, each with a shimmer of the same size until it arrives.
 * A timeout gives the existing fallbacks (404 for the course, no nearby section), never an endless shimmer.
 * Prefill (feature #36): the name, place and photo the course list already has show at once instead of a shimmer:
 * from the server's cached list (also on a direct visit), or from the card clicked in this tab (client navigation).
 * The URL carries nothing extra. The course call still replaces them, and everything else keeps its shimmer.
 */
export default async function CoursePage({ params }: Props) {
  const { country, region, slug } = await params;
  await connection();
  const course = getCourse(country, region, slug);
  // Start the list now, in parallel with the course: the nearby block needs it. Each is one call per request (the
  // course no-store, for its tee times; the list from the 5-minute cache).
  const list = listCourses();
  // The blocks await these on their own; this keeps an early failure from being reported as unhandled.
  course.catch(() => {});
  list.catch(() => {});
  const path = coursePath({ country, region, slug });
  const prefill = coursePrefill(course, list, country, region, slug);
  // The cached list answers in a few ms, just after the shell would flush: wait for it briefly, so a direct visit gets
  // the name in its first HTML instead of one shimmer frame. A cold list (or a slow Site API) costs at most this.
  const early = await settleWithin(prefill, PREFILL_WAIT_MS);
  // No name yet: this tab's saved crumb (Back from the web app, work #61), else the card's name or a shimmer.
  const fallbackName = early ? early.data.name : <BackRestore path={path} kind="crumb"><PrefillText path={path} field="name" fallback={<SkText w="14ch" />} /></BackRestore>;
  const askLabel = "Ask Bob for a tee time";
  const ask = { label: askLabel, href: hubChatLink(askLabel, coursePath({ country, region, slug })) };

  return (
    <Site gate={showGate ? <Suspense fallback="Publication gate: loading…"><CourseGate course={course} /></Suspense> : null}>
      <div className="page">
        <SiteHeader
          crumbs={[
            { name: "Courses", href: "/courses" },
            { name: regionName(country, region), href: regionPath(country, region) },
            { name: <Suspense fallback={fallbackName}><CourseCrumb prefill={prefill} path={path} /></Suspense>, href: path },
          ]}
        />

        <main>
          <DataBoundary fallback={<BackFallback path={path} kind="course"><div className="shell" style={{ paddingBlock: 48 }}><LoadFailed what="This course" ask={ask} /></div></BackFallback>}>
            {/* Back from the web app: this tab's last copy of the course instead of the shimmer, until the fresh
                course (and its tee times) streams in (work #61, components/BackCache.tsx). */}
            <Suspense fallback={<BackRestore path={path} kind="course"><CourseBodySkeleton path={path} prefill={early?.data} /></BackRestore>}>
              <PrefilledBody prefill={prefill} course={course} ask={ask} path={path} />
            </Suspense>
          </DataBoundary>

          <DataBoundary fallback={<BackFallback path={path} kind="nearby">{null}</BackFallback>}>
            <Suspense fallback={<BackRestore path={path} kind="nearby"><NearbySkeleton path={path} prefill={early?.data} /></BackRestore>}>
              <PrefilledNearby prefill={prefill} course={course} path={path} />
            </Suspense>
          </DataBoundary>
        </main>

        <SiteFooter
          note="Course details come from public sources and the booking system, and can change. Confirm with the club."
          links={[{ label: "Terms", href: "#" }, { label: "Privacy", href: "#" }, { label: "Markdown version", href: `${path}/index.md` }]}
        />
      </div>
    </Site>
  );
}
