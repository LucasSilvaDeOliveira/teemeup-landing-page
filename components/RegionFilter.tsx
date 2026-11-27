"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetCourseListView } from "@/components/HubCourseList";
import { LocationFilter, type LocationTree } from "@/components/LocationFilter";

type Props = { tree: LocationTree; country: string; state: string };

/**
 * Location filter on a state hub. City filters in place (hides the other city groups, kept in the URL hash).
 * Another state, or "All states", is a client-side move to that hub (Next router, no document reload, no scroll
 * jump); picking a state on /courses itself filters in place, see HubCourseList.
 */
export function RegionFilter({ tree, country, state }: Props) {
  const router = useRouter();
  const [city, setCity] = useState("");
  const states = tree.find((x) => x.code === country)?.states ?? [];
  const s = states.find((x) => x.code === state) ?? null;

  useEffect(() => {
    const h = window.location.hash.replace(/^#city-/, "");
    setCity(s && s.cities.some((x) => x.id === h) ? h : "");
  }, [s]);

  const pickCity = (id: string) => {
    setCity(id);
    history.replaceState(history.state, "", `${window.location.pathname}${window.location.search}${id ? `#city-${id}` : ""}`);
  };

  return (
    <>
      {city && <style>{`[data-city-group]:not([data-city-group="${city}"]){display:none}`}</style>}
      <LocationFilter
        tree={tree}
        country={country}
        state={state}
        city={city}
        onCountry={() => { forgetCourseListView(); router.push("/courses", { scroll: false }); }}
        onState={(code) => {
          const path = states.find((x) => x.code === code)?.path;
          // "All states" opens /courses unfiltered, not the view the golfer last left there.
          if (!path) forgetCourseListView();
          router.push(path ?? "/courses", { scroll: false });
        }}
        onCity={pickCity}
      />
    </>
  );
}
