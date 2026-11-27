"use client";

import { Component, type ReactNode } from "react";
import { WEB_APP_TAB } from "@/lib/tee-time-link";

type Props = { fallback: ReactNode; children: ReactNode };

/** notFound() and redirect() are thrown as errors with these digests; they belong to Next, not to this boundary. */
function isNextControlError(err: unknown): boolean {
  const digest = (err as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest.startsWith("NEXT_REDIRECT") || digest === "NEXT_NOT_FOUND");
}

/**
 * Wraps one streamed data block (inside its <Suspense>). If the Site API answers with an error (401, 5xx, bad JSON),
 * the block shows `fallback` instead of a shimmer that never ends; the rest of the page stays. Timeouts do not get
 * here: they already resolve to the empty / 404 fallback in lib/courses.ts.
 * The pages render per request, so the next visit tries the Site API again.
 */
export class DataBoundary extends Component<Props, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (error) {
      if (isNextControlError(error)) throw error;
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/** Default text for a block that could not be loaded. */
export function LoadFailed({ what, ask }: { what: string; ask?: { label: string; href: string } }) {
  return (
    <div className="empty" role="status">
      <p>{what} could not be loaded right now. Please try again in a minute{ask ? ", or ask Bob." : "."}</p>
      {ask && <a className="btn btn-primary" href={ask.href} {...WEB_APP_TAB}>{ask.label}</a>}
    </div>
  );
}
