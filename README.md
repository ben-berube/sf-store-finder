# Zap — San Francisco pouch finder

A community-powered map of which San Francisco corner stores carry Zyn, in which flavors, at what price, and whether it is on the shelf right now.

Built with Next.js 16, React 19, Tailwind CSS 4, `@vercel/postgres` and `@vis.gl/react-google-maps`.

## The one rule: nothing is guessed

Every store on the map is in exactly one of two tiers.

| Tier | Where it comes from | What it shows |
| --- | --- | --- |
| **Verified sighting** | A row in the `pins` table, written by a person | Flavors, price range, stock status, when it was last verified, how many people confirmed it |
| **Unverified — Needs Check** | A real store from OpenStreetMap (optionally Google Places) that nobody has reported on | Name, category, address and coordinates exactly as the source has them, with a link back to the source. No flavors, no price, no stock |

A lead carries no stock fields at all, in the type or in the API response, so it cannot be rendered as if it had any. Tapping a lead opens the report sheet with its name, address and coordinates filled in; the report becomes a verified sighting, including "Doesn't carry".

Without a database the app runs in **sample mode**. The sample sightings are named `Sample Store · <intersection>`, carry `sample: true`, and are badged `Sample Preview Data (connect Postgres for live sightings)` everywhere they appear. They are placed on street intersections, never on a real business. The unverified layer is still real data in sample mode.

## Running it

```bash
npm install
npm run dev
```

The app works with no configuration. Each variable below switches on one more live piece.

| Variable | Effect when set | When missing |
| --- | --- | --- |
| `POSTGRES_URL` | Sightings are read from and written to the `pins` table | Sample mode: labeled sample sightings, held in memory for the session |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps renders the map; Places Autocomplete powers address entry | The built-in San Francisco map renders instead; addresses are looked up on submit, or placed by moving the map |
| `GOOGLE_PLACES_API_KEY` (or `GOOGLE_MAPS_SERVER_KEY`) | Adds Google Places Nearby Search as a second source of leads. Only used together with the public Maps key, since Places results must be shown on a Google map | Leads come from OpenStreetMap only |
| `OVERPASS_API_URLS` | Comma-separated Overpass endpoints to use instead of the public mirrors | The public mirrors are tried in order |

After connecting Postgres, open `/api/setup` once. It creates `pins` if needed and adds the optional columns with `ADD COLUMN IF NOT EXISTS`, so it is safe on an existing table and safe to run again. A write that finds the columns missing runs the same migration itself and retries; if the database user may not alter the table, it falls back to the original ten columns.

## API

| Route | Purpose |
| --- | --- |
| `GET /api/pins` | All sightings, newest first. Returns a plain array; the `x-zap-data-mode` header is `live` or `sample` |
| `POST /api/pins` | Add a sighting. Requires `name`, `lat`, `lng` |
| `PUT /api/pins/:id` | Edit a sighting |
| `DELETE /api/pins/:id` | Remove a sighting |
| `POST /api/pins/:id/verify` | One-tap verification: confirm the current status, or report a new one |
| `GET /api/candidates` | Unverified leads, with per-source status and attribution |
| `GET /api/geocode?q=` | One address lookup inside San Francisco, proxied to Nominatim |
| `GET /api/setup` | Create or upgrade the `pins` table |

The original request and response shapes for `/api/pins` and `/api/pins/:id` are unchanged. The added fields are optional.

### `pins` columns

Original: `id`, `name`, `address`, `lat`, `lng`, `flavors`, `price`, `availability`, `notes`, `created_at`.

Added, all nullable or defaulted: `neighborhood`, `strength`, `carries`, `confirmations`, `last_verified_at`, `category`, `source`.

"Doesn't carry" is stored as `carries = false` with `availability = 'out_of_stock'` and no price or flavors.

### How leads are gathered

`/api/candidates` asks Overpass for `shop=convenience`, `shop=tobacco`, `shop=alcohol` and `amenity=fuel` inside the city, keeps features that have a name and fall on San Francisco land, and drops any lead that a verified sighting already covers (within 12 m, or within 130 m with a matching name).

- Each mirror gets 9 seconds and the whole request 22 seconds.
- A successful result is kept in memory for 6 hours (24 for Google Places) and the response is CDN-cacheable for 15 minutes.
- If the source is down, the last good result is served. With nothing cached, a saved snapshot is used if one exists.
- If there is no data at all, the response is an empty list with status `unavailable` and the app says so. It never substitutes invented stores.

`npm run snapshot:candidates` writes that snapshot from a real Overpass response to `src/data/osm-candidates-snapshot.json`. The file ships empty; the script leaves it untouched unless Overpass answers.

## The built-in map

When there is no Google Maps key, `src/components/map/SFMap.tsx` draws San Francisco on a canvas from baked, openly licensed geography: neighborhood boundaries and the coastline from SF Planning, streets, parks and water from OpenStreetMap. It pans, zooms, pinches, flies to stores and highlights the selected neighborhood. Markers are ordinary HTML buttons above the canvas.

`npm run bake:basemap` rebuilds `src/data/sf-basemap.json` and `public/data/sf-streets.json` from those sources.

## Layout

```
src/app/api/            route handlers
src/lib/                types, flavors, pricing, filters, geography
src/lib/server/         Postgres repository, sample store, Overpass, Google Places
src/components/         App shell, flavor dock, price index, list, detail, report sheet
src/components/map/     canvas map engine, Google map, shared marker
src/hooks/              data hooks with optimistic updates
scripts/                basemap bake, lead snapshot
```

## Data and attribution

- Store leads and street geometry: © OpenStreetMap contributors, ODbL.
- Neighborhood boundaries: San Francisco Planning Department.
- Address lookup: Nominatim, one request per explicit search.

## Checks

```bash
npm run lint
npm run build
```
