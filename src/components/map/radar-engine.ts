import type { Candidate } from "@/lib/candidates";
import { SF_BOUNDS, SF_HOME, latFromWorldY, lngFromWorldX, worldX, worldY } from "@/lib/geo";
import { NEIGHBORHOODS, type Neighborhood } from "@/lib/neighborhoods";
import type { MapPalette } from "@/lib/solar/theme";
import type { LatLng } from "@/lib/types";
import { clamp } from "@/lib/utils";
import type { MapPadding } from "./types";

/**
 * Canvas renderer and gesture handling for the fallback "SF radar" map.
 *
 * Everything is drawn in a local coordinate space: Web Mercator world units
 * relative to an origin just north-west of the city, scaled so one unit is
 * about 25 cm. Vector layers are baked into Path2D objects once and replayed
 * under a canvas transform, so a frame costs a handful of strokes.
 */

type StreetClass = "local" | "collector" | "major" | "highway" | "freeway";

export interface BasemapData {
  version: number;
  attribution: string;
  frame: { x0: number; y0: number; unit: number };
  names: string[];
  streets: Array<{ cls: StreetClass; lines: number[][]; names: number[] }>;
  contours: Array<{ ft: number; lines: number[][] }>;
  shoreline: number[][];
  parks: number[][];
}

const UNIT = 2e-6;
const ORIGIN_X = worldX(-122.53);
const ORIGIN_Y = worldY(37.845);

const toLocalX = (lng: number) => (worldX(lng) - ORIGIN_X) / UNIT;
const toLocalY = (lat: number) => (worldY(lat) - ORIGIN_Y) / UNIT;
const toLng = (x: number) => lngFromWorldX(x * UNIT + ORIGIN_X);
const toLat = (y: number) => latFromWorldY(y * UNIT + ORIGIN_Y);

const COMPACT_BELOW_ZOOM = 12.35;
const COMPACT_BELOW_WIDTH = 720;
export const MIN_ZOOM = 10.6;
export const MAX_ZOOM = 18.4;

const BOUNDS = {
  minX: toLocalX(SF_BOUNDS.west),
  maxX: toLocalX(SF_BOUNDS.east),
  minY: toLocalY(SF_BOUNDS.north),
  maxY: toLocalY(SF_BOUNDS.south),
};

interface LabelLine {
  name: string;
  cls: StreetClass;
  /** Absolute local coordinates, flat [x, y, x, y, …]. */
  pts: Float64Array;
  bbox: [number, number, number, number];
}

interface HoodShape {
  hood: Neighborhood;
  path: Path2D;
  labelX: number;
  labelY: number;
  bbox: [number, number, number, number];
  area: number;
  text: string;
}

interface Prepared {
  streets: Record<StreetClass, Path2D>;
  labelLines: LabelLine[];
  contourMinor: Path2D;
  contourIndex: Path2D;
  shoreline: Path2D;
  parks: Path2D;
}

interface LeadPoint {
  lead: Candidate;
  x: number;
  y: number;
}

interface MarkerEntry {
  el: HTMLElement;
  x: number;
  y: number;
}

/** DOM markers register here; the engine moves them every frame. */
export class MarkerRegistry {
  private entries = new Map<string, MarkerEntry>();
  private listener: (() => void) | null = null;

  set(id: string, el: HTMLElement, lat: number, lng: number) {
    this.entries.set(id, { el, x: toLocalX(lng), y: toLocalY(lat) });
    this.listener?.();
  }

  delete(id: string) {
    this.entries.delete(id);
  }

  onChange(listener: (() => void) | null) {
    this.listener = listener;
  }

  values(): IterableIterator<MarkerEntry> {
    return this.entries.values();
  }
}

export interface RadarCallbacks {
  onMapClick: (point: LatLng) => void;
  onLeadClick: (id: string) => void;
  onDraggingChange: (dragging: boolean) => void;
}

const WATER_LABELS: Array<{ text: string; lat: number; lng: number }> = [
  { text: "San Francisco Bay", lat: 37.781, lng: -122.371 },
  { text: "Pacific Ocean", lat: 37.742, lng: -122.5235 },
  { text: "Golden Gate", lat: 37.8165, lng: -122.494 },
];

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function decodeInto(path: Path2D, encoded: number[], scale: number, dx: number, dy: number, close = false) {
  let x = 0;
  let y = 0;
  for (let i = 0; i < encoded.length; i += 2) {
    x += encoded[i];
    y += encoded[i + 1];
    const lx = x * scale + dx;
    const ly = y * scale + dy;
    if (i === 0) path.moveTo(lx, ly);
    else path.lineTo(lx, ly);
  }
  if (close) path.closePath();
}

function prepareBasemap(data: BasemapData): Prepared {
  // The file has its own quantization frame; map it into the engine's local space.
  const scale = data.frame.unit / UNIT;
  const dx = (data.frame.x0 - ORIGIN_X) / UNIT;
  const dy = (data.frame.y0 - ORIGIN_Y) / UNIT;

  const streets = {
    local: new Path2D(),
    collector: new Path2D(),
    major: new Path2D(),
    highway: new Path2D(),
    freeway: new Path2D(),
  } satisfies Record<StreetClass, Path2D>;
  const labelLines: LabelLine[] = [];

  for (const group of data.streets) {
    const path = streets[group.cls];
    group.lines.forEach((encoded, index) => {
      decodeInto(path, encoded, scale, dx, dy);
      const nameIndex = group.names[index];
      if (nameIndex < 0 || group.cls === "freeway") return;
      const pts = new Float64Array(encoded.length);
      const bbox: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      let x = 0;
      let y = 0;
      for (let i = 0; i < encoded.length; i += 2) {
        x += encoded[i];
        y += encoded[i + 1];
        const lx = x * scale + dx;
        const ly = y * scale + dy;
        pts[i] = lx;
        pts[i + 1] = ly;
        if (lx < bbox[0]) bbox[0] = lx;
        if (ly < bbox[1]) bbox[1] = ly;
        if (lx > bbox[2]) bbox[2] = lx;
        if (ly > bbox[3]) bbox[3] = ly;
      }
      labelLines.push({ name: data.names[nameIndex], cls: group.cls, pts, bbox });
    });
  }

  const contourMinor = new Path2D();
  const contourIndex = new Path2D();
  for (const level of data.contours) {
    const target = level.ft % 200 === 0 ? contourIndex : contourMinor;
    for (const line of level.lines) decodeInto(target, line, scale, dx, dy);
  }

  const shoreline = new Path2D();
  for (const line of data.shoreline) decodeInto(shoreline, line, scale, dx, dy);

  const parks = new Path2D();
  for (const ring of data.parks) decodeInto(parks, ring, scale, dx, dy, true);

  return { streets, labelLines, contourMinor, contourIndex, shoreline, parks };
}

function prepareHoods(): { shapes: HoodShape[]; land: Path2D; parkLand: Path2D } {
  const land = new Path2D();
  const parkLand = new Path2D();
  const shapes: HoodShape[] = NEIGHBORHOODS.map((hood) => {
    const path = new Path2D();
    for (const ring of hood.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = toLocalX(ring[i]);
        const y = toLocalY(ring[i + 1]);
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
    }
    (hood.park ? parkLand : land).addPath(path);
    const bbox: [number, number, number, number] = [
      toLocalX(hood.bbox.west),
      toLocalY(hood.bbox.north),
      toLocalX(hood.bbox.east),
      toLocalY(hood.bbox.south),
    ];
    return {
      hood,
      path,
      labelX: toLocalX(hood.label.lng),
      labelY: toLocalY(hood.label.lat),
      bbox,
      area: (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]),
      text: hood.name.toUpperCase(),
    };
  });
  shapes.sort((a, b) => b.area - a.area);
  return { shapes, land, parkLand };
}

interface FlyAnimation {
  start: number;
  duration: number;
  fromZoom: number;
  toZoom: number;
  /** Target in local coordinates. */
  x: number;
  y: number;
  /** Screen position of the target when the flight starts. */
  fromScreenX: number;
  fromScreenY: number;
}

const STREET_ORDER: StreetClass[] = ["local", "collector", "major", "highway", "freeway"];

export class RadarEngine {
  private ctx: CanvasRenderingContext2D;
  /** Labels and leads draw on their own canvas, above the atmosphere layers, so no veil dims them. */
  private labelCtx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;

  private cx = toLocalX(SF_HOME.lng);
  private cy = toLocalY(SF_HOME.lat);
  private zoom = 12;
  private zoomTarget = 12;
  private zoomAnchor: { sx: number; sy: number } | null = null;

  private padding: MapPadding = { top: 0, right: 0, bottom: 0, left: 0 };
  private basemap: Prepared | null = null;
  private hoods = prepareHoods();
  private leads: LeadPoint[] = [];
  private selectedLeadId: string | null = null;
  private hoveredLeadId: string | null = null;
  private focusHood: string | null = null;
  private fontSans = "system-ui, sans-serif";

  private frame = 0;
  private lastTick = 0;
  private fly: FlyAnimation | null = null;
  private velocity = { x: 0, y: 0 };
  private coasting = false;
  /** Until the user moves the map, the home view tracks layout changes. */
  private userMoved = false;
  private destroyed = false;

  private pointers = new Map<number, { x: number; y: number }>();
  private drag: {
    startX: number;
    startY: number;
    startTime: number;
    moved: boolean;
    onMarker: boolean;
    lastX: number;
    lastY: number;
    lastTime: number;
  } | null = null;
  private pinch: { distance: number; zoom: number; x: number; y: number } | null = null;
  private lastTap = { time: 0, x: 0, y: 0 };

  private resizeObserver: ResizeObserver;
  private cleanups: Array<() => void> = [];

  constructor(
    private container: HTMLElement,
    private canvas: HTMLCanvasElement,
    private labelCanvas: HTMLCanvasElement,
    private markers: MarkerRegistry,
    private callbacks: RadarCallbacks,
    private palette: MapPalette
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    const labelCtx = labelCanvas.getContext("2d");
    if (!ctx || !labelCtx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
    this.labelCtx = labelCtx;

    const family = getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim();
    if (family) this.fontSans = `${family}, system-ui, sans-serif`;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.listen("pointerdown", this.onPointerDown);
    this.listen("pointermove", this.onPointerMove);
    this.listen("pointerup", this.onPointerUp);
    this.listen("pointercancel", this.onPointerCancel);
    this.listen("pointerleave", this.onPointerLeave);
    this.listen("wheel", this.onWheel, { passive: false });
    this.listen("keydown", this.onKeyDown);

    this.markers.onChange(() => this.invalidate());
    document.fonts?.ready.then(() => this.invalidate()).catch(() => undefined);
  }

  private listen<K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions
  ) {
    this.container.addEventListener(type, handler, options);
    this.cleanups.push(() => this.container.removeEventListener(type, handler, options));
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.markers.onChange(null);
    for (const cleanup of this.cleanups) cleanup();
  }

  // ── Public setters ─────────────────────────────────────────────────────────

  setBasemap(data: BasemapData) {
    this.basemap = prepareBasemap(data);
    this.invalidate();
  }

  setLeads(leads: Candidate[], selectedId: string | null) {
    this.leads = leads.map((lead) => ({ lead, x: toLocalX(lead.lng), y: toLocalY(lead.lat) }));
    this.selectedLeadId = selectedId;
    this.invalidate();
  }

  setFocusHood(name: string | null) {
    this.focusHood = name;
    this.invalidate();
  }

  /** Called on every frame of a solar transition; the next draw uses the new colors. */
  setPalette(palette: MapPalette) {
    this.palette = palette;
    this.invalidate();
  }

  setPadding(padding: MapPadding) {
    this.padding = padding;
    if (!this.userMoved) this.fitHome(false);
  }

  // ── View helpers ───────────────────────────────────────────────────────────

  private get scale(): number {
    return UNIT * Math.pow(2, this.zoom);
  }

  private screenX(x: number): number {
    return (x - this.cx) * this.scale + this.width / 2;
  }

  private screenY(y: number): number {
    return (y - this.cy) * this.scale + this.height / 2;
  }

  private localAt(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.width / 2) / this.scale + this.cx,
      y: (sy - this.height / 2) / this.scale + this.cy,
    };
  }

  /** Middle of the part of the map that is not covered by panels. */
  private visibleCenter(): { sx: number; sy: number } {
    const { top, right, bottom, left } = this.padding;
    return {
      sx: left + Math.max(0, this.width - left - right) / 2,
      sy: top + Math.max(0, this.height - top - bottom) / 2,
    };
  }

  private homeZoom(): number {
    const { top, right, bottom, left } = this.padding;
    const availableW = Math.max(160, this.width - left - right - 32);
    const availableH = Math.max(160, this.height - top - bottom - 32);
    const spanX = (BOUNDS.maxX - BOUNDS.minX) * 0.9;
    const spanY = (BOUNDS.maxY - BOUNDS.minY) * 0.86;
    const fit = Math.min(availableW / spanX, availableH / spanY);
    return clamp(Math.log2(fit / UNIT), MIN_ZOOM, 14);
  }

  private clampCenter() {
    this.cx = clamp(this.cx, BOUNDS.minX, BOUNDS.maxX);
    this.cy = clamp(this.cy, BOUNDS.minY, BOUNDS.maxY);
  }

  /** Moves the view so local point (x, y) sits at screen position (sx, sy). */
  private pinTo(x: number, y: number, sx: number, sy: number) {
    this.cx = x - (sx - this.width / 2) / this.scale;
    this.cy = y - (sy - this.height / 2) / this.scale;
  }

  private stopMotion() {
    this.fly = null;
    this.coasting = false;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.zoomTarget = this.zoom;
    this.zoomAnchor = null;
  }

  private fitHome(animate: boolean) {
    if (this.width < 2 || this.height < 2) return;
    const zoom = this.homeZoom();
    const x = toLocalX(SF_HOME.lng);
    const y = toLocalY(SF_HOME.lat);
    if (animate) {
      this.startFly(x, y, zoom);
      return;
    }
    this.stopMotion();
    this.zoom = this.zoomTarget = zoom;
    const { sx, sy } = this.visibleCenter();
    this.pinTo(x, y, sx, sy);
    this.invalidate();
  }

  private startFly(x: number, y: number, zoom: number) {
    this.stopMotion();
    const distance = Math.hypot(this.screenX(x) - this.width / 2, this.screenY(y) - this.height / 2);
    this.fly = {
      start: performance.now(),
      duration: clamp(420 + distance * 0.35 + Math.abs(zoom - this.zoom) * 160, 420, 1100),
      fromZoom: this.zoom,
      toZoom: zoom,
      x,
      y,
      fromScreenX: this.screenX(x),
      fromScreenY: this.screenY(y),
    };
    this.invalidate();
  }

  // ── Public controls ────────────────────────────────────────────────────────

  flyTo(target: LatLng, zoom?: number) {
    this.userMoved = true;
    const nextZoom = clamp(zoom ?? Math.max(this.zoom, 15.2), MIN_ZOOM, MAX_ZOOM);
    this.startFly(toLocalX(target.lng), toLocalY(target.lat), nextZoom);
  }

  panTo(target: LatLng) {
    this.userMoved = true;
    this.startFly(toLocalX(target.lng), toLocalY(target.lat), this.zoom);
  }

  zoomBy(delta: number) {
    this.userMoved = true;
    this.fly = null;
    this.zoomTarget = clamp(this.zoomTarget + delta, MIN_ZOOM, MAX_ZOOM);
    this.zoomAnchor = this.visibleCenter();
    this.invalidate();
  }

  resetView() {
    this.userMoved = false;
    this.fitHome(true);
  }

  // ── Gestures ───────────────────────────────────────────────────────────────

  private relative(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = this.relative(event);
    this.pointers.set(event.pointerId, point);
    this.stopMotion();
    this.userMoved = true;

    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const anchor = this.localAt(mid.x, mid.y);
      this.pinch = {
        distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        zoom: this.zoom,
        x: anchor.x,
        y: anchor.y,
      };
      if (this.drag) this.drag.moved = true;
      return;
    }

    const now = performance.now();
    this.drag = {
      startX: point.x,
      startY: point.y,
      startTime: now,
      moved: false,
      onMarker: event.target instanceof Element && event.target.closest("[data-marker]") !== null,
      lastX: point.x,
      lastY: point.y,
      lastTime: now,
    };
  };

  private onPointerMove = (event: PointerEvent) => {
    const point = this.relative(event);
    if (!this.pointers.has(event.pointerId)) {
      if (event.pointerType === "mouse") this.updateHover(point.x, point.y);
      return;
    }
    this.pointers.set(event.pointerId, point);

    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.zoom = this.zoomTarget = clamp(
        this.pinch.zoom + Math.log2(distance / this.pinch.distance),
        MIN_ZOOM,
        MAX_ZOOM
      );
      this.pinTo(this.pinch.x, this.pinch.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      this.clampCenter();
      this.invalidate();
      return;
    }

    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved) {
      if (Math.hypot(point.x - drag.startX, point.y - drag.startY) < 6) return;
      drag.moved = true;
      this.container.setPointerCapture(event.pointerId);
      this.callbacks.onDraggingChange(true);
    }
    const now = performance.now();
    const dx = point.x - drag.lastX;
    const dy = point.y - drag.lastY;
    const dt = Math.max(1, now - drag.lastTime);
    this.velocity.x = this.velocity.x * 0.6 + (dx / dt) * 0.4;
    this.velocity.y = this.velocity.y * 0.6 + (dy / dt) * 0.4;
    drag.lastX = point.x;
    drag.lastY = point.y;
    drag.lastTime = now;
    this.cx -= dx / this.scale;
    this.cy -= dy / this.scale;
    this.clampCenter();
    this.invalidate();
  };

  private onPointerUp = (event: PointerEvent) => {
    const point = this.relative(event);
    const wasPinching = this.pinch !== null;
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;

    const drag = this.drag;
    if (this.pointers.size > 0) return;
    this.drag = null;
    if (!drag) return;

    if (drag.moved) {
      this.callbacks.onDraggingChange(false);
      const idle = performance.now() - drag.lastTime;
      if (!wasPinching && idle < 60 && Math.hypot(this.velocity.x, this.velocity.y) > 0.08) {
        this.coasting = true;
        this.invalidate();
      } else {
        this.velocity.x = 0;
        this.velocity.y = 0;
      }
      return;
    }

    if (drag.onMarker || performance.now() - drag.startTime > 600) return;

    const now = performance.now();
    const isDoubleTap =
      now - this.lastTap.time < 320 &&
      Math.hypot(point.x - this.lastTap.x, point.y - this.lastTap.y) < 28;
    this.lastTap = { time: isDoubleTap ? 0 : now, x: point.x, y: point.y };
    if (isDoubleTap) {
      this.zoomTarget = clamp(this.zoom + 1.2, MIN_ZOOM, MAX_ZOOM);
      this.zoomAnchor = { sx: point.x, sy: point.y };
      this.invalidate();
      return;
    }

    const lead = this.hitLead(point.x, point.y, event.pointerType === "mouse" ? 12 : 22);
    if (lead) {
      this.callbacks.onLeadClick(lead.id);
      return;
    }
    const local = this.localAt(point.x, point.y);
    this.callbacks.onMapClick({ lat: toLat(local.y), lng: toLng(local.x) });
  };

  private onPointerCancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    this.pinch = null;
    if (this.drag?.moved) this.callbacks.onDraggingChange(false);
    this.drag = null;
  };

  private onPointerLeave = () => {
    if (this.hoveredLeadId) {
      this.hoveredLeadId = null;
      this.container.style.cursor = "";
      this.invalidate();
    }
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const point = this.relative(event);
    const unit = event.deltaMode === 1 ? 32 : 1;
    const rate = event.ctrlKey ? 0.011 : 0.0024;
    this.userMoved = true;
    this.fly = null;
    this.coasting = false;
    this.zoomTarget = clamp(this.zoomTarget - event.deltaY * unit * rate, MIN_ZOOM, MAX_ZOOM);
    this.zoomAnchor = { sx: point.x, sy: point.y };
    this.invalidate();
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== this.container) return;
    const step = 90 / this.scale;
    switch (event.key) {
      case "ArrowLeft":
        this.cx -= step;
        break;
      case "ArrowRight":
        this.cx += step;
        break;
      case "ArrowUp":
        this.cy -= step;
        break;
      case "ArrowDown":
        this.cy += step;
        break;
      case "+":
      case "=":
        this.zoomBy(0.8);
        break;
      case "-":
      case "_":
        this.zoomBy(-0.8);
        break;
      default:
        return;
    }
    this.userMoved = true;
    event.preventDefault();
    this.clampCenter();
    this.invalidate();
  };

  private updateHover(sx: number, sy: number) {
    const lead = this.hitLead(sx, sy, 11);
    const id = lead?.id ?? null;
    if (id === this.hoveredLeadId) return;
    this.hoveredLeadId = id;
    this.container.style.cursor = id ? "pointer" : "";
    this.invalidate();
  }

  private hitLead(sx: number, sy: number, radius: number): Candidate | null {
    let best: Candidate | null = null;
    let bestDistance = radius;
    for (const point of this.leads) {
      const distance = Math.hypot(this.screenX(point.x) - sx, this.screenY(point.y) - sy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = point.lead;
      }
    }
    return best;
  }

  // ── Frame loop ─────────────────────────────────────────────────────────────

  private resize() {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    for (const canvas of [this.canvas, this.labelCanvas]) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    if (!this.userMoved) this.fitHome(false);
    this.invalidate();
  }

  invalidate() {
    if (this.frame || this.destroyed) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (time: number) => {
    this.frame = 0;
    const dt = this.lastTick ? Math.min(64, time - this.lastTick) : 16;
    this.lastTick = time;
    let animating = false;

    if (this.fly) {
      const fly = this.fly;
      const t = clamp((time - fly.start) / fly.duration, 0, 1);
      const eased = easeInOut(t);
      this.zoom = this.zoomTarget = fly.fromZoom + (fly.toZoom - fly.fromZoom) * eased;
      const target = this.visibleCenter();
      this.pinTo(
        fly.x,
        fly.y,
        fly.fromScreenX + (target.sx - fly.fromScreenX) * eased,
        fly.fromScreenY + (target.sy - fly.fromScreenY) * eased
      );
      if (t >= 1) this.fly = null;
      else animating = true;
    } else {
      if (Math.abs(this.zoomTarget - this.zoom) > 0.001) {
        const anchor = this.zoomAnchor ?? this.visibleCenter();
        const before = this.localAt(anchor.sx, anchor.sy);
        this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt / 70));
        if (Math.abs(this.zoomTarget - this.zoom) <= 0.001) this.zoom = this.zoomTarget;
        this.pinTo(before.x, before.y, anchor.sx, anchor.sy);
        animating = true;
      }
      if (this.coasting) {
        this.cx -= (this.velocity.x * dt) / this.scale;
        this.cy -= (this.velocity.y * dt) / this.scale;
        const decay = Math.exp(-dt / 280);
        this.velocity.x *= decay;
        this.velocity.y *= decay;
        if (Math.hypot(this.velocity.x, this.velocity.y) < 0.01) this.coasting = false;
        else animating = true;
      }
    }

    this.clampCenter();
    this.draw();
    this.positionMarkers();
    this.syncDensity();

    if (animating) this.invalidate();
    else this.lastTick = 0;
  };

  /** Beacons shrink when the whole city fits on a phone screen, so they don't pile up. */
  private syncDensity() {
    const density =
      this.width < COMPACT_BELOW_WIDTH && this.zoom < COMPACT_BELOW_ZOOM ? "compact" : "regular";
    if (this.container.dataset.density !== density) this.container.dataset.density = density;
  }

  private positionMarkers() {
    const margin = 80;
    for (const marker of this.markers.values()) {
      const sx = this.screenX(marker.x);
      const sy = this.screenY(marker.y);
      const visible =
        sx > -margin && sy > -margin && sx < this.width + margin && sy < this.height + margin;
      marker.el.style.display = visible ? "" : "none";
      if (visible) {
        marker.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      }
    }
  }

  // ── Drawing ────────────────────────────────────────────────────────────────

  private draw() {
    const { ctx, width, height, dpr, palette } = this;
    const scale = this.scale;
    const zoom = this.zoom;
    const tx = width / 2 - this.cx * scale;
    const ty = height / 2 - this.cy * scale;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const water = ctx.createRadialGradient(
      width / 2,
      height * 0.45,
      0,
      width / 2,
      height * 0.45,
      Math.max(width, height) * 0.75
    );
    water.addColorStop(0, palette.waterInner);
    water.addColorStop(1, palette.waterOuter);
    ctx.fillStyle = water;
    ctx.fillRect(0, 0, width, height);

    this.drawGraticule();

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const px = 1 / scale;
    const { land, parkLand, shapes } = this.hoods;

    // Coast band: wide soft strokes that the land fill then covers on the inside.
    // Glowing water at night, pale shallows by day.
    ctx.strokeStyle = palette.coastWide;
    ctx.lineWidth = 16 * px;
    ctx.stroke(land);
    ctx.stroke(parkLand);
    ctx.strokeStyle = palette.coastTight;
    ctx.lineWidth = 7 * px;
    ctx.stroke(land);
    ctx.stroke(parkLand);

    ctx.fillStyle = palette.land;
    ctx.strokeStyle = palette.land;
    ctx.lineWidth = 1.2 * px;
    ctx.fill(land, "evenodd");
    ctx.stroke(land);
    ctx.fillStyle = palette.parkLand;
    ctx.strokeStyle = palette.parkLand;
    ctx.fill(parkLand, "evenodd");
    ctx.stroke(parkLand);

    const base = this.basemap;
    if (base) {
      ctx.fillStyle = palette.parks;
      ctx.fill(base.parks);

      const contourAlpha = smoothstep(11.2, 12.4, zoom) * palette.contourAlpha;
      if (contourAlpha > 0.002) {
        ctx.lineWidth = 0.7 * px;
        ctx.strokeStyle = `rgba(${palette.contourRgb}, ${contourAlpha})`;
        ctx.stroke(base.contourMinor);
        ctx.lineWidth = 0.9 * px;
        ctx.strokeStyle = `rgba(${palette.contourRgb}, ${contourAlpha * 1.9})`;
        ctx.stroke(base.contourIndex);
      }

      ctx.lineWidth = 1 * px;
      ctx.strokeStyle = palette.shoreline;
      ctx.stroke(base.shoreline);
    }

    // Neighborhood seams
    const seamAlpha = smoothstep(11.6, 13, zoom) * palette.seamAlpha;
    if (seamAlpha > 0.002) {
      ctx.lineWidth = 1 * px;
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.strokeStyle = `rgba(${palette.seamRgb}, ${seamAlpha})`;
      for (const shape of shapes) ctx.stroke(shape.path);
      ctx.setLineDash([]);
    }

    if (this.focusHood) {
      const focus = shapes.find((shape) => shape.hood.name === this.focusHood);
      if (focus) {
        ctx.fillStyle = palette.focusFill;
        ctx.fill(focus.path, "evenodd");
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 1.6 * px;
        ctx.stroke(focus.path);
        ctx.globalAlpha = 1;
      }
    }

    if (base) this.drawStreets(base, px);

    const labels = this.labelCtx;
    labels.setTransform(dpr, 0, 0, dpr, 0, 0);
    labels.clearRect(0, 0, width, height);
    labels.lineJoin = "round";
    const placed: Array<[number, number, number, number]> = [];
    this.drawHoodLabels(placed);
    if (base) this.drawStreetLabels(base, placed);
    this.drawWaterLabels();
    this.drawLeads();
  }

  private drawGraticule() {
    const { ctx, width, height } = this;
    const step = this.zoom < 12.5 ? 0.02 : this.zoom < 14.5 ? 0.01 : 0.0025;
    const topLeft = this.localAt(0, 0);
    const bottomRight = this.localAt(width, height);
    const west = toLng(topLeft.x);
    const east = toLng(bottomRight.x);
    const north = toLat(topLeft.y);
    const south = toLat(bottomRight.y);
    ctx.beginPath();
    for (let lng = Math.ceil(west / step) * step; lng < east; lng += step) {
      const x = Math.round(this.screenX(toLocalX(lng))) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let lat = Math.ceil(south / step) * step; lat < north; lat += step) {
      const y = Math.round(this.screenY(toLocalY(lat))) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.palette.graticule;
    ctx.stroke();
  }

  /**
   * Streets are a casing under a core. By day that reads as paper cartography:
   * white roads with a tan edge. At night the casing of the big roads widens
   * into a glow, like long-exposure traffic, and the small roads lose theirs.
   */
  private drawStreets(base: Prepared, px: number) {
    const { ctx, zoom, palette } = this;
    const grow = Math.pow(2, zoom - 14);
    const widths: Record<StreetClass, number> = {
      local: clamp(0.75 * grow, 0.5, 7),
      collector: clamp(1.05 * grow, 0.7, 9),
      major: clamp(1.5 * grow, 1, 11),
      highway: clamp(1.9 * grow, 1.3, 13),
      freeway: clamp(2.1 * grow, 1.5, 14),
    };
    const presence: Record<StreetClass, number> = {
      local: smoothstep(12.5, 14.3, zoom),
      collector: 0.5 + 0.5 * smoothstep(12, 14, zoom),
      major: 0.75 + 0.25 * smoothstep(12, 14.5, zoom),
      highway: 1,
      freeway: 1,
    };

    for (const cls of STREET_ORDER) {
      const street = palette.streets[cls];
      const alpha = street.casingAlpha * presence[cls];
      if (alpha < 0.004) continue;
      ctx.lineWidth = (widths[cls] + street.casingExtra) * px;
      ctx.strokeStyle = `rgba(${street.casingRgb}, ${alpha})`;
      ctx.stroke(base.streets[cls]);
    }
    for (const cls of STREET_ORDER) {
      const street = palette.streets[cls];
      const alpha = street.alpha * presence[cls];
      if (alpha < 0.004) continue;
      ctx.lineWidth = widths[cls] * px;
      ctx.strokeStyle = `rgba(${street.rgb}, ${alpha})`;
      ctx.stroke(base.streets[cls]);
    }
  }

  private collides(placed: Array<[number, number, number, number]>, box: [number, number, number, number]) {
    for (const other of placed) {
      if (box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1]) {
        return true;
      }
    }
    return false;
  }

  private drawHoodLabels(placed: Array<[number, number, number, number]>) {
    const { zoom, width, height, palette } = this;
    const ctx = this.labelCtx;
    const size = zoom < 12.4 ? 9.5 : zoom < 14 ? 10.5 : 11.5;
    ctx.lineWidth = 3;
    ctx.font = `600 ${size}px ${this.fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "1.3px";
    const scale = this.scale;

    for (const shape of this.hoods.shapes) {
      const sx = this.screenX(shape.labelX);
      const sy = this.screenY(shape.labelY);
      if (sx < -60 || sy < -20 || sx > width + 60 || sy > height + 20) continue;
      const textWidth = ctx.measureText(shape.text).width;
      const hoodWidth = (shape.bbox[2] - shape.bbox[0]) * scale;
      const focused = shape.hood.name === this.focusHood;
      if (!focused && hoodWidth < textWidth * 0.82) continue;
      const box: [number, number, number, number] = [
        sx - textWidth / 2 - 6,
        sy - size / 2 - 4,
        sx + textWidth / 2 + 6,
        sy + size / 2 + 4,
      ];
      if (!focused && this.collides(placed, box)) continue;
      placed.push(box);
      ctx.strokeStyle = shape.hood.park ? palette.parkHalo : palette.landHalo;
      ctx.strokeText(shape.text, sx, sy);
      ctx.fillStyle = focused
        ? palette.focusLabel
        : shape.hood.park
          ? palette.parkLabel
          : palette.hoodLabel;
      ctx.fillText(shape.text, sx, sy);
    }
    ctx.letterSpacing = "0px";
  }

  private drawStreetLabels(base: Prepared, placed: Array<[number, number, number, number]>) {
    const { zoom, width, height, palette } = this;
    const ctx = this.labelCtx;
    if (zoom < 14.4) return;
    const view = [this.localAt(0, 0), this.localAt(width, height)];
    const minZoom: Record<StreetClass, number> = {
      freeway: 99,
      highway: 14.4,
      major: 14.4,
      collector: 15.3,
      local: 16.1,
    };
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = palette.landHalo;
    ctx.lineWidth = 3;

    for (const line of base.labelLines) {
      if (zoom < minZoom[line.cls]) continue;
      const [minX, minY, maxX, maxY] = line.bbox;
      if (maxX < view[0].x || minX > view[1].x || maxY < view[0].y || minY > view[1].y) continue;
      const prominent = line.cls === "highway" || line.cls === "major";
      const size = prominent ? 11 : 10;
      ctx.font = `${prominent ? 600 : 500} ${size}px ${this.fontSans}`;
      const textWidth = ctx.measureText(line.name).width;
      const pts = line.pts;

      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = this.screenX(pts[i]);
        const ay = this.screenY(pts[i + 1]);
        const bx = this.screenX(pts[i + 2]);
        const by = this.screenY(pts[i + 3]);
        const length = Math.hypot(bx - ax, by - ay);
        if (length < textWidth + 28) continue;
        // Anchors are fixed along the segment, so labels stay put while panning.
        const count = Math.max(1, Math.floor(length / 560));
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count;
          const mx = ax + (bx - ax) * t;
          const my = ay + (by - ay) * t;
          if (mx < -40 || my < -40 || mx > width + 40 || my > height + 40) continue;
          let angle = Math.atan2(by - ay, bx - ax);
          if (angle > Math.PI / 2) angle -= Math.PI;
          else if (angle < -Math.PI / 2) angle += Math.PI;
          const halfW = (Math.abs(Math.cos(angle)) * textWidth + Math.abs(Math.sin(angle)) * size) / 2 + 4;
          const halfH = (Math.abs(Math.sin(angle)) * textWidth + Math.abs(Math.cos(angle)) * size) / 2 + 4;
          const box: [number, number, number, number] = [mx - halfW, my - halfH, mx + halfW, my + halfH];
          if (this.collides(placed, box)) continue;
          placed.push(box);
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(angle);
          ctx.strokeText(line.name, 0, 0);
          ctx.fillStyle = prominent ? palette.streetLabel : palette.streetLabelMinor;
          ctx.fillText(line.name, 0, 0);
          ctx.restore();
        }
      }
    }
  }

  private drawWaterLabels() {
    const { zoom, palette } = this;
    const ctx = this.labelCtx;
    if (zoom > 14.5) return;
    ctx.font = `italic 500 11px ${this.fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "2px";
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette.waterHalo;
    ctx.fillStyle = palette.waterLabel;
    for (const label of WATER_LABELS) {
      const text = label.text.toUpperCase();
      const sx = this.screenX(toLocalX(label.lng));
      const sy = this.screenY(toLocalY(label.lat));
      ctx.strokeText(text, sx, sy);
      ctx.fillText(text, sx, sy);
    }
    ctx.letterSpacing = "0px";
  }

  /** Unverified leads: hollow, dashed and dim — visibly a different class from verified beacons. */
  private drawLeads() {
    const { zoom, width, height, palette } = this;
    const ctx = this.labelCtx;
    if (this.leads.length === 0) return;
    const dots = new Path2D();
    const rings = new Path2D();
    const centers = new Path2D();
    const radius = zoom < 13 ? 1.9 : zoom < 14.4 ? 3.2 : zoom < 16 ? 5.5 : 7;
    let hovered: { sx: number; sy: number } | null = null;
    const labels: Array<{ sx: number; sy: number; name: string }> = [];

    for (const point of this.leads) {
      if (point.lead.id === this.selectedLeadId) continue;
      const sx = this.screenX(point.x);
      const sy = this.screenY(point.y);
      if (sx < -12 || sy < -12 || sx > width + 12 || sy > height + 12) continue;
      if (point.lead.id === this.hoveredLeadId) hovered = { sx, sy };
      if (zoom < 13) {
        dots.moveTo(sx + radius, sy);
        dots.arc(sx, sy, radius, 0, Math.PI * 2);
        continue;
      }
      rings.moveTo(sx + radius, sy);
      rings.arc(sx, sy, radius, 0, Math.PI * 2);
      if (zoom >= 14.4) {
        centers.moveTo(sx + 1.3, sy);
        centers.arc(sx, sy, 1.3, 0, Math.PI * 2);
      }
      if (zoom >= 16.2) labels.push({ sx, sy, name: point.lead.name });
    }

    const mark = `rgba(${palette.leadRgb}, 0.9)`;
    ctx.fillStyle = mark;
    ctx.fill(dots);
    ctx.fillStyle = palette.leadFill;
    ctx.fill(rings);
    ctx.lineWidth = zoom < 14.4 ? 1 : 1.4;
    ctx.strokeStyle = mark;
    if (zoom >= 14.4) ctx.setLineDash([3.2, 2.6]);
    ctx.stroke(rings);
    ctx.setLineDash([]);
    ctx.fillStyle = mark;
    ctx.fill(centers);

    if (labels.length > 0) {
      ctx.font = `500 10px ${this.fontSans}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.landHalo;
      ctx.fillStyle = palette.leadLabel;
      for (const label of labels) {
        ctx.strokeText(label.name, label.sx + radius + 5, label.sy);
        ctx.fillText(label.name, label.sx + radius + 5, label.sy);
      }
    }

    if (hovered) {
      ctx.beginPath();
      ctx.arc(hovered.sx, hovered.sy, Math.max(radius + 3, 7), 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.leadHover;
      ctx.setLineDash([3.2, 2.6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
