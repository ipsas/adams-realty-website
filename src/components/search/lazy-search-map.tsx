"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentProps, type Ref } from "react";

// MapLibre touches `window` at import time, so the map only renders on the client.
const SearchMap = dynamic(() => import("./search-map"), {
  ssr: false,
  loading: () => <MapPlaceholder />,
});

/** The map's panel until it's drawn; the server's HTML and the first client render too. */
function MapPlaceholder({ ref }: { ref?: Ref<HTMLDivElement> }) {
  return <div ref={ref} className="size-full animate-pulse bg-sunken" />;
}

/** How close (px) the map's box must come to the screen before the map library loads. */
const MAP_NEAR_PX = 600;

/**
 * The search map, whose library (MapLibre's code and CSS, about 1 MB) loads only when its box
 * nears the screen, then stays. Below lg the map is `display: none` behind the list, which never
 * counts as near, so a phone loads it when the buyer opens the map; from lg up it's on the first
 * screen, so it loads with the page.
 *
 * The placeholder itself is watched and the map takes its place: a wrapper around the map would
 * hide search-view's `[data-map-overlay]` from it (search-map looks in its parent).
 */
export function LazySearchMap(props: ComponentProps<typeof SearchMap>) {
  const placeholder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = placeholder.current;
    if (!el) return;
    const show = () => setVisible(true);
    if (typeof IntersectionObserver === "undefined") return show();
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        show();
      },
      { rootMargin: `${MAP_NEAR_PX}px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return visible ? <SearchMap {...props} /> : <MapPlaceholder ref={placeholder} />;
}
