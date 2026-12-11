"use client";

import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { LatLng } from "@/lib/types";
import { Beacon, Blip } from "./markers";
import { MarkerRegistry, RadarEngine, type BasemapData } from "./radar-engine";
import type { MapLayerProps } from "./types";

function Anchor({
  id,
  lat,
  lng,
  registry,
  zIndex,
  interactive = true,
  children,
}: {
  id: string;
  lat: number;
  lng: number;
  registry: MarkerRegistry;
  zIndex: number;
  interactive?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    registry.set(id, el, lat, lng);
    return () => registry.delete(id);
  }, [id, lat, lng, registry]);

  // `display` is owned by the engine after mount; React never rewrites it because the value here is constant.
  return (
    <div
      ref={ref}
      className="marker-anchor"
      data-marker={interactive ? "" : undefined}
      style={{ zIndex, display: "none", pointerEvents: interactive ? undefined : "none" }}
    >
      {children}
    </div>
  );
}

export default function RadarMap({
  pins,
  leads,
  selection,
  onSelectPin,
  onSelectLead,
  onClearSelection,
  userLocation,
  placing,
  onPlace,
  draft,
  padding,
  focusHood,
  accent,
  handleRef,
}: MapLayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RadarEngine | null>(null);
  const [registry] = useState(() => new MarkerRegistry());
  const [dragging, setDragging] = useState(false);
  const [basemapFailed, setBasemapFailed] = useState(false);

  const handleMapClick = useEffectEvent((point: LatLng) => {
    if (placing) onPlace(point);
    else onClearSelection();
  });

  const handleLeadClick = useEffectEvent((id: string) => {
    if (placing) {
      const lead = leads.find((candidate) => candidate.id === id);
      if (lead) onPlace({ lat: lead.lat, lng: lead.lng });
      return;
    }
    onSelectLead(id);
  });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const engine = new RadarEngine(container, canvas, registry, {
      onMapClick: (point) => handleMapClick(point),
      onLeadClick: (id) => handleLeadClick(id),
      onDraggingChange: setDragging,
    });
    engineRef.current = engine;

    const controller = new AbortController();
    fetch("/data/sf-basemap.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`basemap ${response.status}`);
        return response.json() as Promise<BasemapData>;
      })
      .then((data) => engine.setBasemap(data))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error("Could not load the SF basemap", error);
          setBasemapFailed(true);
        }
      });

    return () => {
      controller.abort();
      engine.destroy();
      engineRef.current = null;
    };
  }, [registry]);

  const selectedLeadId = selection?.kind === "lead" ? selection.id : null;
  const selectedPinId = selection?.kind === "pin" ? selection.id : null;

  useEffect(() => {
    engineRef.current?.setLeads(leads, selectedLeadId);
  }, [leads, selectedLeadId]);

  useEffect(() => {
    engineRef.current?.setFocusHood(focusHood);
  }, [focusHood]);

  useEffect(() => {
    engineRef.current?.setAccent(accent);
  }, [accent]);

  const { top, right, bottom, left } = padding;
  useEffect(() => {
    engineRef.current?.setPadding({ top, right, bottom, left });
  }, [top, right, bottom, left]);

  useImperativeHandle(
    handleRef,
    () => ({
      flyTo: (target, zoom) => engineRef.current?.flyTo(target, zoom),
      panTo: (target) => engineRef.current?.panTo(target),
      zoomBy: (delta) => engineRef.current?.zoomBy(delta),
      resetView: () => engineRef.current?.resetView(),
    }),
    []
  );

  const selectedLead = selectedLeadId ? leads.find((lead) => lead.id === selectedLeadId) : undefined;

  return (
    <div
      ref={containerRef}
      className="radar-map"
      data-dragging={dragging}
      data-placing={placing}
      tabIndex={0}
      role="application"
      aria-label="Map of San Francisco. Drag to pan, scroll or pinch to zoom, arrow keys to move."
    >
      <canvas ref={canvasRef} />

      {pins.map((view) => {
        const selected = view.pin.id === selectedPinId;
        return (
          <Anchor
            key={view.pin.id}
            id={`pin:${view.pin.id}`}
            lat={view.pin.lat}
            lng={view.pin.lng}
            registry={registry}
            zIndex={selected ? 30 : view.matchesFlavor ? 12 : view.fresh ? 11 : 10}
            interactive={!placing}
          >
            <Beacon view={view} selected={selected} onClick={() => onSelectPin(view.pin.id)} />
            {selected && <span className="marker-label">{view.pin.name}</span>}
          </Anchor>
        );
      })}

      {selectedLead && (
        <Anchor
          id={`lead:${selectedLead.id}`}
          lat={selectedLead.lat}
          lng={selectedLead.lng}
          registry={registry}
          zIndex={29}
          interactive={false}
        >
          <Blip name={selectedLead.name} selected />
          <span className="marker-label">{selectedLead.name}</span>
        </Anchor>
      )}

      {userLocation && (
        <Anchor
          id="user"
          lat={userLocation.lat}
          lng={userLocation.lng}
          registry={registry}
          zIndex={20}
          interactive={false}
        >
          <span className="user-dot" />
        </Anchor>
      )}

      {draft && (
        <Anchor
          id="draft"
          lat={draft.lat}
          lng={draft.lng}
          registry={registry}
          zIndex={40}
          interactive={false}
        >
          <span className="draft-pin" />
        </Anchor>
      )}

      {basemapFailed && (
        <p className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1.5 text-xs text-ink-dim">
          Street layer failed to load — pins still work.
        </p>
      )}
    </div>
  );
}
