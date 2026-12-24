# Zap — SF Zyn Radar

A community map of where nicotine pouches are actually on the shelf in San Francisco: which
corner stores have them, which flavors, at what price, and how recently someone checked.

The interface has no light mode and no dark mode. It has the San Francisco sky: one theme
that follows the real sun over the city, from porcelain daylight at noon through golden hour
and blue hour to a neon radar at night, and back again at dawn.

Built with Next.js 16, React 19, Tailwind CSS 4, `@vercel/postgres` and
`@vis.gl/react-google-maps`.

## The solar theme

| t | Phase | Sun over SF | Look |
| --- | --- | --- | --- |
| 1.0 | Sunlit | 22° or higher | Porcelain and brushed aluminum, soft shadows, a pale paper map |
| 0.75 | Warm Afternoon / Morning Light | 11° | Warmer paper, longer shadows |
| 0.5 | Golden Hour | 3° | Amber fog, a low sun glow on the map |
| 0.25 | Blue Hour / First Light | −5° | Indigo dusk, the first neon coming on |
| 0.0 | Neon Fog | −12° or lower | Obsidian glass, a dark radar map, luminous beacons |

How it works:

1. **The sun.** `src/lib/solar/sun.ts` computes the sun's elevation and azimuth for San
   Francisco (37.7749° N, 122.4194° W) with the NOAA solar position equations. The clock is
   always `America/Los_Angeles`, whatever the visitor's own time zone is.
2. **Elevation to t.** `src/lib/solar/phase.ts` maps elevation to a single number `t` between
   0 and 1. The map is piecewise linear and continuous, so `t` moves a little every minute.
3. **t to a theme.** `src/lib/solar/theme.ts` is a pure function from `t` (plus the selected
   flavor and the direction of the sun) to every color in the app: some 90 CSS custom
   properties and the palette of the canvas map. Colors are interpolated in OKLab between
   hand-tuned stops. Nothing is keyed on a `.dark` class, and there is no second stylesheet.
4. **On screen.** `src/lib/solar/store.ts` re-reads the sun every minute and eases the theme
   toward its target on animation frames. A mode tap, a scrub or a flavor change is animated
   the same way, so nothing arrives as a jump. The canvas map repaints on the same frames as
   the CSS.

### The Solar Dial

The dial sits in the HUD and reads, for example, `SF · 1:47 PM · Sunlit`.

- **Auto (SF Sun)** is the default. It follows the real sun, live.
- **Sunlit** holds midday. **Neon Fog** holds midnight.
- All three are one tap away on every screen: under the dial in the desktop rail, and in the
  header on phones.
- Opening the dial shows a scrubber for 0:00 to 24:00 San Francisco time, drawn as today's
  sky with sunrise and sunset marked. Dragging it previews any time of today. It also works
  from the keyboard: arrow keys, Page Up, Page Down, Home and End.

The mode is kept in `localStorage` under `zap.solar-mode`. A scrubbed time is a preview and
is not kept.

### No flash on load, no hydration mismatch

The server cannot know what the sky looks like for a visitor, so it always renders steady
daylight. A small inline script in `<head>` then runs before the first paint. It reads the
stored mode, computes the sun, and writes the theme onto `<html>`, so the first frame is
already the right time of day.

That script is `src/lib/solar/boot.ts`, bundled by `scripts/build-solar-boot.mjs` into
`src/lib/solar/boot-script.generated.ts`. It contains the same engine the app uses, so the
two cannot disagree. `npm run dev` and `npm run build` regenerate it, and a unit test fails
if the checked-in file is out of date.

### Readability along the whole curve

A surface that goes from near-white to near-black has to pass through mid-tones, and no
single text color reads well on all of them. The engine deals with that in three ways:

- **Text colors are solved, not looked up.** For each text role the engine works out the
  least favorable backdrop it can land on (glass over the map, hover and press tints, status
  washes, the atmosphere layers) and moves the ink along its lightness axis until the
  required contrast holds.
- **Ink changes polarity once, where it costs nothing.** Black and white text have the same
  contrast, 4.58:1, on exactly one luminance. Every surface that carries text passes through
  that luminance at the same moment (`t = 0.36`, the sun about 1.5° below the horizon), and
  the ink goes from dark to light there. Every other color is continuous in `t`.
- **Glass turns opaque at that moment**, so a bright or dark patch of map behind a panel
  cannot pull it to the wrong side.

What the tests guarantee, measured with an independent WCAG implementation at every 0.005
of `t` (every 0.001 around dusk), and again on a coarser grid for each of the 11 flavor
accents:

| What | Guarantee |
| --- | --- |
| Every text role, including map labels and status colors | AA (4.5:1) at every `t` |
| Body text on any surface, secondary text on resting surfaces | AAA (7:1) at every `t` outside the dusk crossover |
| Unverified lead marks on the map | 3:1 at every `t` |

The limit: inside the crossover, `t` between 0.32 and 0.40, AAA is physically out of reach.
No color has more than 4.58:1 against a surface of that luminance. The sun crosses that band
in 11 to 13 minutes, depending on the season, twice a day. AA holds throughout.

## Two kinds of pins, never mixed

| | Verified sighting | Unverified lead ("Scout Radar") |
| --- | --- | --- |
| Where it comes from | A person reported it; stored in the `pins` table | A real store listed in OpenStreetMap (and Google Places, when enabled) |
| What it shows | Stock status, price range, flavors, notes, when it was last confirmed | Name, category, address, coordinates, source and, when the source has them, opening hours — nothing else |
| On the map | Lit beacon: ring color = stock, number = price, pulse = seen in the last 24 h | Dim dashed mark, badged "Unverified — Needs Scout Check" |

The app never guesses whether a store sells Zyn, which flavors it has, or what it charges. A
lead becomes a sighting only when someone opens it and reports what they saw. Tapping a lead
opens the report form with the store's name, address and position filled in. "Confirmed:
Doesn't carry" is one tap, and stores no price and no flavors, so the next person doesn't
waste a trip.

The Scout Radar layer can be switched off: with the switch under the map on desktop, with the
radar button on the map on phones.

| `XAI_API_KEY` | for bird ID | xAI API key, server only. Enables photo identification in bird mode and lets Grok write the made-up Wrapped stories (templates without it). |
| `XAI_BIRD_MODEL` | no | Vision model for bird ID. Defaults to `grok-4.7`. |
| `XAI_STORY_MODEL` | no | Model for the Wrapped stories. Defaults to `grok-4.7`. |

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
- **No `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`** → the built-in SF map is used: a vector map drawn
  from city open data, with pan, zoom, pinch and keyboard controls. Its land, water, streets,
  labels and glow follow the solar theme frame by frame.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTGRES_URL` | for live data | Vercel Postgres connection. Enables saving sightings and check-ins. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | no | Switches the map to Google Maps and enables address autocomplete. Needs the Maps JavaScript API and Places API. |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | no | Google map ID for advanced markers. Defaults to `zyn-finder-map`. |
| `GOOGLE_PLACES_API_KEY` | no | Server-side key for lead discovery through Places Nearby Search (New). Falls back to the browser key. |
| `GOOGLE_PLACES_DISCOVERY` | no | Set to `off` to never call Google Places for leads. |
| `OVERPASS_API_URLS` | no | Comma-separated Overpass endpoints, to replace the default public mirrors. |
| `XAI_API_KEY` | for bird ID | xAI API key, server only. Enables photo identification in bird mode and lets Grok write the made-up Wrapped stories (templates without it). |
| `XAI_BIRD_MODEL` | no | Vision model for bird ID. Defaults to `grok-4.7`. |
| `XAI_STORY_MODEL` | no | Model for the Wrapped stories. Defaults to `grok-4.7`. |
| `XAI_BASE_URL` | no | xAI API base URL. Defaults to `https://api.x.ai/v1`. |

After connecting a database, open `/api/setup` once. It creates the `pins` table if it is
missing and applies the additive schema below. It is safe to run again.

### Google Maps

With a key, the map is Google's, and the HUD, markers and panels around it still follow the
sun continuously. Google's own tiles cannot be recolored continuously: the map uses Google's
light color scheme while the ink is dark and its dark scheme while the ink is light, and is
re-created, at the same camera, when that changes at dusk and dawn. If the key is rejected or
the script fails to load, the app falls back to the built-in map.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js. `dev` and `build` first regenerate the pre-paint solar script. |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests on Node's built-in runner (needs Node 22.18 or newer) |
| `npm run build:solar` | Regenerates `src/lib/solar/boot-script.generated.ts` |
| `npm run seed:osm` | Refreshes the bundled OpenStreetMap fallback snapshot |

## Deploying to Vercel

Nothing changes for an existing deployment: same framework preset, same build command, same
`pins` table, same routes.

1. Import the repository. The defaults (`npm install`, `npm run build`) are right. `build`
   needs the dev dependencies, which Vercel installs by default.
2. Add a Postgres database from the Storage tab, so that `POSTGRES_URL` is set, then open
   `/api/setup` once. Without it the deployment runs in preview mode and says so.
3. Optional: add the Google variables above, and `XAI_API_KEY` for bird ID and Grok-written Wrapped stories.

Notes:

- The page is static, and the theme is computed in the browser, so the CDN serves one copy to
  everyone at every hour.
- The API routes need the Node.js runtime, which is the default. `/api/candidates` allows
  itself 30 seconds (`maxDuration`), enough to try each Overpass mirror once.
- `/api/candidates` and `/api/geocode` call OpenStreetMap services from the server. If they
  cannot be reached, leads fall back to the bundled snapshot, labeled as such, and address
  lookup answers 502 while placing a pin on the map still works.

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
the first time it needs them. If it is not allowed to alter the schema, it falls back to the
original queries on the original columns. In that case there is no check-in history, and
"doesn't carry" is stored as plain out of stock.

"Doesn't carry" is stored as `availability = 'out_of_stock'` with `carries = false`, so the
original `availability` check constraint is untouched. Such a report never stores a price or
flavors.

Scout accounts, visits, groups and Wrapped add their own tables and one nullable column each
on `pins` and `pin_checkins` (`/api/setup` creates them, and so does the first request that
needs them):

```sql
CREATE TABLE IF NOT EXISTS scouts (id UUID PRIMARY KEY, handle TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at, last_seen_at);
ALTER TABLE pins ADD COLUMN IF NOT EXISTS scout_id UUID REFERENCES scouts(id) ON DELETE SET NULL;
ALTER TABLE pin_checkins ADD COLUMN IF NOT EXISTS scout_id UUID REFERENCES scouts(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS visits (id, scout_id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, sf_day, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS visits_points_once_idx ON visits (scout_id, pin_id, sf_day) WHERE points > 0;
CREATE TABLE IF NOT EXISTS zyn_groups (id, name, code UNIQUE, created_by, created_at);
CREATE TABLE IF NOT EXISTS group_members (group_id, scout_id, joined_at, PRIMARY KEY (group_id, scout_id));
CREATE TABLE IF NOT EXISTS wrapped_stories (scout_id, year, month, visit_id, story, source, created_at, PRIMARY KEY (scout_id, year, month));
```

The full definitions are in `src/lib/db.ts`.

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
| `GET /api/geocode?q=` | Address lookup inside San Francisco through OpenStreetMap Nominatim, for deployments without a Google key. Only runs on an explicit search, is cached, and is limited to one upstream request per second. |
| `GET /api/setup` | Creates or upgrades the schema. |
| `POST /api/scouts` | Creates a scout; answers `{ scout, token }` once. Limited to 20 per hour per address. |
| `GET` / `PATCH /api/scouts/me` | The scout with points, visits, stores, miles (day, week, year, last 7 days) and recent visits / rename: `{ "handle": "…" }`. |
| `POST /api/visits` | `{ pin_id, kind: "checkin" \| "pin", position: { lat, lng, accuracy }, trip_start? }`. `422 NOT_AT_STORE` with `meters_away` when the phone is not at the store. |
| `PATCH /api/visits/:id` | `{ "flavors": [...] }`: what the scout bought, for Wrapped only. |
| `GET` / `POST /api/groups` | Groups ranked by points, `?q=` searches names and codes / create `{ "name": "…" }` (the creator joins). |
| `GET /api/groups/:id` | Group with its rank and leaderboard. |
| `POST /api/groups/join` | `{ "id" }` or `{ "code" }`. |
| `DELETE /api/groups/:id/members/me` | Leave a group. |
| `GET /api/wrapped?year=` | The scout's Wrapped: months, constellations, flavors, cached stories. |
| `POST /api/wrapped/stories` | Writes any missing made-up stories (Grok or template) and returns them with their label. |

Every scout route needs the device key; without it they answer `401 { "code": "NO_SCOUT" }`.
`POST /api/pins` and check-ins accept the key and credit the scout, and still work without it.
| `GET /api/bird-id` | `{ "enabled": boolean }`: whether bird ID is set up. |
| `POST /api/bird-id` | `{ "photo": "data:image/jpeg;base64,…" }` (JPEG, PNG or WebP, under 4 MB) → `{ "result": { birdFound, species, alternatives, age, imageQuality, imageIssues } }`. 400 for a bad photo, 429 after 12 a minute per client, 502 when xAI fails, 503 `NO_BIRD_KEY` without a key. Allows itself 60 seconds. |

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
  a full copy of that same query from 12 December 2026: 545 stores. Whenever it is shown, the
  UI names it and dates it ("545 real stores · OSM snapshot, Dec 2026") instead of passing it
  off as live. Run `npm run seed:osm` to refresh it; an incomplete one is labeled "partial".
- A lead is hidden once a sighting exists for it: the same source record, the same name
  within 120 m, or, for sightings placed by hand, the same spot.

Google Places is a second, optional source, merged in after OpenStreetMap. It is only used
when the Google map is in use, because Google's terms require Places content to be shown on a
Google map. It needs the Places API (New) on the key. A refresh costs 16 Nearby Search
requests and is cached for a day. Places results are never written to the repository. When
someone verifies a Google lead, the sighting keeps the name, address and position they
confirmed, plus the place ID as `source_ref`. Review Google's Places terms for your
deployment, or set `GOOGLE_PLACES_DISCOVERY=off`.

## Tests

`npm test` runs on Node's own test runner with no bundler. `scripts/test-hooks.mjs` resolves
the `@/` alias and swaps two modules for stand-ins:

- `@vercel/postgres` becomes [PGlite](https://pglite.dev), a real Postgres compiled to
  WebAssembly, so the route handlers run their actual SQL against an actual database.
- `next/cache` becomes a pass-through.

| File | What it covers |
| --- | --- |
| `tests/solar-sun.test.ts` | Sunrise, sunset and solar noon against published times for five dates, noon elevation at the solstices and equinoxes, the SF clock across both daylight-saving changes |
| `tests/solar-engine.test.ts` | Elevation to `t`, phases and their names, modes and scrubbing, the color math, and the pre-paint script, executed in a sandbox |
| `tests/solar-theme.test.ts` | Contrast for every text role along the whole curve and for every flavor, continuity of every token, a single ink flip, and that the stylesheet and components use only solar tokens |
| `tests/api-pins.test.ts` | Preview mode and its 503s, the legacy table (read-only and migrated), create, update, check-in, delete, validation |
| `tests/api-candidates.test.ts` | Live, cached and fallback leads, mirror failover and backoff, exclusion of verified stores, that leads carry only factual fields, that the snapshot is labeled and dated |
| `tests/api-geocode.test.ts` | Validation, SF-only results, caching, rate limiting |
| `tests/api-scouts.test.ts` | Scout accounts and renames, attribution on pins and check-ins, visits and points, miles, groups and their ranking, Wrapped with Grok mocked and with the template fallback |
| `tests/scouts-walks.test.ts`, `wrapped.test.ts` | Handles and keys, the walk estimate and its limits, SF-calendar rollups, group codes and tiers, constellations, the Wrapped window, the fiction filter |
| `tests/api-bird-id.test.ts`, `bird-mode.test.ts` | The bird-ID request to xAI, its errors and rate limit, the age honesty rules, the Easter egg tap run, photo framing and zoom, age labels, the field log |
| `tests/candidates.test.ts`, `sightings.test.ts`, `search.test.ts`, `osm-seed-script.test.ts` | Lead merging and dedupe, Google Places discovery, flavor, price and stock rules, input validation, sample data, search ranking, the snapshot script |

## Data and attribution

- Leads: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
- Address lookup without a Google key: OpenStreetMap
  [Nominatim](https://operations.osmfoundation.org/policies/nominatim/).
- Built-in basemap and neighborhood boundaries: City and County of San Francisco open data
  ([DataSF](https://data.sfgov.org), Public Domain Dedication and License): street
  centerlines, elevation contours, "SF Find" neighborhoods and city lands.
  `scripts/build-basemap.mjs` turns GeoJSON exports of those datasets into
  `public/data/sf-basemap.json` and `src/data/sf-neighborhoods.json`.
- Sample sightings in `src/lib/sample-pins.ts` are invented, including the store names, and
  are only served when no database is connected.

## Project layout

```
src/app/api/            route handlers (pins, check-ins, candidates, geocode, setup, scouts, visits, groups, wrapped, bird-id)
src/lib/solar/          sun position, elevation to t, the theme function, the live clock
src/lib/                flavors, pricing, status, validation, dedupe, geo
src/lib/server/         Postgres queries, Overpass, Nominatim, Google Places and xAI clients
src/hooks/              solar clock, pins store (optimistic), leads, geolocation
src/components/         HUD: solar dial, flavor vault, price pulse, lists, panels, palette, sheet
src/components/map/     canvas map engine, Google Maps view, markers
src/components/bird/    bird mode: secret sign, camera, result card, field log
src/lib/bird/           app mode, tap run, framing, bird-ID types and labels
scripts/                pre-paint script bundler, basemap builder, snapshot refresher, test hooks
tests/                  unit tests; tests/support holds the stand-ins
```
