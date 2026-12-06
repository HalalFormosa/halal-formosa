import { MarkerClustererEvents, type Cluster, type MarkerClusterer } from '@googlemaps/markerclusterer';

type AdvancedMarker = google.maps.marker.AdvancedMarkerElement;

interface Drawn {
  position: google.maps.LatLng;
  members: unknown[];
  el: HTMLElement;
}

const DURATION_MS = 500;
const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MAX_GHOSTS = 60;
// Merging: the bigger bubble only appears once the pins are nearly there
const BUBBLE_DELAY_MS = 260;
const BUBBLE_MS = 300;

// `clusters` is protected in the typings but is the only list of what is drawn
const drawn = (clusterer: MarkerClusterer): Drawn[] =>
  (clusterer as unknown as { clusters: Cluster[] }).clusters.flatMap((cluster) => {
    const marker = cluster.marker as AdvancedMarker | undefined;
    const el = marker?.content as HTMLElement | null | undefined;
    if (!el) return [];
    return [{ position: new google.maps.LatLng(cluster.position), members: [...(cluster.markers ?? [])], el }];
  });

const byMember = (items: Drawn[]) => {
  const index = new Map<unknown, Drawn>();
  items.forEach((item) => item.members.forEach((m) => index.set(m, item)));
  return index;
};

/**
 * Animate pins between number bubbles and their own spots when the zoom changes:
 * zooming in, they slide out of the bubble; zooming out, they slide into it.
 * While panning, whatever comes into view pops up.
 */
export const animateClusterChanges = (map: google.maps.Map, clusterer: MarkerClusterer) => {
  let before: Drawn[] = [];
  let lastZoom = map.getZoom();
  // The merge in progress, so a data refresh mid-way doesn't cut it short
  let merging: { start: number; members: Set<unknown> } | null = null;

  // Screen-pixel vector from `b` to `a` at the current zoom (map assumed unrotated)
  const offset = (a: google.maps.LatLng, b: google.maps.LatLng) => {
    const projection = map.getProjection()!;
    const pa = projection.fromLatLngToPoint(a)!;
    const pb = projection.fromLatLngToPoint(b)!;
    const scale = 2 ** map.getZoom()!;
    return `${(pa.x - pb.x) * scale}px ${(pa.y - pb.y) * scale}px`;
  };

  // Zoom in: each newly drawn item starts where its old bubble was
  const split = (after: Drawn[]) => {
    const old = byMember(before);
    after.forEach((item) => {
      const source = old.get(item.members[0]);
      if (!source || source.members.length <= item.members.length) return;
      // `translate`/`scale` rather than `transform`, so the pin's own styles survive
      item.el.animate(
        [
          { translate: offset(source.position, item.position), scale: '0.4', opacity: 0.4 },
          { translate: '0px 0px', scale: '1', opacity: 1 },
        ],
        { duration: DURATION_MS, easing: EASING },
      );
    });
  };

  const revealBubble = (el: HTMLElement, elapsed: number) => {
    el.animate(
      [
        { opacity: 0, scale: '0.6' },
        { opacity: 1, scale: '1' },
      ],
      // A negative delay resumes part-way through on a redrawn bubble
      { duration: BUBBLE_MS, delay: BUBBLE_DELAY_MS - elapsed, easing: EASING, fill: 'backwards' },
    );
  };

  // What was on screen at the last check, by first member (bubbles are
  // recreated on every redraw, their members aren't)
  let inView = new Set<unknown>();

  // Track what is on screen; with `pop`, animate the items that just arrived
  const checkView = (pop: boolean) => {
    const bounds = map.getBounds();
    if (!bounds) return;
    const all = drawn(clusterer);
    // An empty draw between two data loads is not "nothing on screen": keep the
    // last view so the same pins don't pop up again once they are redrawn.
    if (!all.length) return;
    const visible = all.filter((item) => bounds.contains(item.position));
    if (pop && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      visible
        .filter((item) => !item.members.some((m) => inView.has(m)))
        .forEach((item) => {
          item.el.animate(
            [
              { opacity: 0, scale: '0.3', translate: '0px 10px' },
              { opacity: 1, scale: '1', translate: '0px 0px' },
            ],
            { duration: 380, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
          );
        });
    }
    inView = new Set(visible.flatMap((item) => item.members));
  };

  let frame = 0;
  google.maps.event.addListener(map, 'bounds_changed', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      // Mid-zoom the old clusters are still drawn; split/merge handle that
      if (map.getZoom() === lastZoom) checkView(true);
    });
  });

  // Zoom out: the old items are already off the map, so fly temporary copies
  const merge = (after: Drawn[]) => {
    const next = byMember(after);
    let ghosts = 0;
    const targets = new Set<Drawn>();
    before.forEach((item) => {
      const target = next.get(item.members[0]);
      if (!target || target.members.length <= item.members.length || ghosts >= MAX_GHOSTS) return;
      ghosts++;
      targets.add(target);

      const el = item.el.cloneNode(true) as HTMLElement;
      el.style.pointerEvents = 'none';
      // Hold at the old spot until the marker is actually on screen
      const from = offset(item.position, target.position);
      el.style.translate = from;
      const ghost = new google.maps.marker.AdvancedMarkerElement({
        map,
        position: target.position,
        content: el,
        zIndex: 1000,
      });
      requestAnimationFrame(() => {
        el.animate(
          [
            { translate: from, scale: '1', opacity: 1 },
            { opacity: 1, offset: 0.65 },
            { translate: '0px 0px', scale: '0.5', opacity: 0 },
          ],
          { duration: DURATION_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' },
        );
        // A timer rather than `onfinish`, which may never fire in a hidden tab
        setTimeout(() => (ghost.map = null), DURATION_MS);
      });
    });

    targets.forEach((target) => revealBubble(target.el, 0));
    merging = { start: performance.now(), members: new Set([...targets].map((t) => t.members[0])) };
  };

  google.maps.event.addListener(clusterer, MarkerClustererEvents.CLUSTERING_BEGIN, () => {
    before = drawn(clusterer);
  });

  google.maps.event.addListener(clusterer, MarkerClustererEvents.CLUSTERING_END, () => {
    const zoom = map.getZoom();
    const previous = lastZoom;
    lastZoom = zoom;
    if (zoom === undefined || previous === undefined) return;
    // Redraws at the same zoom are data refreshes, not splits or merges
    if (zoom === previous) {
      const elapsed = merging ? performance.now() - merging.start : Infinity;
      if (elapsed < BUBBLE_DELAY_MS + BUBBLE_MS) {
        drawn(clusterer)
          .filter((item) => item.members.some((m) => merging!.members.has(m)))
          .forEach((item) => revealBubble(item.el, elapsed));
      }
      // Newly loaded places pop up too, but not on top of a running merge
      checkView(!(elapsed < BUBBLE_DELAY_MS + BUBBLE_MS));
      return;
    }
    merging = null;
    checkView(false);
    if (!map.getProjection() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    (zoom > previous ? split : merge)(drawn(clusterer));
  });
};
