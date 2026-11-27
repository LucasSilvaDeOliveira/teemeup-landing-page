import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackCapture, BackFallback, BackRestore } from "@/components/BackCache";
import { DataBoundary, LoadFailed } from "@/components/DataBoundary";
import { CardGroups, HubPage } from "@/components/HubPage";
import { RegionFilter } from "@/components/RegionFilter";
import { RegionListSkeleton } from "@/components/Skeletons";
import { PromptLinks } from "@/components/SiteChrome";
import { BRAND, absoluteUrl, coursePath, showGate } from "@/lib/config";
import { byAvailability, courseCard, hubChatLink, hubGateText, hubIndexable, hubPrompts, listRegions, locationTree, slugify } from "@/lib/hub";
import { regionName, regionPath } from "@/lib/regions";
import { hubJsonLd, jsonLdString } from "@/lib/seo";

type Props = { params: Promise<{ country: string; region: string }> };

/*
 * Rendered per request, not ISR (see app/courses/page.tsx): the shell must not wait for the course list. No
 * generateStaticParams for the same reason (it would also run, and block, on every request in `next dev`).
 * The list fetch itself is cached for 5 minutes in lib/courses.ts.
 */

/**
 * The state and the location tree, from one list call (cached per request), read in parallel.
 * null = unknown state (404). `r: null` = no course list at all (Site API timed out or down): the page stays and shows
 * "could not be loaded", because an unknown state cannot be told apart from a missing list.
 */
async function load(country: string, region: string) {
  const [all, tree] = await Promise.all([listRegions(), locationTree()]);
  const r = all.find((x) => x.country === country && x.region === region) ?? null;
  if (r) return { r, tree };
  return all.length === 0 ? { r: null, tree } : null;
}
type RegionData = Awaited<ReturnType<typeof load>>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, region } = await params;
  const hit = await load(country, region);
  // Crawlers that wait for metadata get a real 404 status; browsers get the page's streamed not-found view.
  if (!hit) notFound();
  const { r } = hit;
  const name = regionName(country, region);
  if (!r) return { title: `${name} Golf Tee Times | Book with Bob | ${BRAND.name}`, robots: { index: false, follow: true } };
  return {
    title: `${r.name} Golf Tee Times | Book with Bob | ${BRAND.name}`,
    description: `Find and book golf tee times across ${r.name} in a chat with Bob, the AI that finds your tee time.`,
    robots: { index: hubIndexable(r.publishedCount), follow: true },
    alternates: { canonical: absoluteUrl(r.path) ?? undefined },
  };
}

/** Location filter, the courses grouped by city, and the list's JSON-LD. Streams in; <RegionListSkeleton> until then. */
async function RegionListBlock({ data, country, region }: { data: Promise<RegionData>; country: string; region: string }) {
  const hit = await data;
  if (!hit) notFound();
  const { r, tree } = hit;
  // No course list (Site API down): this tab's saved copy with a note, else "could not be loaded" (work #61).
  if (!r) return <BackFallback path={regionPath(country, region)} kind="hub"><LoadFailed what="The course list" ask={{ label: "Ask Bob for a tee time", href: hubChatLink(`Find me a tee time in ${regionName(country, region)}`, regionPath(country, region)) }} /></BackFallback>;
  const cities = [...r.cities].sort((a, b) => a.key.localeCompare(b.key));
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString(
            hubJsonLd(
              [{ name: BRAND.name, path: "/" }, { name: "Courses", path: "/courses" }, { name: r.name, path: r.path }],
              r.courses.map((c) => ({ name: c.facts.name, path: coursePath(c.facts) })),
            ),
          ),
        }}
      />
      <RegionFilter tree={tree} country={country} state={region} />
      <CardGroups
        groups={cities.map((g) => ({
          id: `city-${slugify(g.key)}`,
          cityId: slugify(g.key),
          heading: `${g.key}, ${region.toUpperCase()}`,
          cards: byAvailability(g.courses).map((c) => courseCard(c)),
        }))}
      />
      <BackCapture path={regionPath(country, region)} kind="hub" />
    </>
  );
}

async function GateBlock({ data }: { data: Promise<RegionData> }) {
  return hubGateText((await data)?.r?.publishedCount ?? 0);
}

/**
 * State hub: location filter and every listed course grouped by city. The state name, breadcrumbs, hero and buttons
 * come from the URL, and the questions for Bob are fixed text, so they render at once; only the list streams in, with a
 * shimmer until then.
 */
export default async function RegionHub({ params }: Props) {
  const { country, region } = await params;
  await connection();
  const name = regionName(country, region);
  const path = regionPath(country, region);
  const data = load(country, region);
  // Each block awaits `data` on its own; this keeps an early failure from being reported as unhandled.
  data.catch(() => {});
  const ask = `Find me a tee time in ${name}`;
  return (
    <HubPage
      gate={showGate ? <Suspense fallback="Hub gate: loading…"><GateBlock data={data} /></Suspense> : null}
      crumbs={[{ name: "Courses", href: "/courses" }, { name, href: path }]}
      eyebrow={`Tee times · ${name}`}
      h1={`Book ${name} tee times with Bob`}
      lead={`Find and book tee times at golf courses across ${name}, in a chat with Bob, the AI that finds your tee time.`}
      cta={{ label: "Ask Bob for a tee time", href: hubChatLink(ask, regionPath(country, region)) }}
      prompts={<PromptLinks prompts={hubPrompts(name).map((q) => ({ q, href: hubChatLink(q, regionPath(country, region)) }))} />}
      list={{
        heading: `Golf courses in ${name}`,
        content: (
          <DataBoundary fallback={<BackFallback path={path} kind="hub"><LoadFailed what="The course list" ask={{ label: "Ask Bob for a tee time", href: hubChatLink(ask, regionPath(country, region)) }} /></BackFallback>}>
            {/* Back from the web app: this tab's last copy of the list instead of the shimmer (work #61). */}
            <Suspense fallback={<BackRestore path={path} kind="hub"><RegionListSkeleton stateName={name} /></BackRestore>}>
              <RegionListBlock data={data} country={country} region={region} />
            </Suspense>
          </DataBoundary>
        ),
      }}
    />
  );
}
