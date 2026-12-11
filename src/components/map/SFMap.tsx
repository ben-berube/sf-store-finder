"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import { UNVERIFIED_LABEL } from "@/lib/candidates";
import { SF_CENTER, toBaseX, toBaseY } from "@/lib/geo";
import { MapEngine, type ViewState } from "./engine";
import { PinMarker } from "./PinMarker";
import { zoomTier, type MapViewProps } from "./types";

interface Hover {
  id: string;
  x: number;
  y: number;
}

const OFFSCREEN = 80;

/**
 * The built-in San Francisco map: real coastline, neighborhoods, parks and
 * streets drawn on canvas, with verified sightings as HTML markers on top.
 * Used whenever no Google Maps key is configured.
 */
export function SFMap({
  ref,
  pins,
  leads,
  selectedPinId,
  activeLeadId,
  bestPinId,
  flavorActive,
  highlightHoodId,
  userLocation,
  draft,
  padding,
  attributionInset,
  placing,
  accent,
  now,
  onSelectPin,
  onSelectLead,
  onBackgroundClick,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const anchors = useRef(new Map<string, HTMLDivElement>());
  const points = useRef<Array<{ id: string; bx: number; by: number }>>([]);
  const view = useRef<ViewState | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const positionMarkers = () => {
    const v = view.current;
    if (!v) return;
    for (const point of points.current) {
      const el = anchors.current.get(point.id);
      if (!el) continue;
      const x = (point.bx - v.cx) * v.scale + v.width / 2;
      const y = (point.by - v.cy) * v.scale + v.height / 2;
      const visible =
        x > -OFFSCREEN && y > -OFFSCREEN && x < v.width + OFFSCREEN && y < v.height + OFFSCREEN;
      el.style.display = visible ? "" : "none";
      if (visible) el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  };

  const handleFrame = useEffectEvent((next: ViewState) => {
    view.current = next;
    const layer = layerRef.current;
    const tier = zoomTier(next.zoom);
    if (layer && layer.dataset.tier !== tier) layer.dataset.tier = tier;
    positionMarkers();
  });
  const handleLeadClick = useEffectEvent((id: string) => onSelectLead(id));
  const handleBackground = useEffectEvent(() => onBackgroundClick());
  const handleLeadHover = useEffectEvent((id: string | null, x: number, y: number) => {
    setHover(id ? { id, x, y } : null);
  });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const engine = new MapEngine(container, canvas, {
      onFrame: (v) => handleFrame(v),
      onLeadClick: (id) => handleLeadClick(id),
      onLeadHover: (id, x, y) => handleLeadHover(id, x, y),
      onBackgroundClick: () => handleBackground(),
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (point, zoom) => engineRef.current?.flyTo(point, zoom),
      fitBounds: (bbox, maxZoom) => engineRef.current?.fitBounds(bbox, maxZoom),
      getCenter: () => engineRef.current?.getCenter() ?? SF_CENTER,
      getZoom: () => engineRef.current?.getZoom() ?? 12,
      zoomBy: (delta) => engineRef.current?.zoomBy(delta),
      reset: () => engineRef.current?.reset(),
    }),
    []
  );

  useEffect(() => {
    points.current = pins.map((p) => ({ id: p.id, bx: toBaseX(p.lng), by: toBaseY(p.lat) }));
    positionMarkers();
  }, [pins]);

  useEffect(() => {
    engineRef.current?.setLeads(leads);
  }, [leads]);

  useEffect(() => {
    engineRef.current?.setActiveLead(activeLeadId);
  }, [activeLeadId]);

  useEffect(() => {
    engineRef.current?.setHighlight(highlightHoodId);
  }, [highlightHoodId]);

  useEffect(() => {
    engineRef.current?.setUserLocation(userLocation);
  }, [userLocation]);

  useEffect(() => {
    engineRef.current?.setDraft(draft);
  }, [draft]);

  useEffect(() => {
    engineRef.current?.setAccent(accent);
  }, [accent]);

  const { top, right, bottom, left } = padding;
  useEffect(() => {
    engineRef.current?.setPadding({ top, right, bottom, left });
  }, [top, right, bottom, left]);

  const hoveredLead = hover ? leads.find((l) => l.id === hover.id) : undefined;

  return (
    <div
      ref={containerRef}
      className="map-surface absolute inset-0 overflow-hidden outline-none"
      tabIndex={0}
      role="application"
      aria-label="Map of San Francisco. Drag to pan, scroll or pinch to zoom, arrow keys to move."
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div ref={layerRef} className="marker-layer" data-tier="far">
        {pins.map((pin) => (
          <div
            key={pin.id}
            className="marker-anchor"
            style={{ zIndex: pin.id === selectedPinId ? 3 : pin.id === bestPinId ? 2 : undefined }}
            ref={(el) => {
              if (el) anchors.current.set(pin.id, el);
              else anchors.current.delete(pin.id);
            }}
          >
            <PinMarker
              pin={pin}
              selected={pin.id === selectedPinId}
              best={pin.id === bestPinId}
              match={flavorActive}
              now={now}
              onSelect={onSelectPin}
            />
          </div>
        ))}
      </div>

      {hover && hoveredLead && (
        <div
          className="lead-tooltip"
          style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}
        >
          <div className="card absolute bottom-3 left-0 w-max max-w-64 -translate-x-1/2 rounded-xl px-3 py-2 shadow-panel">
            <div className="truncate text-[13px] font-semibold text-ink">{hoveredLead.name}</div>
            <div className="mt-1 badge badge-unverified">{UNVERIFIED_LABEL}</div>
          </div>
        </div>
      )}

      {placing && (
        <div
          className="crosshair"
          style={{
            left: `calc(50% + ${(left - right) / 2}px)`,
            top: `calc(50% + ${(top - bottom) / 2}px)`,
          }}
        />
      )}

      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="absolute z-[1] rounded-md bg-surface/80 px-1.5 py-0.5 text-[10px] text-ink-3 hover:text-ink"
        style={{ left: attributionInset.left, bottom: attributionInset.bottom }}
      >
        © OpenStreetMap contributors · SF Planning
      </a>
    </div>
  );
}
