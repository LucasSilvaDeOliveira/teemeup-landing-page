"use client";

import { useId, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { bobLink } from "@/lib/derive";
import { openWebApp } from "@/lib/tee-time-link";

/**
 * A small "type your question" box that opens the chat with Bob in the v3 customer web app with that question:
 * `{base}/?q=<question>&src=landing&ref=<page>`, built by bobLink() like every other Ask Bob link.
 * No heading, so the page's heading order stays the same. Without JS the form does a plain GET to the same URL
 * (q, then the hidden src and ref), so the link has the same params either way. An empty box falls back to `fallback`.
 */
export function AskBobBox({ base, page, fallback }: { base: string; page: string; fallback: string }) {
  const id = useId();
  const [q, setQ] = useState("");

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    openWebApp(bobLink(base, { q: q.trim() || fallback, ref: page })); // new tab (work #68); sync, so no popup block
  }

  return (
    <form className="ask-box" action={`${base.replace(/\/+$/, "")}/`} method="get" target="_blank" rel="noopener" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={id}>Your question for Bob</label>
      <input
        id={id}
        name="q"
        type="text"
        enterKeyHint="send"
        autoComplete="off"
        maxLength={300}
        placeholder="Ask Bob, e.g. Find a tee time near me tomorrow"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <input type="hidden" name="src" value="landing" />
      <input type="hidden" name="ref" value={page} />
      <button type="submit" className="btn btn-primary"><Icon name="chat-circle-dots" /><span>Ask Bob</span></button>
    </form>
  );
}
