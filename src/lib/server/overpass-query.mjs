// Plain .mjs on purpose: scripts/snapshot-candidates.mjs imports this file
// directly, so the saved snapshot always uses the exact production query.

/** [south, west, north, east] box around the city; results are then clipped to SF land. */
export const OVERPASS_BBOX = [37.703, -122.52, 37.835, -122.355];

/**
 * Every store type that plausibly sells nicotine pouches. This says nothing
 * about whether a given store does — that is what scouting is for.
 */
export const OVERPASS_QUERY = `[out:json][timeout:20][bbox:${OVERPASS_BBOX.join(",")}];
(
  nwr["shop"~"^(convenience|tobacco|alcohol)$"];
  nwr["amenity"="fuel"];
);
out center qt;`;

export const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

export const OVERPASS_USER_AGENT =
  "sf-store-finder/1.0 (+https://github.com/ben-berube/sf-store-finder)";
