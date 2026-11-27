"use client";

import { useId } from "react";

export type LocationTree = {
  code: string;
  name: string;
  states: { code: string; name: string; path: string; count: number; cities: { id: string; name: string; count: number }[] }[];
}[];

type Props = {
  tree: LocationTree;
  country: string;
  state: string | null;
  city: string;
  onCountry: (code: string) => void;
  onState: (code: string | null) => void;
  onCity: (id: string) => void;
};

/**
 * Country / state / city selects. Only the controls: the parent decides what a choice does (filter the list in place
 * on /courses, or move to another state hub). Every option and count comes from the data.
 */
export function LocationFilter({ tree, country, state, city, onCountry, onState, onCity }: Props) {
  const uid = useId();
  const c = tree.find((x) => x.code === country) ?? tree[0];
  const s = c?.states.find((x) => x.code === state) ?? null;

  return (
    <div className="locfilter" role="group" aria-label="Filter courses by location">
      <label htmlFor={`${uid}-c`}>
        <span>Country</span>
        <select id={`${uid}-c`} value={c?.code} onChange={(e) => onCountry(e.target.value)}>
          {tree.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
        </select>
      </label>
      <label htmlFor={`${uid}-s`}>
        <span>State</span>
        <select id={`${uid}-s`} value={s?.code ?? ""} onChange={(e) => onState(e.target.value || null)}>
          <option value="">All states</option>
          {c?.states.map((x) => <option key={x.code} value={x.code}>{x.name} ({x.count})</option>)}
        </select>
      </label>
      <label htmlFor={`${uid}-ci`}>
        <span>City</span>
        <select id={`${uid}-ci`} value={city} disabled={!s} onChange={(e) => onCity(e.target.value)}>
          <option value="">{s ? "All cities" : "Choose a state first"}</option>
          {s?.cities.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.count})</option>)}
        </select>
      </label>
    </div>
  );
}
