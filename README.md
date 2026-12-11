# Zap — SF Zyn Radar

A community map of where nicotine pouches are actually on the shelf in San Francisco: which
corner stores have them, which flavors, at what price, and how recently someone checked.

Built with Next.js 16, React 19, Tailwind CSS 4, `@vercel/postgres` and
`@vis.gl/react-google-maps`.

## Two kinds of pins, never mixed

| | Verified sighting | Unverified lead ("Scout Radar") |
| --- | --- | --- |
| Where it comes from | A person reported it; stored in the `pins` table | A real store listed in OpenStreetMap (and Google Places, when enabled) |
| What it shows | Stock status, price range, flavors, notes, when it was last confirmed | Name, category, address, coordinates and source — nothing else |
| On the map | Lit beacon: ring color = stock, number = price, pulse = seen in the last 24 h | Dim dashed blip, badged "Unverified — Needs Scout Check" |

The app never guesses whether a store sells Zyn, which flavors it has, or what it charges. A
lead becomes a sighting only when someone opens it and reports what they saw, including
"out of stock" or "doesn't carry it", so the next person doesn't waste a trip.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). No environment variables are needed to
explore the app:

- **No `POSTGRES_URL`** → preview mode. The sightings you see are invented and badged
  "Sample Preview Data (connect Postgres for live sightings)". Sightings you add are kept in
  your browser only. The scout radar still shows real, unverified stores.
- **No `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`** → the built-in SF radar map is used: a vector map
  drawn from city open data, with pan, zoom, pinch and keyboard controls.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTGRES_URL` | for live data | Vercel Postgres connection. Enables saving sightings and check-ins. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | no | Switches the map to Google Maps (dark) and enables address autocomplete. Needs the Maps JavaScript API and Places API. |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | no | Google map ID for advanced markers. Defaults to `zyn-finder-map`. |
| `GOOGLE_PLACES_API_KEY` | no | Server-side key for lead discovery through Places Nearby Search (New). Falls back to the browser key. |
| `GOOGLE_PLACES_DISCOVERY` | no | Set to `off` to never call Google Places for leads. |
| `OVERPASS_API_URLS` | no | Comma-separated Overpass endpoints, to replace the default public mirrors. |

After connecting a database, open `/api/setup` once. It creates the `pins` table if it is
missing and applies the additive schema below. It is safe to run again.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm test` | Unit tests on Node's built-in runner (needs Node 22.18 or newer) |
| `npm run seed:osm` | Refreshes the bundled OpenStreetMap fallback snapshot |

## Database

The original `pins` table is unchanged. Everything new is additive and nullable, so existing
rows and existing API clients keep working:

```sql
ALTER TABLE pins ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ; -- last stock check
ALTER TABLE pins ADD COLUMN IF NOT EXISTS carries BOOLEAN;              -- false = doesn't sell it
ALTER TABLE pins ADD COLUMN IF NOT EXISTS category TEXT;                -- from the lead, if any
ALTER TABLE pins ADD COLUMN IF NOT EXISTS source_ref TEXT;              -- e.g. osm:node/123

CREATE TABLE IF NOT EXISTS pin_checkins (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  pin_id UUID NOT NULL REFERENCES pins(id) ON DELETE CASCADE,
  availability TEXT NOT NULL CHECK (availability IN ('in_stock', 'limited', 'out_of_stock')),
  carries BOOLEAN,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

If the API meets a database that predates these columns, it applies the migration itself
the first time it needs them. If it is not allowed to, it falls back to the original queries.

"Doesn't carry" is stored as `availability = 'out_of_stock'` with `carries = false`, so the
original `availability` check constraint is untouched. Such a report never stores a price or
flavors.

## API

| Route | Notes |
| --- | --- |
| `GET /api/pins` | Sightings, newest first. Same shape as before, plus the additive columns. In preview mode it returns sample rows, each with `sample: true`, and the header `x-pins-source: sample`. |
| `POST /api/pins` | Same contract as before (`name`, `lat`, `lng` required). Optional: `carries`, `category`, `source_ref`. |
| `PUT /api/pins/:id` | Same contract as before. `lat` / `lng` are now optional and kept when omitted. |
| `DELETE /api/pins/:id` | Unchanged. |
| `GET /api/pins/:id/checkins` | Stock history, newest first. |
| `POST /api/pins/:id/checkins` | One-tap check-in: `{ "availability": "in_stock" \| "limited" \| "out_of_stock", "carries"?: false }`. |
| `GET /api/candidates` | Unverified leads, minus stores that already have a sighting. `meta` says where the data came from. `?fresh=1` waits for live data and answers 503 if there is none. |
| `GET /api/setup` | Creates or upgrades the schema. |

Without a database, every write answers `503 { "code": "NO_DATABASE" }` rather than
pretending to save.

## Where the leads come from

`GET /api/candidates` asks the OpenStreetMap Overpass API for `shop=convenience`,
`shop=tobacco`, `shop=alcohol` and `amenity=fuel` inside San Francisco.

- Results are cached for 6 hours. A request waits up to 3.5 s for a cold query; after that it
  answers with the last good data or the bundled snapshot while the query finishes in the
  background, and the client picks up the live data on its next poll.
- Three mirrors are tried in turn. After a failure the endpoint backs off for a minute.
- `meta.status` is one of `live`, `cached`, `stale`, `seed` or `unavailable`, and the UI
  repeats it next to the Scout Radar switch.
- The bundled snapshot, `src/data/osm-seed.json`, is the last resort. The one in the repo is
  partial (156 stores). Run `npm run seed:osm` from a network that can reach Overpass to
  replace it with a full one.
- A lead is hidden once a sighting exists for it: the same source record, the same name
  within 120 m, or, for sightings placed by hand, the same spot.

Google Places is a second, optional source, merged in after OpenStreetMap. It is only used
when the Google map is in use, because Google's terms require Places content to be shown on a
Google map. It needs the Places API (New) on the key. A refresh costs 16 Nearby Search
requests and is cached for a day. Places results are never written to the repository. When
someone verifies a Google lead, the sighting keeps the name, address and position they
confirmed, plus the place ID as `source_ref`. Review Google's Places terms for your
deployment, or set `GOOGLE_PLACES_DISCOVERY=off`.

## Data and attribution

- Leads: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
- Radar basemap and neighborhood boundaries: City and County of San Francisco open data
  ([DataSF](https://data.sfgov.org), Public Domain Dedication and License): street
  centerlines, elevation contours, "SF Find" neighborhoods and city lands.
  `scripts/build-basemap.mjs` turns GeoJSON exports of those datasets into
  `public/data/sf-basemap.json` and `src/data/sf-neighborhoods.json`.
- Sample sightings in `src/lib/sample-pins.ts` are invented, including the store names, and
  are only served when no database is connected.

## Project layout

```
src/app/api/            route handlers (pins, check-ins, candidates, setup)
src/lib/                flavors, pricing, status, validation, dedupe, geo
src/lib/server/         Postgres queries, Overpass and Google Places clients, caching
src/hooks/              pins store (optimistic), leads, geolocation, clock
src/components/         HUD: flavor vault, price pulse, lists, detail panels, palette, sheet
src/components/map/     canvas radar engine, Google Maps view, markers
tests/                  unit tests for the rules above
```

Nicotine products are for adults 21+.
