import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { AskBobBox } from "@/components/AskBobBox";
import { BackCapture, BackFallback, BackRestore } from "@/components/BackCache";
import { DataBoundary, LoadFailed } from "@/components/DataBoundary";
import { HubPage } from "@/components/HubPage";
import { HubCourseList } from "@/components/HubCourseList";
import { HubListSkeleton } from "@/components/Skeletons";
import { PromptLinks } from "@/components/SiteChrome";
import { APP, BRAND, absoluteUrl, coursePath, showGate } from "@/lib/config";
import { byAvailability, courseCard, hubChatLink, hubGateText, hubIndexable, hubPrompts, listedCourses, locationTree, publishedCourses, slugify } from "@/lib/hub";
import { courseListAvailable } from "@/lib/courses";
import { hubJsonLd, jsonLdString } from "@/lib/seo";
import { WEB_APP_TAB } from "@/lib/tee-time-link";

/*
 * Rendered per request (connection() below), not ISR. Next sends nothing for an ISR page it has not cached yet until
 * the whole render, data included, is done (measured: first byte at 11.5 s with the list at chat-v3's cold 11.3 s), so
 * the shimmer would never show. Per request, the header and hero go out at once and the data blocks stream in. Caching
 * moves to the Site API fetches (lib/courses.ts: 5 min for courses, served stale while refreshing, only 200 answers
 * kept), so chat-v3 still gets at most one list call per 5 minutes and a timed-out call is retried by the next visit.
 */

export async function generateMetadata(): Promise<Metadata> {
  // Site API down: same metadata as the existing empty-list fallback (a timeout already gave published = []).
  const published = (await courseListAvailable()) ? await publishedCourses() : [];
  return {
    title: `Golf Tee Times Across the US | Book with Bob | ${BRAND.name}`,
    description: "Find and book golf tee times across the US in a chat with Bob, the AI that finds your tee time.",
    robots: { index: hubIndexable(published.length), follow: true },
    alternates: { canonical: absoluteUrl("/courses") ?? undefined },
  };
}

/** Everything this hub needs from the Site API. One list call behind it (cached per request), read in parallel. */
/** null when the Site API list call failed (non-2xx, timeout, unreadable): the page then shows <CoursesUnavailable>. */
async function loadHub() {
  if (!(await courseListAvailable())) return null;
  const [courses, published, tree] = await Promise.all([listedCourses(), publishedCourses(), locationTree()]);
  return { courses, published, tree };
}
type HubData = Awaited<ReturnType<typeof loadHub>>;

const ASK = "Find me a tee time near me";

/** The course list with its filter, plus the list's JSON-LD. Streams in; <HubListSkeleton> until then. */
/** Shown instead of the list when the Site API failed. Never includes the API's answer or the key. */
function CoursesUnavailable() {
  return (
    <div className="empty" role="status">
      <p>Courses are unavailable right now, please try again.</p>
      <a className="btn btn-primary" href={hubChatLink(ASK, "/courses")} {...WEB_APP_TAB}>Ask Bob for a tee time</a>
    </div>
  );
}

async function CourseListBlock({ data }: { data: Promise<HubData> }) {
  const loaded = await data;
  // Site API failed: this tab's saved copy of the list with a note, else the friendly "unavailable" state (work #61).
  if (!loaded) return <BackFallback path="/courses" kind="hub"><CoursesUnavailable /></BackFallback>;
  const { courses, tree } = loaded;
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString(
            hubJsonLd(
              [{ name: BRAND.name, path: "/" }, { name: "Courses", path: "/courses" }],
              courses.map((c) => ({ name: c.facts.name, path: coursePath(c.facts) })),
            ),
          ),
        }}
      />
      <HubCourseList
        tree={tree}
        country="us"
        items={byAvailability(courses).map((c) => ({ card: courseCard(c), region: c.facts.region, city: slugify(c.facts.city) }))}
        emptyAsk={{ label: "Ask Bob for a tee time", href: hubChatLink(ASK, "/courses") }}
      />
      {courses.length > 0 && <BackCapture path="/courses" kind="hub" />}
    </>
  );
}

async function GateBlock({ data }: { data: Promise<HubData> }) {
  const loaded = await data;
  return hubGateText(loaded?.published.length ?? 0);
}

/**
 * All-courses hub: every listed course (open tee times first) with a country / state / city filter that works in place.
 * The header, hero, buttons, questions for Bob and the list heading render at once (fixed text); only the list (filter
 * options, count, cards) streams in when the Site API answers, with a shimmer of the same size until then. Picking a state or city filters in the browser (no shimmer, no reload).
 */
export default async function CoursesHub() {
  await connection();
  const data = loadHub();
  // Each block awaits `data` on its own; this keeps an early failure from being reported as unhandled.
  data.catch(() => {});
  return (
    <HubPage
      gate={showGate ? <Suspense fallback="Hub gate: loading…"><GateBlock data={data} /></Suspense> : null}
      crumbs={[{ name: "Courses", href: "/courses" }]}
      eyebrow="Tee times"
      h1="Book golf tee times with Bob"
      lead="Find and book tee times at golf courses across the US, in a chat with Bob, the AI that finds your tee time."
      cta={{ label: "Ask Bob for a tee time", href: hubChatLink(ASK, "/courses") }}
      prompts={
        <>
          {/* Course list page only: the visitor's own question, sent to the chat as q (same link shape as the pills). */}
          <AskBobBox base={APP.chatBaseUrl} page="/courses" fallback={ASK} />
          <PromptLinks prompts={hubPrompts(null).map((q) => ({ q, href: hubChatLink(q, "/courses") }))} />
        </>
      }
      list={{
        heading: "Find a golf course",
        content: (
          <DataBoundary fallback={<BackFallback path="/courses" kind="hub"><LoadFailed what="The course list" ask={{ label: "Ask Bob for a tee time", href: hubChatLink(ASK, "/courses") }} /></BackFallback>}>
            {/* Back from the web app: this tab's last copy of the list instead of the shimmer, until the fresh list streams in (work #61). */}
            <Suspense fallback={<BackRestore path="/courses" kind="hub"><HubListSkeleton /></BackRestore>}>
              <CourseListBlock data={data} />
            </Suspense>
          </DataBoundary>
        ),
      }}
    />
  );
}
