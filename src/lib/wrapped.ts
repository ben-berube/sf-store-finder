import { flavorByName, parseFlavors } from "./flavors";
import { sfClock, sfWallTime } from "./solar/sun";
import type { Visit } from "./visits";

/**
 * Zyn Wrapped: a scout's year in visits, month by month, drawn as
 * constellations. Each star is a store they visited that month, placed where
 * the store is in San Francisco, colored by the flavor they logged buying
 * there. The visit stories are the only invented content in the app and are
 * always labeled as made up.
 */

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const MADE_UP_LABEL = "Made-up story · fiction";

/** Color of a star when no flavor was logged for the visit. */
export const UNLOGGED_STAR = "#F4F1FF";

const SF_BOUNDS = { north: 37.835, south: 37.70, west: -122.52, east: -122.355 };
/** Degrees: a month's sky is zoomed to its stores but never tighter than this, so a block isn't a galaxy. */
const MIN_SPAN = 0.012;
const PADDING = 0.14;

const FIGURES = [
  "Dipper", "Sea Lion", "Cable Car", "Lantern", "Heron", "Fog Serpent",
  "Ferry", "Crown", "Hound", "Comet", "Lighthouse", "Parrot",
];

export interface WrappedVisit {
  id: string;
  store: string;
  hood: string | null;
  at: string;
  flavors: string[];
  miles: number;
  points: number;
}

export interface WrappedStar {
  /** 0 to 1 across, west to east. */
  x: number;
  /** 0 to 1 down, north to south. */
  y: number;
  store: string;
  visits: number;
  flavor: string | null;
  color: string;
}

export interface WrappedMonth {
  month: number;
  name: string;
  visits: WrappedVisit[];
  miles: number;
  points: number;
  flavors: Array<{ name: string; count: number }>;
  stars: WrappedStar[];
  /** Star indexes joined in the order the stores were visited. */
  lines: Array<[number, number]>;
  constellation: string | null;
}

export interface WrappedStory {
  month: number;
  visitId: string;
  text: string;
  source: "grok" | "template";
}

export interface WrappedData {
  year: number;
  totals: { visits: number; stores: number; miles: number; points: number; flavorsLogged: number };
  topFlavor: { name: string; count: number } | null;
  busiestMonth: number | null;
  months: WrappedMonth[];
  stories: WrappedStory[];
}

/** First and last instant of a San Francisco calendar year. */
export function sfYearRange(year: number): { from: number; to: number } {
  return { from: sfWallTime(year, 1, 1, 0), to: sfWallTime(year + 1, 1, 1, 0) };
}

/** Wrapped opens on December 1 and stays open through January for the year that just ended. */
export function wrappedWindow(nowMs: number): { open: boolean; year: number } {
  const clock = sfClock(nowMs);
  if (clock.month === 12) return { open: true, year: clock.year };
  if (clock.month === 1) return { open: true, year: clock.year - 1 };
  return { open: false, year: clock.year };
}

/** The requested year, defaulting to the one Wrapped is showing; null when out of range. */
export function parseWrappedYear(raw: unknown, nowMs: number): number | null {
  if (raw === null || raw === undefined || raw === "") return wrappedWindow(nowMs).year;
  const year = Number(raw);
  return Number.isInteger(year) && year >= 2024 && year <= sfClock(nowMs).year ? year : null;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function countFlavors(visits: readonly WrappedVisit[]): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const visit of visits) {
    for (const name of visit.flavors) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

interface StorePoint {
  key: string;
  store: string;
  lat: number;
  lng: number;
  visits: number;
  flavors: Map<string, number>;
}

function buildSky(visits: readonly Visit[]): { stars: WrappedStar[]; lines: Array<[number, number]> } {
  const points = new Map<string, StorePoint>();
  const order: number[] = [];
  const keys: string[] = [];
  for (const visit of visits) {
    const key = visit.pin_id ?? `${visit.store_name}@${visit.store_lat.toFixed(4)},${visit.store_lng.toFixed(4)}`;
    let point = points.get(key);
    if (!point) {
      point = { key, store: visit.store_name, lat: visit.store_lat, lng: visit.store_lng, visits: 0, flavors: new Map() };
      points.set(key, point);
      keys.push(key);
    }
    point.visits += 1;
    for (const name of parseFlavors(visit.flavors)) point.flavors.set(name, (point.flavors.get(name) ?? 0) + 1);
    const index = keys.indexOf(key);
    if (order[order.length - 1] !== index) order.push(index);
  }

  const list = keys.map((key) => points.get(key)!);
  const lats = list.map((p) => p.lat);
  const lngs = list.map((p) => p.lng);
  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  // Longitude degrees are shorter than latitude degrees at SF; keep the shape true.
  const lngScale = Math.cos((midLat * Math.PI) / 180);
  const span = Math.max(
    MIN_SPAN,
    Math.max(...lats) - Math.min(...lats),
    (Math.max(...lngs) - Math.min(...lngs)) * lngScale
  );
  const clampLat = Math.min(SF_BOUNDS.north, Math.max(SF_BOUNDS.south, midLat));
  const clampLng = Math.min(SF_BOUNDS.east, Math.max(SF_BOUNDS.west, midLng));
  const inner = 1 - PADDING * 2;

  const stars = list.map((point) => {
    const top = [...point.flavors].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    const flavor = top ? flavorByName(top) : undefined;
    return {
      x: 0.5 + (((point.lng - clampLng) * lngScale) / span) * inner,
      y: 0.5 - ((point.lat - clampLat) / span) * inner,
      store: point.store,
      visits: point.visits,
      flavor: flavor?.name ?? top,
      color: flavor?.glow ?? UNLOGGED_STAR,
    };
  });

  const lines: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (let i = 1; i < order.length; i += 1) {
    const a = Math.min(order[i - 1], order[i]);
    const b = Math.max(order[i - 1], order[i]);
    const edge = `${a}-${b}`;
    if (!seen.has(edge)) {
      seen.add(edge);
      lines.push([order[i - 1], order[i]]);
    }
  }
  return { stars, lines };
}

export function constellationName(year: number, month: number, topFlavor: string | null, stores: readonly string[]): string {
  const figure = FIGURES[hashString(`${year}-${month}-${stores.join("|")}`) % FIGURES.length];
  return `The ${topFlavor ?? "Wandering"} ${figure}`;
}

export function buildWrapped(
  year: number,
  visits: readonly Visit[],
  hoodOf: (lat: number, lng: number) => string | null,
  stories: readonly WrappedStory[] = []
): WrappedData {
  const byMonth: Visit[][] = Array.from({ length: 12 }, () => []);
  for (const visit of visits) {
    const clock = sfClock(new Date(visit.created_at).getTime());
    if (clock.year === year) byMonth[clock.month - 1].push(visit);
  }

  const toWrappedVisit = (visit: Visit): WrappedVisit => ({
    id: visit.id,
    store: visit.store_name,
    hood: hoodOf(visit.store_lat, visit.store_lng),
    at: visit.created_at,
    flavors: parseFlavors(visit.flavors),
    miles: Number(visit.miles) || 0,
    points: Number(visit.points) || 0,
  });

  const months: WrappedMonth[] = byMonth.map((list, index) => {
    const month = index + 1;
    const wrappedVisits = list.map(toWrappedVisit);
    const flavors = countFlavors(wrappedVisits);
    if (list.length === 0) {
      return { month, name: MONTH_NAMES[index], visits: [], miles: 0, points: 0, flavors, stars: [], lines: [], constellation: null };
    }
    const { stars, lines } = buildSky(list);
    return {
      month,
      name: MONTH_NAMES[index],
      visits: wrappedVisits,
      miles: round2(wrappedVisits.reduce((sum, v) => sum + v.miles, 0)),
      points: wrappedVisits.reduce((sum, v) => sum + v.points, 0),
      flavors,
      stars,
      lines,
      constellation: constellationName(year, month, flavors[0]?.name ?? null, stars.map((s) => s.store)),
    };
  });

  const all = months.flatMap((m) => m.visits);
  const stores = new Set(
    visits
      .filter((v) => sfClock(new Date(v.created_at).getTime()).year === year)
      .map((v) => v.pin_id ?? v.store_name)
  );
  const flavorTotals = countFlavors(all);
  const busiest = months.reduce<WrappedMonth | null>(
    (best, m) => (m.visits.length > 0 && (!best || m.visits.length > best.visits.length) ? m : best),
    null
  );
  const activeMonths = new Set(months.filter((m) => m.visits.length > 0).map((m) => m.month));

  return {
    year,
    totals: {
      visits: all.length,
      stores: stores.size,
      miles: round2(all.reduce((sum, v) => sum + v.miles, 0)),
      points: all.reduce((sum, v) => sum + v.points, 0),
      flavorsLogged: all.reduce((sum, v) => sum + v.flavors.length, 0),
    },
    topFlavor: flavorTotals[0] ?? null,
    busiestMonth: busiest?.month ?? null,
    months,
    stories: stories.filter((story) => activeMonths.has(story.month)).sort((a, b) => a.month - b.month),
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// ── Story prompts ───────────────────────────────────────────────────────────

export interface StoryPrompt {
  month: number;
  monthName: string;
  visitId: string;
  store: string;
  hood: string | null;
  timeOfDay: string;
  weekday: string;
  flavors: string[];
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function timeOfDay(hour: number): string {
  if (hour < 5) return "after midnight";
  if (hour < 9) return "early morning";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 20) return "golden hour";
  return "night";
}

/** One visit per active month to write a story about: the first with a logged flavor, else the first. */
export function storyPrompts(data: WrappedData): StoryPrompt[] {
  return data.months
    .filter((month) => month.visits.length > 0)
    .map((month) => {
      const visit = month.visits.find((v) => v.flavors.length > 0) ?? month.visits[0];
      const atMs = new Date(visit.at).getTime();
      const clock = sfClock(atMs);
      return {
        month: month.month,
        monthName: month.name,
        visitId: visit.id,
        store: visit.store,
        hood: visit.hood,
        timeOfDay: timeOfDay(clock.hour),
        weekday: WEEKDAYS[new Date(Date.UTC(clock.year, clock.month - 1, clock.day)).getUTCDay()],
        flavors: visit.flavors,
      };
    });
}

/**
 * Stories must read as fiction and must never sound like store facts: no
 * prices, stock, strengths, or claims about the people who work there.
 */
const FACT_LIKE = /\$|\d\s*mg\b|\bprices?\b|\bpriced\b|\bcosts?\b|\bdollars?\b|\bcheap|\bexpensive|\bdiscount|\bdeal\b|\bin stock\b|\bout of stock\b|\bsold out\b|\brestock|\bshelf was\b|\bcashier|\bclerk|\bstaff\b|\bemployee|\bowner\b|\bmanager\b/i;

export const STORY_MIN = 60;
export const STORY_MAX = 420;

export function isAcceptableStory(text: unknown): text is string {
  return (
    typeof text === "string" &&
    text.trim().length >= STORY_MIN &&
    text.trim().length <= STORY_MAX &&
    !FACT_LIKE.test(text)
  );
}

const TEMPLATES: Array<(p: StoryPrompt, flavor: string) => string> = [
  (p, flavor) =>
    `One ${p.weekday} ${p.timeOfDay} you slipped into ${p.store} and found a fog bank in a trench coat waiting by the door. It wanted to know which hill in ${p.hood ?? "the city"} is the steepest. You argued for an hour, left with ${flavor}, and the fog still sends you postcards.`,
  (p, flavor) =>
    `Legend says that in ${p.monthName} you walked into ${p.store} carrying a tiny umbrella for a sea lion who was running late to a jazz audition. The sea lion got the gig. You celebrated with ${flavor} and a dramatic bow on the sidewalk.`,
  (p, flavor) =>
    `That ${p.timeOfDay} at ${p.store}, a cable car bell rang three times and every pigeon in ${p.hood ?? "San Francisco"} lined up behind you like a marching band. You led the parade twice around the block, holding ${flavor} aloft like a torch.`,
  (p, flavor) =>
    `In ${p.monthName} you stepped out of ${p.store} and a parrot from Telegraph Hill landed on your shoulder to dictate its memoirs. You took notes until sunset. Chapter one is mostly about ${flavor}, which the parrot insists it discovered.`,
  (p, flavor) =>
    `On a ${p.weekday} ${p.timeOfDay}, you and a raccoon in a tiny beret met outside ${p.store} to plan a heist of the moon. You chickened out, split ${flavor} instead, and agreed the moon looks better where it is anyway.`,
  (p, flavor) =>
    `They say Karl the Fog's fan club held its secret meeting at ${p.store} in ${p.monthName}, and you were elected president by a margin of one seagull. Your first act in office: declaring ${flavor} the official snack of drifting clouds.`,
];

/** A deterministic made-up story, for when Grok is unavailable or its story fails the filter. */
export function templateStory(prompt: StoryPrompt): string {
  const flavor = prompt.flavors[0] ? `a tin of ${prompt.flavors[0]}` : "your usual";
  const pick = TEMPLATES[hashString(`${prompt.visitId}-${prompt.month}`) % TEMPLATES.length];
  return pick(prompt, flavor);
}
