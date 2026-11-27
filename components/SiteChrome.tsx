import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { BRAND } from "@/lib/config";
import { storeLinks, type StoreLinks } from "@/lib/app-links";
import { WEB_APP_TAB } from "@/lib/tee-time-link";

/**
 * Logo and breadcrumbs. The last crumb is the current page and is not linked. Phones hide the first crumb.
 * A name may be a node (a course page streams the course name in, with a shimmer until then).
 * Client-side links without prefetch (see CourseCard). The "Courses" crumb keeps the scroll position: the list puts the
 * golfer back where they were (components/HubCourseList.tsx), like Back does.
 */
export function SiteHeader({ crumbs }: { crumbs: { name: ReactNode; href: string }[] }) {
  return (
    <header className="shell nav">
      <Link className="logo" href="/" prefetch={false} aria-label={`${BRAND.name} home`}>
        <img src="/brand/teemeupai_logo.svg" alt={BRAND.name} width={114} height={26} />
      </Link>
      <nav className="crumbs" aria-label="Breadcrumb">
        <ol>
          {crumbs.map((c, i) => (
            <li key={c.href}>
              {i > 0 && <Icon name="caret-right" className="sep" />}
              {i < crumbs.length - 1 ? <Link href={c.href} prefetch={false} scroll={c.href === "/courses" ? false : undefined}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}
            </li>
          ))}
        </ol>
      </nav>
    </header>
  );
}

/**
 * App Store and Google Play badges (official artwork, copied from teemeup.ai). Links come from env (lib/app-links.ts);
 * course pages pass the same values through CourseData.teemeup. A badge whose link is unset is not rendered.
 * No loading="lazy": the badges are a few KB, already loaded by the hero copy, and lazy loading made Chrome report a
 * "lazily loaded image, load event deferred" issue for each one.
 */
export function Stores({ links = storeLinks }: { links?: StoreLinks }) {
  if (!links.appStoreUrl && !links.playStoreUrl) return null;
  return (
    <div className="stores">
      {links.appStoreUrl && (
        <a href={links.appStoreUrl} target="_blank" rel="noopener noreferrer" data-store="app-store">
          <img className="as" src="/brand/app-store-badge.svg" alt="Download on the App Store" width={120} height={40} />
        </a>
      )}
      {links.playStoreUrl && (
        <a href={links.playStoreUrl} target="_blank" rel="noopener noreferrer" data-store="google-play">
          <img className="gp" src="/brand/google-play-badge.png" alt="Get it on Google Play" width={152} height={59} />
        </a>
      )}
    </div>
  );
}

/**
 * "Try asking Bob": example questions as links into the chat with Bob, plus the store badges.
 * Phones show the first three questions (`data-desktop-only` hides the rest below 768px).
 */
export function AskBob({ prompts, className, links }: { prompts: { q: string; href: string }[] | ReactNode; className?: string; links?: StoreLinks }) {
  return (
    <section className={`ask on-dark${className ? ` ${className}` : ""}`} aria-labelledby="ask-h">
      <div className="ask-head">
        <div className="bob" aria-hidden="true">
          <span><img src="/brand/teemeupai_logo.svg" alt="" width={128} height={29} /></span>
        </div>
        <h2 id="ask-h">Try asking Bob</h2>
      </div>
      {Array.isArray(prompts) ? <PromptLinks prompts={prompts} /> : prompts}
      <Stores links={links} />
    </section>
  );
}

/** The question pills of "Try asking Bob". Exported for blocks that stream the questions in. */
export function PromptLinks({ prompts }: { prompts: { q: string; href: string }[] }) {
  return (
    <div className="prompts">
      {prompts.map((p, i) => (
        <a key={p.q} className="prompt" data-desktop-only={i >= 3 ? "" : undefined} href={p.href} {...WEB_APP_TAB}>
          {p.q}
          <Icon name="arrow-up-right" />
        </a>
      ))}
    </div>
  );
}

export function SiteFooter({ note, links }: { note: string; links: { label: string; href: string }[] }) {
  return (
    <footer className="foot on-dark">
      <div className="shell">
        <a className="logo" href="/" aria-label={`${BRAND.name} home`}>
          <img src="/brand/teemeupai_logo.svg" alt={BRAND.name} width={106} height={24} />
        </a>
        <p>{note}</p>
        <nav aria-label="Legal">
          {links.map((l) => <a key={l.label} href={l.href}>{l.label}</a>)}
        </nav>
      </div>
    </footer>
  );
}

/** Wrapper shared by every page: optional development gate on top, then the page. */
export function Site({ gate, className, style, children }: { gate?: ReactNode; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <>
      {gate && <div className="gate">{gate}</div>}
      <div className={`site${className ? ` ${className}` : ""}`} style={style}>{children}</div>
    </>
  );
}
