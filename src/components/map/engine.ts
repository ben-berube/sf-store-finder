import basemapData from "@/data/sf-basemap.json";
import {
  BASE_ZOOM,
  decodeLine,
  fromBaseX,
  fromBaseY,
  SF_BBOX,
  toBaseX,
  toBaseY,
  type BBox,
  type GridHeader,
} from "@/lib/geo";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";
import type { LatLng } from "@/lib/types";
import { clamp } from "@/lib/utils";

// A small purpose-built canvas map of San Francisco, used when no Google Maps
// key is configured. Geometry is real (SF Planning + OpenStreetMap), baked by
// scripts/basemap. Positions are Web Mercator "base pixels" at BASE_ZOOM, so
// drawing is a single canvas transform away from screen space.

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewState {
  zoom: number;
  scale: number;
  /** Base-pixel coordinate at the centre of the canvas. */
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface EngineLead {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface EngineCallbacks {
  onFrame(view: ViewState): void;
  onLeadClick(id: string): void;
  onLeadHover(id: string | null, x: number, y: number): void;
  onBackgroundClick(): void;
}

export const MIN_ZOOM = 11;
export const MAX_ZOOM = 18;

const COLORS = {
  water: "#D3E2E6",
  shallows: "rgba(255, 255, 255, 0.34)",
  land: "#F4F1EA",
  beyond: "#EAE6DD",
  boundary: "rgba(23, 22, 20, 0.07)",
  coast: "rgba(86, 110, 118, 0.38)",
  park: "#DCE7CF",
  parkText: "#5E7F4F",
  lake: "#C6DAE0",
  street: "#FFFFFF",
  streetCasing: "#E5E0D5",
  freeway: "#F4E3B8",
  freewayCasing: "#DFC88F",
  bridge: "#DD4A1F",
  bridgeFar: "rgba(221, 74, 31, 0)",
  label: "rgba(23, 22, 20, 0.5)",
  labelStrong: "rgba(23, 22, 20, 0.72)",
  streetText: "rgba(23, 22, 20, 0.46)",
  waterText: "rgba(72, 104, 116, 0.6)",
  halo: "rgba(246, 243, 236, 0.92)",
  ink: "#171614",
  lead: "rgba(23, 22, 20, 0.55)",
  leadFill: "rgba(251, 250, 246, 0.94)",
};

/** Furthest the visual centre may travel: the city plus a margin of water. */
const BOUNDS = {
  minX: toBaseX(-122.56),
  maxX: toBaseX(-122.32),
  minY: toBaseY(37.86),
  maxY: toBaseY(37.675),
};

interface PlacedLabel {
  text: string;
  x: number;
  y: number;
}

interface StreetLabel extends PlacedLabel {
  angle: number;
}

interface HoodLabel extends PlacedLabel {
  district: boolean;
  green: boolean;
}

interface Basemap {
  land: Path2D;
  hoods: Map<string, Path2D>;
  parks: Path2D;
  lakes: Path2D;
  islands: Path2D;
  freeways: Path2D;
  arterials: Path2D;
  goldenGate: Path2D;
  /** Base-pixel y of the bridge's two ends. */
  goldenGateSpan: { south: number; north: number };
  hoodLabels: HoodLabel[];
  parkLabels: PlacedLabel[];
  streetLabels: StreetLabel[];
  landmarks: PlacedLabel[];
}

interface RawArea {
  name?: string;
  center: number[];
  rings: number[][];
}

const grid: GridHeader = { origin: basemapData.origin, scale: basemapData.scale };

function addRing(path: Path2D, flat: Float64Array) {
  for (let i = 0; i < flat.length; i += 2) {
    const x = toBaseX(flat[i]);
    const y = toBaseY(flat[i + 1]);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
}

function linesPath(lines: number[][], header: GridHeader): Path2D {
  const path = new Path2D();
  for (const encoded of lines) {
    const flat = decodeLine(encoded, header);
    for (let i = 0; i < flat.length; i += 2) {
      const x = toBaseX(flat[i]);
      const y = toBaseY(flat[i + 1]);
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  return path;
}

function ySpan(lines: number[][], header: GridHeader): { south: number; north: number } {
  let south = -Infinity;
  let north = Infinity;
  for (const encoded of lines) {
    const flat = decodeLine(encoded, header);
    for (let i = 1; i < flat.length; i += 2) {
      const y = toBaseY(flat[i]);
      south = Math.max(south, y);
      north = Math.min(north, y);
    }
  }
  return { south, north };
}

function areasPath(areas: RawArea[]): Path2D {
  const path = new Path2D();
  for (const area of areas) {
    for (const ring of area.rings) addRing(path, decodeLine(ring, grid));
  }
  return path;
}

function at(text: string, point: number[]): PlacedLabel {
  return { text, x: toBaseX(point[0]), y: toBaseY(point[1]) };
}

let cachedBasemap: Basemap | null = null;

/** Built on first use because Path2D only exists in the browser. */
function getBasemap(): Basemap {
  if (cachedBasemap) return cachedBasemap;

  const land = new Path2D();
  const hoods = new Map<string, Path2D>();
  const hoodLabels: HoodLabel[] = [];
  for (const hood of NEIGHBORHOODS) {
    const path = new Path2D();
    for (const ring of hood.rings) {
      addRing(path, ring);
      if (!hood.district) addRing(land, ring);
    }
    hoods.set(hood.id, path);
    hoodLabels.push({
      text: hood.short.toUpperCase(),
      x: toBaseX(hood.center.lng),
      y: toBaseY(hood.center.lat),
      district: hood.district,
      green: hood.green,
    });
  }
  // Districts first so the finer names win label collisions when zoomed in.
  hoodLabels.sort((a, b) => Number(b.district) - Number(a.district));

  const parks = basemapData.parks as RawArea[];
  cachedBasemap = {
    land,
    hoods,
    parks: areasPath(parks),
    lakes: areasPath(basemapData.water as RawArea[]),
    islands: areasPath(basemapData.islands as RawArea[]),
    freeways: linesPath(basemapData.freeways, grid),
    arterials: linesPath(basemapData.arterials, grid),
    goldenGate: linesPath(basemapData.goldenGate, grid),
    goldenGateSpan: ySpan(basemapData.goldenGate, grid),
    hoodLabels,
    parkLabels: [
      ...parks.filter((p) => p.name).map((p) => at(p.name as string, p.center)),
      ...(basemapData.water as RawArea[])
        .filter((w) => w.name)
        .map((w) => at(w.name as string, w.center)),
      ...(basemapData.islands as RawArea[])
        .filter((i) => i.name)
        .map((i) => at(i.name as string, i.center)),
    ],
    streetLabels: basemapData.labels.map((l) => ({ ...at(l.name, l.at), angle: l.angle })),
    landmarks: basemapData.landmarks.map((l) => at(l.name, l.at)),
  };
  return cachedBasemap;
}

let minorStreets: Path2D | null = null;
let minorStreetsRequest: Promise<void> | null = null;

function loadMinorStreets(): Promise<void> {
  minorStreetsRequest ??= fetch("/data/sf-streets.json")
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((data: GridHeader & { lines: number[][] }) => {
      minorStreets = linesPath(data.lines, data);
    })
    .catch(() => {
      // The map is still usable with arterials only; allow a later retry.
      minorStreetsRequest = null;
    });
  return minorStreetsRequest;
}

const WATER_LABELS: Array<PlacedLabel & { minZoom: number }> = [
  { text: "Pacific Ocean", x: toBaseX(-122.5335), y: toBaseY(37.752), minZoom: 0 },
  { text: "San Francisco Bay", x: toBaseX(-122.368), y: toBaseY(37.772), minZoom: 0 },
  { text: "Golden Gate", x: toBaseX(-122.4935), y: toBaseY(37.8175), minZoom: 12.4 },
];

const CITY_LIMIT = {
  west: toBaseX(-122.5035),
  east: toBaseX(-122.3925),
  top: toBaseY(37.7084),
  bottom: toBaseY(37.692),
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Flight {
  start: number;
  duration: number;
  fromX: number;
  fromY: number;
  fromZoom: number;
  toX: number;
  toY: number;
  toZoom: number;
  dip: number;
}

interface LeadPoint extends EngineLead {
  bx: number;
  by: number;
}

export class MapEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly basemap = getBasemap();
  private readonly observer: ResizeObserver;
  private readonly pointers = new Map<number, { x: number; y: number }>();

  private width = 0;
  private height = 0;
  private dpr = 1;
  private zoom = 12;
  private cx = toBaseX(-122.4376);
  private cy = toBaseY(37.7595);
  private padding: Padding = { top: 0, right: 0, bottom: 0, left: 0 };
  /** The first fit waits for the panel insets so the city lands in the clear area. */
  private paddingKnown = false;
  private fitted = false;

  private frame = 0;
  private flight: Flight | null = null;
  private velocity: { x: number; y: number } | null = null;
  private lastTick = 0;
  private zoomTarget: { zoom: number; x: number; y: number } | null = null;

  private dragMoved = false;
  private dragTravel = 0;
  private suppressClick = false;
  private samples: Array<{ x: number; y: number; t: number }> = [];
  private pinch: { distance: number; zoom: number } | null = null;
  private lastTap: { x: number; y: number; t: number } | null = null;

  private leads: LeadPoint[] = [];
  private hoveredLead: string | null = null;
  private activeLead: string | null = null;
  private highlightHood: string | null = null;
  private user: { bx: number; by: number } | null = null;
  private draft: { bx: number; by: number } | null = null;
  private accent = COLORS.bridge;
  private sans = "system-ui, sans-serif";
  private serif = "Georgia, serif";
  private destroyed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: EngineCallbacks
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;

    this.readFonts();
    document.fonts?.ready.then(() => {
      if (this.destroyed) return;
      this.readFonts();
      this.requestRender();
    });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();

    container.addEventListener("pointerdown", this.onPointerDown);
    container.addEventListener("pointermove", this.onHover);
    container.addEventListener("pointerleave", this.onLeave);
    container.addEventListener("wheel", this.onWheel, { passive: false });
    container.addEventListener("click", this.onClickCapture, true);
    container.addEventListener("keydown", this.onKeyDown);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const c = this.container;
    c.removeEventListener("pointerdown", this.onPointerDown);
    c.removeEventListener("pointermove", this.onHover);
    c.removeEventListener("pointerleave", this.onLeave);
    c.removeEventListener("wheel", this.onWheel);
    c.removeEventListener("click", this.onClickCapture, true);
    c.removeEventListener("keydown", this.onKeyDown);
    this.releaseWindow();
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  setLeads(leads: EngineLead[]) {
    this.leads = leads.map((l) => ({ ...l, bx: toBaseX(l.lng), by: toBaseY(l.lat) }));
    this.requestRender();
  }

  setActiveLead(id: string | null) {
    this.activeLead = id;
    this.requestRender();
  }

  setHighlight(hoodId: string | null) {
    this.highlightHood = hoodId;
    this.requestRender();
  }

  setUserLocation(point: LatLng | null) {
    this.user = point ? { bx: toBaseX(point.lng), by: toBaseY(point.lat) } : null;
    this.requestRender();
  }

  setDraft(point: LatLng | null) {
    this.draft = point ? { bx: toBaseX(point.lng), by: toBaseY(point.lat) } : null;
    this.requestRender();
  }

  setAccent(color: string) {
    this.accent = color;
    this.requestRender();
  }

  setPadding(padding: Padding) {
    const changed =
      padding.top !== this.padding.top ||
      padding.right !== this.padding.right ||
      padding.bottom !== this.padding.bottom ||
      padding.left !== this.padding.left;
    this.padding = padding;
    this.paddingKnown = true;
    if (!this.fitted) this.fitInitial();
    else if (changed) this.requestRender();
  }

  /** Coordinate at the centre of the area not covered by panels. */
  getCenter(): LatLng {
    const [ox, oy] = this.offset();
    const s = this.scale();
    return { lng: fromBaseX(this.cx + ox / s), lat: fromBaseY(this.cy + oy / s) };
  }

  getZoom(): number {
    return this.zoom;
  }

  flyTo(target: LatLng, zoom?: number) {
    const toZoom = clamp(zoom ?? this.zoom, MIN_ZOOM, MAX_ZOOM);
    const [ox, oy] = this.offset();
    const s = this.scale();
    const fromX = this.cx + ox / s;
    const fromY = this.cy + oy / s;
    const toX = toBaseX(target.lng);
    const toY = toBaseY(target.lat);

    const travel = Math.hypot(toX - fromX, toY - fromY) * Math.min(s, 2 ** (toZoom - BASE_ZOOM));
    const reach = Math.max(320, Math.min(this.width, this.height));
    // Long hops pull back first so the destination glides into view.
    const dip = clamp(Math.log2(travel / reach + 1) * 0.9, 0, 1.6);
    const zoomDelta = Math.abs(toZoom - this.zoom);
    if (travel < 2 && zoomDelta < 0.01) return;

    this.velocity = null;
    this.zoomTarget = null;
    this.flight = {
      start: performance.now(),
      duration: clamp(380 + travel * 0.28 + zoomDelta * 170, 380, 1400),
      fromX,
      fromY,
      fromZoom: this.zoom,
      toX,
      toY,
      toZoom,
      dip,
    };
    this.requestRender();
  }

  fitBounds(bbox: BBox, maxZoom = 16) {
    const { zoom, center } = this.boundsView(bbox, maxZoom);
    this.flyTo(center, zoom);
  }

  zoomBy(delta: number) {
    const [ox, oy] = this.offset();
    this.zoomAround(
      (this.zoomTarget?.zoom ?? this.zoom) + delta,
      this.width / 2 + ox,
      this.height / 2 + oy
    );
  }

  reset() {
    this.fitBounds(SF_BBOX, 14);
  }

  // ── View maths ─────────────────────────────────────────────────────────────

  private scale(zoom = this.zoom): number {
    return 2 ** (zoom - BASE_ZOOM);
  }

  /** Screen offset from the canvas centre to the centre of the visible area. */
  private offset(): [number, number] {
    const p = this.padding;
    return [(p.left - p.right) / 2, (p.top - p.bottom) / 2];
  }

  private boundsView(bbox: BBox, maxZoom: number): { zoom: number; center: LatLng } {
    const [west, south, east, north] = bbox;
    const p = this.padding;
    const availW = Math.max(120, this.width - p.left - p.right - 48);
    const availH = Math.max(120, this.height - p.top - p.bottom - 48);
    const spanX = Math.max(1e-6, toBaseX(east) - toBaseX(west));
    const spanY = Math.max(1e-6, toBaseY(south) - toBaseY(north));
    const zoom = clamp(
      BASE_ZOOM + Math.log2(Math.min(availW / spanX, availH / spanY)),
      MIN_ZOOM,
      maxZoom
    );
    return {
      zoom,
      center: {
        lng: fromBaseX((toBaseX(west) + toBaseX(east)) / 2),
        lat: fromBaseY((toBaseY(north) + toBaseY(south)) / 2),
      },
    };
  }

  private fitInitial() {
    if (!this.paddingKnown || this.width < 2 || this.height < 2) return;
    const { zoom, center } = this.boundsView(SF_BBOX, 14);
    const [ox, oy] = this.offset();
    this.zoom = zoom;
    this.cx = toBaseX(center.lng) - ox / this.scale();
    this.cy = toBaseY(center.lat) - oy / this.scale();
    this.fitted = true;
    this.requestRender();
  }

  private constrain() {
    const [ox, oy] = this.offset();
    const s = this.scale();
    const fx = clamp(this.cx + ox / s, BOUNDS.minX, BOUNDS.maxX);
    const fy = clamp(this.cy + oy / s, BOUNDS.minY, BOUNDS.maxY);
    this.cx = fx - ox / s;
    this.cy = fy - oy / s;
  }

  private zoomAround(zoom: number, x: number, y: number) {
    this.flight = null;
    this.velocity = null;
    this.zoomTarget = { zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM), x, y };
    this.requestRender();
  }

  /** Changes zoom while keeping the base point under (x, y) fixed on screen. */
  private applyZoom(zoom: number, x: number, y: number) {
    const before = this.scale();
    const bx = this.cx + (x - this.width / 2) / before;
    const by = this.cy + (y - this.height / 2) / before;
    this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const after = this.scale();
    this.cx = bx - (x - this.width / 2) / after;
    this.cy = by - (y - this.height / 2) / after;
  }

  private local(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  // ── Input ──────────────────────────────────────────────────────────────────

  private isMapSurface(target: EventTarget | null): boolean {
    return target === this.canvas;
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = this.local(event);
    if (this.pointers.size === 0) {
      window.addEventListener("pointermove", this.onPointerMove);
      window.addEventListener("pointerup", this.onPointerUp);
      window.addEventListener("pointercancel", this.onPointerUp);
      this.dragMoved = false;
      this.dragTravel = 0;
      this.samples = [{ ...point, t: performance.now() }];
    }
    this.pointers.set(event.pointerId, point);
    this.flight = null;
    this.velocity = null;
    this.zoomTarget = null;

    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
      this.dragMoved = true;
    }
  };

  private onPointerMove = (event: PointerEvent) => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const point = this.local(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size >= 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const s = this.scale();
      // Half of each finger's movement shifts the midpoint.
      this.cx -= (point.x - previous.x) / 2 / s;
      this.cy -= (point.y - previous.y) / 2 / s;
      if (this.pinch.distance > 0) {
        this.applyZoom(this.pinch.zoom + Math.log2(distance / this.pinch.distance), midX, midY);
      }
      this.constrain();
      this.requestRender();
      return;
    }

    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    this.dragTravel += Math.abs(dx) + Math.abs(dy);
    if (!this.dragMoved && this.dragTravel < 5) return;
    if (!this.dragMoved) {
      this.dragMoved = true;
      this.container.dataset.dragging = "true";
      this.setHover(null, 0, 0);
    }

    const s = this.scale();
    this.cx -= dx / s;
    this.cy -= dy / s;
    this.constrain();

    const now = performance.now();
    this.samples.push({ ...point, t: now });
    while (this.samples.length > 2 && now - this.samples[0].t > 90) this.samples.shift();
    this.requestRender();
  };

  private onPointerUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    const point = this.pointers.get(event.pointerId) as { x: number; y: number };
    this.pointers.delete(event.pointerId);

    if (this.pointers.size > 0) {
      // One finger of a pinch lifted: keep panning with the other, no fling.
      this.pinch = null;
      this.samples = [];
      return;
    }

    this.releaseWindow();
    delete this.container.dataset.dragging;
    const wasPinch = this.pinch !== null;
    this.pinch = null;

    if (this.dragMoved) {
      this.suppressClick = true;
      setTimeout(() => (this.suppressClick = false), 0);
      if (!wasPinch && event.type === "pointerup") this.fling();
      return;
    }
    if (event.type !== "pointerup" || !this.isMapSurface(event.target)) return;

    const now = performance.now();
    const tap = this.lastTap;
    if (tap && now - tap.t < 320 && Math.hypot(tap.x - point.x, tap.y - point.y) < 28) {
      this.lastTap = null;
      this.zoomAround(this.zoom + 1, point.x, point.y);
      return;
    }
    this.lastTap = { ...point, t: now };

    const lead = this.leadAt(point.x, point.y, event.pointerType === "mouse" ? 10 : 18);
    if (lead) this.callbacks.onLeadClick(lead.id);
    else this.callbacks.onBackgroundClick();
  };

  private releaseWindow() {
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
  }

  private fling() {
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (!first || !last || last === first) return;
    const dt = last.t - first.t;
    if (dt < 12 || performance.now() - last.t > 60) return;
    const vx = (last.x - first.x) / dt;
    const vy = (last.y - first.y) / dt;
    if (Math.hypot(vx, vy) < 0.12) return;
    this.velocity = { x: vx, y: vy };
    this.requestRender();
  }

  /** A click that ends a drag must not also select the marker under it. */
  private onClickCapture = (event: MouseEvent) => {
    if (!this.suppressClick) return;
    event.stopPropagation();
    event.preventDefault();
  };

  private onHover = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || this.pointers.size > 0) return;
    if (!this.isMapSurface(event.target)) {
      this.setHover(null, 0, 0);
      return;
    }
    const point = this.local(event);
    const lead = this.leadAt(point.x, point.y, 10);
    if (!lead) {
      this.setHover(null, 0, 0);
      return;
    }
    const s = this.scale();
    this.setHover(
      lead.id,
      (lead.bx - this.cx) * s + this.width / 2,
      (lead.by - this.cy) * s + this.height / 2
    );
  };

  private onLeave = () => this.setHover(null, 0, 0);

  private setHover(id: string | null, x: number, y: number) {
    if (id === this.hoveredLead && id === null) return;
    const changed = id !== this.hoveredLead;
    this.hoveredLead = id;
    this.canvas.style.cursor = id ? "pointer" : "";
    this.callbacks.onLeadHover(id, x, y);
    if (changed) this.requestRender();
  }

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const point = this.local(event);
    const unit = event.deltaMode === 1 ? 18 : 1;
    const delta = event.deltaY * unit;
    // Pinch on a trackpad arrives as ctrl+wheel with small deltas.
    const step = event.ctrlKey ? -delta * 0.012 : -clamp(delta, -160, 160) * 0.0035;
    this.zoomAround((this.zoomTarget?.zoom ?? this.zoom) + step, point.x, point.y);
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== this.container) return;
    const pan = 90 / this.scale();
    switch (event.key) {
      case "ArrowLeft":
        this.cx -= pan;
        break;
      case "ArrowRight":
        this.cx += pan;
        break;
      case "ArrowUp":
        this.cy -= pan;
        break;
      case "ArrowDown":
        this.cy += pan;
        break;
      case "+":
      case "=":
        this.zoomBy(0.75);
        return;
      case "-":
      case "_":
        this.zoomBy(-0.75);
        return;
      default:
        return;
    }
    event.preventDefault();
    this.flight = null;
    this.constrain();
    this.requestRender();
  };

  private leadAt(x: number, y: number, radius: number): LeadPoint | null {
    const s = this.scale();
    let best: LeadPoint | null = null;
    let bestDistance = radius * radius;
    for (const lead of this.leads) {
      const dx = (lead.bx - this.cx) * s + this.width / 2 - x;
      const dy = (lead.by - this.cy) * s + this.height / 2 - y;
      const d = dx * dx + dy * dy;
      if (d <= bestDistance) {
        best = lead;
        bestDistance = d;
      }
    }
    return best;
  }

  // ── Rendering ──────────────────────────────────────────────────────────────

  private readFonts() {
    const style = getComputedStyle(this.canvas);
    const sans = style.getPropertyValue("--font-geist-sans").trim();
    const serif = style.getPropertyValue("--font-instrument-serif").trim();
    if (sans) this.sans = `${sans}, system-ui, sans-serif`;
    if (serif) this.serif = `${serif}, Georgia, serif`;
  }

  private resize() {
    const rect = this.container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (rect.width === this.width && rect.height === this.height && dpr === this.dpr) return;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    if (!this.fitted) this.fitInitial();
    this.requestRender();
  }

  requestRender() {
    if (this.frame || this.destroyed) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      const moving = this.tick(now);
      this.draw();
      if (moving) this.requestRender();
    });
  }

  /** Advances animations. Returns true while another frame is needed. */
  private tick(now: number): boolean {
    const dt = this.lastTick ? Math.min(48, now - this.lastTick) : 16;
    this.lastTick = now;
    let moving = false;

    if (this.flight) {
      const f = this.flight;
      const t = clamp((now - f.start) / f.duration, 0, 1);
      const e = easeInOut(t);
      this.zoom = clamp(
        f.fromZoom + (f.toZoom - f.fromZoom) * e - f.dip * Math.sin(Math.PI * t),
        MIN_ZOOM,
        MAX_ZOOM
      );
      const [ox, oy] = this.offset();
      const s = this.scale();
      this.cx = f.fromX + (f.toX - f.fromX) * e - ox / s;
      this.cy = f.fromY + (f.toY - f.fromY) * e - oy / s;
      if (t >= 1) this.flight = null;
      else moving = true;
    }

    if (this.zoomTarget) {
      const z = this.zoomTarget;
      const remaining = z.zoom - this.zoom;
      if (Math.abs(remaining) < 0.004) {
        this.applyZoom(z.zoom, z.x, z.y);
        this.zoomTarget = null;
      } else {
        this.applyZoom(this.zoom + remaining * (1 - Math.exp(-dt / 70)), z.x, z.y);
        moving = true;
      }
      this.constrain();
    }

    if (this.velocity) {
      const v = this.velocity;
      const s = this.scale();
      this.cx -= (v.x * dt) / s;
      this.cy -= (v.y * dt) / s;
      const decay = Math.exp(-dt / 260);
      v.x *= decay;
      v.y *= decay;
      this.constrain();
      if (Math.hypot(v.x, v.y) < 0.02) this.velocity = null;
      else moving = true;
    }

    if (!moving) this.lastTick = 0;
    return moving;
  }

  private draw() {
    const { ctx, width, height, dpr, basemap } = this;
    if (width < 2 || height < 2) return;
    const zoom = this.zoom;
    const s = this.scale();
    const px = (value: number) => value / s;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.water;
    ctx.fillRect(0, 0, width, height);

    // World space: one transform, line widths divided back to screen pixels.
    ctx.setTransform(
      dpr * s,
      0,
      0,
      dpr * s,
      dpr * (width / 2 - this.cx * s),
      dpr * (height / 2 - this.cy * s)
    );
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Land beyond the county line, fading out: this map stops at the city limit.
    const fade = ctx.createLinearGradient(0, CITY_LIMIT.top, 0, CITY_LIMIT.bottom);
    fade.addColorStop(0, COLORS.beyond);
    fade.addColorStop(1, "rgba(234, 230, 221, 0)");
    ctx.fillStyle = fade;
    ctx.fillRect(
      CITY_LIMIT.west,
      CITY_LIMIT.top - px(1),
      CITY_LIMIT.east - CITY_LIMIT.west,
      CITY_LIMIT.bottom - CITY_LIMIT.top
    );

    ctx.strokeStyle = COLORS.shallows;
    ctx.lineWidth = px(clamp(10 + (zoom - 12) * 5, 8, 26));
    ctx.stroke(basemap.land);

    ctx.fillStyle = COLORS.land;
    ctx.fill(basemap.land);
    ctx.fill(basemap.islands);

    ctx.strokeStyle = COLORS.boundary;
    ctx.lineWidth = px(1);
    ctx.stroke(basemap.land);

    ctx.fillStyle = COLORS.park;
    ctx.fill(basemap.parks);
    ctx.fillStyle = COLORS.lake;
    ctx.fill(basemap.lakes);

    const highlighted = this.highlightHood ? basemap.hoods.get(this.highlightHood) : undefined;
    if (highlighted) {
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = this.accent;
      ctx.fill(highlighted);
      ctx.globalAlpha = 1;
    }

    const arterial = clamp(1.1 + (zoom - 11.5) * 1.05, 1.1, 13);
    if (zoom >= 12.8) {
      if (!minorStreets) loadMinorStreets().then(() => this.requestRender());
      else {
        const minor = clamp(0.5 + (zoom - 12.8) * 1.15, 0.5, 10);
        if (zoom >= 14.6) {
          ctx.strokeStyle = COLORS.streetCasing;
          ctx.lineWidth = px(minor + 1.4);
          ctx.stroke(minorStreets);
        }
        ctx.strokeStyle = COLORS.street;
        ctx.globalAlpha = clamp((zoom - 12.8) * 1.6, 0.35, 1);
        ctx.lineWidth = px(minor);
        ctx.stroke(minorStreets);
        ctx.globalAlpha = 1;
      }
    }

    if (zoom >= 12.6) {
      ctx.strokeStyle = COLORS.streetCasing;
      ctx.lineWidth = px(arterial + 1.5);
      ctx.stroke(basemap.arterials);
    }
    ctx.strokeStyle = COLORS.street;
    ctx.lineWidth = px(arterial);
    ctx.stroke(basemap.arterials);

    ctx.strokeStyle = COLORS.freewayCasing;
    ctx.lineWidth = px(arterial + 2.6);
    ctx.stroke(basemap.freeways);
    ctx.strokeStyle = COLORS.freeway;
    ctx.lineWidth = px(arterial + 1.2);
    ctx.stroke(basemap.freeways);

    // The far shore is not drawn, so the span fades out over the strait.
    const span = basemap.goldenGateSpan;
    const bridge = ctx.createLinearGradient(0, span.south, 0, span.north);
    bridge.addColorStop(0, COLORS.bridge);
    bridge.addColorStop(0.5, COLORS.bridge);
    bridge.addColorStop(1, COLORS.bridgeFar);
    ctx.strokeStyle = bridge;
    ctx.lineWidth = px(Math.max(2.2, arterial + 0.6));
    ctx.stroke(basemap.goldenGate);

    if (highlighted) {
      ctx.strokeStyle = this.accent;
      ctx.lineWidth = px(2);
      ctx.setLineDash([px(1), px(5)]);
      ctx.stroke(highlighted);
      ctx.setLineDash([]);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels(zoom, s);
    this.drawLeads(zoom, s);
    this.drawUser(s);
    this.drawDraft(s);

    this.callbacks.onFrame({ zoom, scale: s, cx: this.cx, cy: this.cy, width, height });
  }

  private drawLabels(zoom: number, s: number) {
    const { ctx, width, height, basemap } = this;
    const placed: Array<[number, number, number, number]> = [];
    const sx = (x: number) => (x - this.cx) * s + width / 2;
    const sy = (y: number) => (y - this.cy) * s + height / 2;

    const reserve = (x: number, y: number, w: number, h: number): boolean => {
      if (x + w < 0 || y + h < 0 || x > width || y > height) return false;
      for (const [px, py, pw, ph] of placed) {
        if (x < px + pw && x + w > px && y < py + ph && y + h > py) return false;
      }
      placed.push([x, y, w, h]);
      return true;
    };

    const text = (label: string, x: number, y: number, color: string, halo = COLORS.halo) => {
      ctx.strokeStyle = halo;
      ctx.lineWidth = 3;
      ctx.strokeText(label, x, y);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y);
    };

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    // Water names, in the serif italic of a printed chart.
    ctx.font = `italic ${zoom < 12.2 ? 15 : 18}px ${this.serif}`;
    ctx.letterSpacing = "0.4px";
    for (const label of WATER_LABELS) {
      if (zoom < label.minZoom) continue;
      const x = sx(label.x);
      const y = sy(label.y);
      const w = ctx.measureText(label.text).width;
      if (reserve(x - w / 2 - 6, y - 12, w + 12, 24)) {
        text(label.text, x, y, COLORS.waterText, "rgba(211, 226, 230, 0.7)");
      }
    }

    // Neighborhoods.
    const hoodSize = zoom < 12 ? 9 : zoom < 13.4 ? 10 : 11;
    ctx.font = `600 ${hoodSize}px ${this.sans}`;
    ctx.letterSpacing = "1.3px";
    for (const label of basemap.hoodLabels) {
      if (label.district ? zoom < 13.1 : zoom > 15.6) continue;
      const x = sx(label.x);
      const y = sy(label.y);
      const w = ctx.measureText(label.text).width;
      if (!reserve(x - w / 2 - 5, y - hoodSize / 2 - 4, w + 10, hoodSize + 8)) continue;
      text(label.text, x, y, label.green ? COLORS.parkText : COLORS.label);
    }

    if (zoom >= 12.9) {
      ctx.font = `italic ${zoom >= 14.5 ? 15 : 13}px ${this.serif}`;
      ctx.letterSpacing = "0.2px";
      for (const label of basemap.parkLabels) {
        const x = sx(label.x);
        const y = sy(label.y);
        const w = ctx.measureText(label.text).width;
        if (reserve(x - w / 2 - 4, y - 9, w + 8, 18)) text(label.text, x, y, COLORS.parkText);
      }
    }

    if (zoom >= 12.6) {
      ctx.font = `500 10.5px ${this.sans}`;
      ctx.letterSpacing = "0.1px";
      ctx.textAlign = "left";
      for (const label of basemap.landmarks) {
        const x = sx(label.x);
        const y = sy(label.y);
        const w = ctx.measureText(label.text).width;
        if (!reserve(x - 6, y - 8, w + 18, 16)) continue;
        ctx.fillStyle = COLORS.halo;
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COLORS.labelStrong;
        ctx.beginPath();
        ctx.arc(x, y, 1.9, 0, Math.PI * 2);
        ctx.fill();
        text(label.text, x + 7, y + 0.5, COLORS.labelStrong);
      }
      ctx.textAlign = "center";
    }

    if (zoom >= 13.7) {
      ctx.font = `500 ${zoom >= 15.5 ? 11 : 10}px ${this.sans}`;
      ctx.letterSpacing = "0.5px";
      for (const label of basemap.streetLabels) {
        const x = sx(label.x);
        const y = sy(label.y);
        const w = ctx.measureText(label.text).width;
        const radians = (label.angle * Math.PI) / 180;
        // Reserve the rotated label's bounding box.
        const bw = Math.abs(Math.cos(radians)) * w + Math.abs(Math.sin(radians)) * 12 + 8;
        const bh = Math.abs(Math.sin(radians)) * w + Math.abs(Math.cos(radians)) * 12 + 8;
        if (!reserve(x - bw / 2, y - bh / 2, bw, bh)) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(radians);
        text(label.text, 0, 0, COLORS.streetText, "rgba(255, 255, 255, 0.9)");
        ctx.restore();
      }
    }

    if (zoom < 13.4) {
      const x = (sx(CITY_LIMIT.west) + sx(CITY_LIMIT.east)) / 2;
      const y = sy(CITY_LIMIT.top) + 13;
      ctx.font = `600 8.5px ${this.sans}`;
      ctx.letterSpacing = "1.6px";
      const label = "SAN MATEO COUNTY";
      const w = ctx.measureText(label).width;
      if (reserve(x - w / 2, y - 6, w, 12)) text(label, x, y, "rgba(23, 22, 20, 0.3)");
    }
    ctx.letterSpacing = "0px";
  }

  /** Unverified leads: hollow, dashed, never filled with a status colour. */
  private drawLeads(zoom: number, s: number) {
    const { ctx, width, height } = this;
    if (!this.leads.length) return;

    const far = zoom < 12.5;
    const near = zoom >= 14.2;
    const radius = far ? 1.7 : near ? 5.6 : 3.6;
    const named: Array<LeadPoint & { x: number; y: number }> = [];
    let focus: (LeadPoint & { x: number; y: number }) | null = null;

    ctx.lineWidth = near ? 1.4 : 1.1;
    ctx.strokeStyle = COLORS.lead;
    ctx.fillStyle = far ? "rgba(23, 22, 20, 0.3)" : COLORS.leadFill;
    if (near) ctx.setLineDash([2.6, 2.2]);

    ctx.beginPath();
    for (const lead of this.leads) {
      const x = (lead.bx - this.cx) * s + width / 2;
      const y = (lead.by - this.cy) * s + height / 2;
      if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue;
      if (lead.id === this.activeLead || lead.id === this.hoveredLead) {
        // The active lead wins over a merely hovered one.
        if (!focus || lead.id === this.activeLead) focus = { ...lead, x, y };
        continue;
      }
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      if (zoom >= 15.4) named.push({ ...lead, x, y });
    }
    ctx.fill();
    if (!far) ctx.stroke();
    ctx.setLineDash([]);

    if (near) {
      ctx.fillStyle = COLORS.lead;
      ctx.beginPath();
      for (const lead of this.leads) {
        if (lead.id === this.activeLead || lead.id === this.hoveredLead) continue;
        const x = (lead.bx - this.cx) * s + width / 2;
        const y = (lead.by - this.cy) * s + height / 2;
        if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue;
        ctx.moveTo(x + 1.2, y);
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    if (named.length && named.length <= 140) {
      ctx.font = `500 10.5px ${this.sans}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const placed: Array<[number, number, number]> = [];
      for (const lead of named) {
        const w = ctx.measureText(lead.name).width;
        const x = lead.x + 10;
        if (placed.some(([px, py, pw]) => Math.abs(py - lead.y) < 13 && x < px + pw && x + w > px)) {
          continue;
        }
        placed.push([x, lead.y, w + 6]);
        ctx.strokeStyle = COLORS.halo;
        ctx.lineWidth = 3;
        ctx.strokeText(lead.name, x, lead.y);
        ctx.fillStyle = "rgba(23, 22, 20, 0.58)";
        ctx.fillText(lead.name, x, lead.y);
      }
    }

    if (focus) {
      const r = Math.max(6.5, radius + 2.5);
      ctx.fillStyle = "rgba(23, 22, 20, 0.08)";
      ctx.beginPath();
      ctx.arc(focus.x, focus.y, r + 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3.2, 2.4]);
      ctx.beginPath();
      ctx.arc(focus.x, focus.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      ctx.arc(focus.x, focus.y, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `600 11.5px ${this.sans}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = COLORS.halo;
      ctx.lineWidth = 4;
      ctx.strokeText(focus.name, focus.x + r + 7, focus.y);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(focus.name, focus.x + r + 7, focus.y);
    }
  }

  private drawUser(s: number) {
    if (!this.user) return;
    const { ctx } = this;
    const x = (this.user.bx - this.cx) * s + this.width / 2;
    const y = (this.user.by - this.cy) * s + this.height / 2;
    ctx.fillStyle = "rgba(37, 119, 235, 0.16)";
    ctx.beginPath();
    ctx.arc(x, y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2577EB";
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Where a sighting in progress will land. */
  private drawDraft(s: number) {
    if (!this.draft) return;
    const { ctx } = this;
    const x = (this.draft.bx - this.cx) * s + this.width / 2;
    const y = (this.draft.by - this.cy) * s + this.height / 2;
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = this.accent;
    ctx.beginPath();
    ctx.arc(x, y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.accent;
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
