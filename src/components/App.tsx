"use client";

import {
  APILoadingStatus,
  APIProvider,
  useApiLoadingStatus,
} from "@vis.gl/react-google-maps";
import { Plus, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { useCandidates } from "@/hooks/useCandidates";
import { useMediaQuery, useMounted, useSafeAreaBottom } from "@/hooks/useMediaQuery";
import { useNow } from "@/hooks/useNow";
import { usePins } from "@/hooks/usePins";
import { excludeVerified, type Candidate, type CandidateCategory } from "@/lib/candidates";
import {
  filterLeads,
  filterPins,
  flavorCounts,
  scopePins,
  sortLeads,
  sortPins,
  type Filters,
  type QuickFilter,
} from "@/lib/filters";
import { applyFlavorTheme, FLAVORS, hasFlavor, NEUTRAL_THEME, type FlavorTheme } from "@/lib/flavors";
import {
  contains,
  FEATURED_NEIGHBORHOODS,
  isInSanFrancisco,
  type Neighborhood,
} from "@/lib/neighborhoods";
import { buildPriceIndex } from "@/lib/pricing";
import type { LatLng, NewPin, Pin, VerifyInput } from "@/lib/types";
import { cx } from "@/lib/utils";
import { AddPinSheet, type SheetMode } from "./AddPinSheet";
import { BottomSheet, type Snap } from "./BottomSheet";
import { FilterBar } from "./FilterBar";
import { FlavorDock } from "./FlavorDock";
import { MapControls, MapLegend } from "./MapControls";
import { GoogleMapView } from "./map/GoogleMapView";
import { SFMap } from "./map/SFMap";
import type { MapHandle } from "./map/types";
import type { DraftPlace } from "./PlaceSearch";
import { PriceIndex } from "./PriceIndex";
import { SearchBox } from "./SearchBox";
import { StoreDetail } from "./StoreDetail";
import { StoreList, type ListTab } from "./StoreList";
import { Toasts, useToasts } from "./Toasts";
import { LeadGlyph } from "./ui";

const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
const FLAVOR_NAMES = FLAVORS.map((f) => f.name);

const PANEL_WIDTH = 400;
const SHEET_WIDTH = 420;
const GUTTER = 16;
/** Sheet height when collapsed: summary plus flavor dock, or a store's title. */
const MOBILE_PEEK_BROWSE = 212;
const PLACING_MIN_ZOOM = 15.5;
const MOBILE_PEEK_DETAIL = 152;

export const SAMPLE_NOTICE = "Sample Preview Data (connect Postgres for live sightings)";

/**
 * Entry point. Uses Google Maps when a key is configured and it loads;
 * otherwise the built-in San Francisco map. Everything else is identical.
 */
export function App() {
  const mounted = useMounted();
  if (!mounted) return <Splash />;
  if (!GOOGLE_MAPS_KEY) return <Workspace google={false} />;
  return (
    <APIProvider apiKey={GOOGLE_MAPS_KEY}>
      <GoogleGate />
    </APIProvider>
  );
}

function GoogleGate() {
  const status = useApiLoadingStatus();
  const failed = status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED;
  return <Workspace google={!failed} />;
}

function Splash() {
  return (
    <div className="grid h-dvh place-items-center bg-paper">
      <div className="flex flex-col items-center gap-4">
        <BrandMark />
        <div className="label pulse-soft">Loading San Francisco</div>
      </div>
    </div>
  );
}

function BrandMark({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      className="puck"
      data-size={size}
      style={{ "--puck": "var(--accent)" } as CSSProperties}
      aria-hidden
    >
      <span>
        <Zap size={size === "sm" ? 15 : 19} fill="currentColor" strokeWidth={0} />
      </span>
    </span>
  );
}

function subscribeToResize(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

function useViewportHeight(): number {
  return useSyncExternalStore(
    subscribeToResize,
    () => window.innerHeight,
    () => 800
  );
}

function Workspace({ google }: { google: boolean }) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const viewportHeight = useViewportHeight();
  const safeBottom = useSafeAreaBottom();
  const now = useNow();
  const mapRef = useRef<MapHandle>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const { toasts, push } = useToasts();

  const { pins, mode, state: pinsState, reload, add, update, verify, remove } = usePins();
  const candidates = useCandidates();
  const preview = mode === "sample";

  const [flavor, setFlavor] = useState<FlavorTheme | null>(null);
  const [band, setBand] = useState<number | null>(null);
  const [hood, setHood] = useState<Neighborhood | null>(null);
  const [quick, setQuick] = useState<QuickFilter | null>(null);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  /** Stand-in for "here" when no location is shared: the map centre. */
  const [anchor, setAnchor] = useState<LatLng | null>(null);

  const [showLeads, setShowLeads] = useState(true);
  const [category, setCategory] = useState<CandidateCategory | null>(null);
  const [tab, setTab] = useState<ListTab>("verified");

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("store")
  );
  const [snap, setSnap] = useState<Snap>(selectedId ? "half" : "peek");

  const [sheet, setSheet] = useState<SheetMode | null>(null);
  const [sheetKey, setSheetKey] = useState(0);
  const [place, setPlace] = useState<DraftPlace | null>(null);
  const [placing, setPlacing] = useState(false);

  // ── Derived data ───────────────────────────────────────────────────────────

  const filters = useMemo<Filters>(
    () => ({ flavor: flavor?.name ?? null, band, hood, inStockOnly, quick }),
    [flavor, band, hood, inStockOnly, quick]
  );
  const origin = userLocation ?? anchor;

  const scoped = useMemo(() => scopePins(pins, filters), [pins, filters]);
  const priceIndex = useMemo(() => buildPriceIndex(scoped), [scoped]);
  const visiblePins = useMemo(
    () => sortPins(filterPins(pins, filters, origin), quick, origin),
    [pins, filters, origin, quick]
  );
  const bestPinId = quick === "best_price" ? (visiblePins[0]?.id ?? null) : null;

  const hoodPins = useMemo(() => scopePins(pins, { flavor: null, hood }), [pins, hood]);
  const counts = useMemo(() => flavorCounts(hoodPins, FLAVOR_NAMES), [hoodPins]);

  const pills = useMemo(
    () =>
      FEATURED_NEIGHBORHOODS.map((h) => ({
        hood: h,
        count: pins.filter(
          (p) => contains(h, p.lat, p.lng) && (!flavor || hasFlavor(p.flavors, flavor.name))
        ).length,
      })),
    [pins, flavor]
  );

  // A store never appears in both tiers: verified sightings hide their lead.
  const leads = useMemo(
    () => excludeVerified(candidates.candidates, pins),
    [candidates.candidates, pins]
  );
  const visibleLeads = useMemo(
    () => sortLeads(filterLeads(leads, hood, category), userLocation),
    [leads, hood, category, userLocation]
  );
  const mapLeads = useMemo(() => (showLeads ? visibleLeads : []), [showLeads, visibleLeads]);

  const selectedPin = selectedId ? (pins.find((p) => p.id === selectedId) ?? null) : null;
  const activeLeadId = sheet?.kind === "lead" ? sheet.lead.id : null;
  const filtersActive =
    flavor !== null || band !== null || hood !== null || inStockOnly || quick !== null;

  // ── Layout ─────────────────────────────────────────────────────────────────

  // On a phone the flavor dock lives in the sheet, within reach of a thumb.
  const browsing = selectedPin === null;
  const sheetHeights = useMemo<Record<Snap, number>>(
    () => ({
      peek: (browsing ? MOBILE_PEEK_BROWSE : MOBILE_PEEK_DETAIL) + safeBottom,
      half: Math.round(viewportHeight * 0.58),
      full: viewportHeight - 70,
    }),
    [viewportHeight, browsing, safeBottom]
  );
  const mobileTop = preview ? 112 : 76;
  const sheetOpen = sheet !== null && !placing;
  const rightInset = desktop && sheetOpen ? SHEET_WIDTH + GUTTER * 2 : GUTTER;
  const mobileBottom = placing ? 96 : sheetHeights[snap === "full" ? "half" : snap];

  const padding = useMemo(
    () =>
      desktop
        ? { top: 24, left: PANEL_WIDTH + GUTTER * 2, right: rightInset + 56, bottom: 132 }
        : { top: placing ? 80 : mobileTop, left: 0, right: 0, bottom: mobileBottom },
    [desktop, rightInset, placing, mobileTop, mobileBottom]
  );
  const draft = sheet?.kind === "new" && !placing ? place : null;
  const attributionInset = desktop
    ? { left: PANEL_WIDTH + GUTTER * 2 + 4, bottom: 6 }
    : { left: 12, bottom: mobileBottom + 60 };

  // ── Effects ────────────────────────────────────────────────────────────────

  useEffect(() => {
    applyFlavorTheme(flavor ?? NEUTRAL_THEME);
  }, [flavor]);

  useEffect(() => {
    panelScrollRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  // Keep a shareable ?store= link in the address bar.
  useEffect(() => {
    if (pinsState !== "ready") return;
    const url = new URL(window.location.href);
    if (selectedPin && !selectedPin.pending) url.searchParams.set("store", selectedPin.id);
    else url.searchParams.delete("store");
    window.history.replaceState(null, "", url);
  }, [pinsState, selectedPin]);

  // Opened from a shared link: bring that store into view once it has loaded.
  const deepLinked = useRef(selectedId === null);
  useEffect(() => {
    if (deepLinked.current || pinsState !== "ready") return;
    deepLinked.current = true;
    if (selectedPin) mapRef.current?.flyTo(selectedPin, 15.6);
  }, [pinsState, selectedPin]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const flyTo = useCallback((point: LatLng, minZoom: number) => {
    const map = mapRef.current;
    map?.flyTo({ lat: point.lat, lng: point.lng }, Math.max(map.getZoom(), minZoom));
  }, []);

  const closeSheet = useCallback(() => {
    setSheet(null);
    setPlacing(false);
    setPlace(null);
  }, []);

  const openSheet = useCallback((next: SheetMode, at: DraftPlace | null = null) => {
    setSheet(next);
    setSheetKey((k) => k + 1);
    setPlace(at);
    setPlacing(false);
  }, []);

  const changePlace = useCallback(
    (next: DraftPlace | null) => {
      setPlace(next);
      if (next) flyTo(next, 15.5);
    },
    [flyTo]
  );

  const startPlacing = useCallback(() => {
    setPlacing(true);
    // A marker set from a citywide view could land blocks away from the store.
    const start = place ?? mapRef.current?.getCenter();
    if (start) flyTo(start, PLACING_MIN_ZOOM);
  }, [place, flyTo]);

  const selectPin = useCallback(
    (pin: Pin) => {
      setSelectedId(pin.id);
      setTab("verified");
      setSnap("half");
      flyTo(pin, 15.2);
    },
    [flyTo]
  );

  const selectPinById = useCallback(
    (id: string) => {
      const pin = pins.find((p) => p.id === id);
      if (pin) selectPin(pin);
    },
    [pins, selectPin]
  );

  const openLead = useCallback(
    (lead: Candidate) => {
      setSelectedId(null);
      openSheet({ kind: "lead", lead });
      flyTo(lead, 16);
    },
    [openSheet, flyTo]
  );

  const openLeadById = useCallback(
    (id: string) => {
      const lead = leads.find((l) => l.id === id);
      if (lead) openLead(lead);
    },
    [leads, openLead]
  );

  const clearFilters = useCallback(() => {
    setFlavor(null);
    setBand(null);
    setHood(null);
    setInStockOnly(false);
    setQuick(null);
  }, []);

  const changeHood = useCallback((next: Neighborhood | null) => {
    setHood(next);
    if (next) mapRef.current?.fitBounds(next.bbox, 15.6);
    else mapRef.current?.reset();
  }, []);

  const changeQuick = (next: QuickFilter | null) => {
    setQuick(next);
    if (next !== "best_price") return;
    const here = userLocation ?? mapRef.current?.getCenter() ?? null;
    setAnchor(here);
    const best = sortPins(filterPins(pins, { ...filters, quick: next }, here), next, here)[0];
    if (best) flyTo(best, 14.8);
  };

  const locate = () => {
    if (!navigator.geolocation) {
      push("Location isn't available in this browser", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setUserLocation(point);
        if (isInSanFrancisco(point.lat, point.lng)) mapRef.current?.flyTo(point, 15);
        else push("You're outside San Francisco, so the map stays on the city");
      },
      () => push("Couldn't get your location", "error"),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const submit = (input: NewPin) => {
    const current = sheet;
    closeSheet();
    if (!current) return;

    if (current.kind === "edit") {
      update(current.pin, input).then(
        () => push("Sighting updated"),
        (error: Error) => push(`Couldn't save: ${error.message}`, "error")
      );
      return;
    }

    const { temp, saved } = add(input);
    // Make sure the new sighting is not hidden by whatever was being filtered.
    if (filterPins([temp], filters, origin).length === 0) clearFilters();
    setSelectedId(temp.id);
    setTab("verified");
    setSnap("half");
    flyTo(temp, 15.6);

    saved.then(
      (pin) => {
        setSelectedId((id) => (id === temp.id ? pin.id : id));
        push(
          preview
            ? "Saved for this preview session only"
            : current.kind === "lead"
              ? "Store verified. Thank you!"
              : "Sighting dropped. Thank you!"
        );
      },
      (error: Error) => {
        setSelectedId((id) => (id === temp.id ? null : id));
        push(`Couldn't save: ${error.message}`, "error");
      }
    );
  };

  const handleVerify = (pin: Pin, input: VerifyInput) => {
    const changed = input.availability !== undefined || input.carries !== undefined;
    verify(pin, input).then(
      () => push(changed ? "Stock updated. Thank you!" : "Confirmed. Thanks for checking!"),
      (error: Error) => push(`Couldn't save: ${error.message}`, "error")
    );
  };

  const handleDelete = (pin: Pin) => {
    setSelectedId(null);
    remove(pin).then(
      () => push("Sighting removed"),
      (error: Error) => push(`Couldn't remove: ${error.message}`, "error")
    );
  };

  const share = async (pin: Pin) => {
    const url = `${window.location.origin}${window.location.pathname}?store=${pin.id}`;
    try {
      if (navigator.share && !desktop) {
        await navigator.share({ title: pin.name, text: `${pin.name} on Zap`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      push("Link copied");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        push("Couldn't share this store", "error");
      }
    }
  };

  const confirmPlacement = () => {
    const center = mapRef.current?.getCenter();
    if (center) setPlace({ lat: center.lat, lng: center.lng, address: place?.address ?? null });
    setPlacing(false);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (placing) setPlacing(false);
      else if (sheet) closeSheet();
      else if (selectedId) setSelectedId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [placing, sheet, selectedId, closeSheet]);

  // ── Pieces shared by both layouts ──────────────────────────────────────────

  const MapView = google ? GoogleMapView : SFMap;
  const scope = [hood?.short ?? "All SF", flavor?.name].filter(Boolean).join(" · ");

  const search = (
    <SearchBox
      pins={pins}
      leads={leads}
      onPickHood={changeHood}
      onPickFlavor={setFlavor}
      onPickPin={selectPin}
      onPickLead={openLead}
      placeholder={desktop ? undefined : "Search stores, neighborhoods"}
      className="min-w-0 flex-1"
    />
  );

  const dock = (
    <FlavorDock
      active={flavor}
      counts={counts}
      total={hoodPins.length}
      onChange={setFlavor}
      className="pointer-events-auto max-w-full"
    />
  );

  const browse = (
    <div className="flex flex-col gap-3.5">
      {desktop && (
        <PriceIndex
          index={priceIndex}
          scope={scope}
          sample={preview}
          band={band}
          onBandChange={setBand}
        />
      )}
      <FilterBar
        quick={quick}
        inStockOnly={inStockOnly}
        nearLabel={userLocation ? "you" : "the map centre"}
        hood={hood}
        pills={pills}
        onQuickChange={changeQuick}
        onInStockOnlyChange={setInStockOnly}
        onHoodChange={changeHood}
      />
      {!desktop && (
        <PriceIndex
          variant="bands"
          index={priceIndex}
          scope={scope}
          sample={preview}
          band={band}
          onBandChange={setBand}
        />
      )}
      <StoreList
        tab={tab}
        onTabChange={setTab}
        pins={visiblePins}
        pinsState={pinsState}
        hasAnyPins={pins.length > 0}
        bestPinId={bestPinId}
        selectedPinId={selectedId}
        onSelectPin={selectPin}
        onClearFilters={clearFilters}
        onReloadPins={reload}
        leads={visibleLeads}
        leadsState={candidates.state}
        leadSources={candidates.sources}
        showLeads={showLeads}
        category={category}
        onShowLeadsChange={setShowLeads}
        onCategoryChange={setCategory}
        onSelectLead={openLead}
        onRetryLeads={candidates.retry}
        userLocation={userLocation}
        now={now}
      />
      {filtersActive && tab === "verified" && visiblePins.length > 0 && (
        <button type="button" className="btn btn-ghost btn-sm self-center" onClick={clearFilters}>
          Clear all filters
        </button>
      )}
    </div>
  );

  const detail = selectedPin && (
    <StoreDetail
      key={selectedPin.id}
      pin={selectedPin}
      best={selectedPin.id === bestPinId}
      userLocation={userLocation}
      now={now}
      onClose={() => setSelectedId(null)}
      onVerify={handleVerify}
      onEdit={(pin) =>
        openSheet({ kind: "edit", pin }, { lat: pin.lat, lng: pin.lng, address: pin.address })
      }
      onDelete={handleDelete}
      onShare={share}
    />
  );

  const content = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={selectedPin ? "detail" : "browse"}
        initial={{ opacity: 0, x: selectedPin ? 16 : -16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: selectedPin ? 16 : -16 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        {detail || browse}
      </motion.div>
    </AnimatePresence>
  );

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-paper">
      <MapView
        ref={mapRef}
        pins={visiblePins}
        leads={mapLeads}
        selectedPinId={selectedId}
        activeLeadId={activeLeadId}
        bestPinId={bestPinId}
        flavorActive={flavor !== null}
        highlightHoodId={hood?.id ?? null}
        userLocation={userLocation}
        draft={draft}
        padding={padding}
        attributionInset={attributionInset}
        placing={placing}
        accent={(flavor ?? NEUTRAL_THEME).color}
        now={now}
        onSelectPin={selectPinById}
        onSelectLead={openLeadById}
        onBackgroundClick={() => setSelectedId(null)}
      />

      {desktop ? (
        <>
          <aside
            className="porcelain absolute top-4 bottom-4 left-4 z-10 flex flex-col overflow-hidden rounded-[28px]"
            style={{ width: PANEL_WIDTH }}
          >
            <header className="ambient flex-none px-4 pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <BrandMark size="sm" />
                  <div>
                    <div className="display text-[27px] text-ink">Zap</div>
                    <div className="label mt-1">San Francisco pouch finder</div>
                  </div>
                </div>
                <DataModeTag preview={preview} loading={mode === null} count={pins.length} />
              </div>
              {preview && <SampleBanner className="mt-3" />}
              <div className="mt-3 flex">{search}</div>
            </header>
            <div
              ref={panelScrollRef}
              className="thin-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-5"
            >
              {content}
            </div>
          </aside>

          {!placing && (
            <>
              <div className="absolute top-4 z-10" style={{ left: PANEL_WIDTH + GUTTER * 2 }}>
                <MapLegend
                  verified={visiblePins.length}
                  unverified={candidates.state === "ready" ? visibleLeads.length : null}
                  showLeads={showLeads}
                  onShowLeadsChange={setShowLeads}
                />
              </div>
              <div
                className="absolute top-4 z-10 flex flex-col items-end gap-3 transition-[right] duration-500 ease-out"
                style={{ right: rightInset }}
              >
                {!sheet && (
                  <button
                    type="button"
                    className="btn btn-accent h-12 !rounded-2xl pr-5 pl-4"
                    onClick={() => openSheet({ kind: "new" })}
                  >
                    <Plus size={18} strokeWidth={2.6} />
                    Drop a sighting
                  </button>
                )}
                <MapControls
                  showZoom
                  located={userLocation !== null}
                  onZoom={(delta) => mapRef.current?.zoomBy(delta)}
                  onLocate={locate}
                  onReset={() => mapRef.current?.reset()}
                />
              </div>
              <div
                className="pointer-events-none absolute bottom-4 z-10 flex justify-center transition-[right] duration-500 ease-out"
                style={{ left: PANEL_WIDTH + GUTTER * 2, right: rightInset }}
              >
                {dock}
              </div>
            </>
          )}
        </>
      ) : (
        !placing && (
          <>
            <div className="safe-top pointer-events-none absolute inset-x-0 top-0 z-10 px-3">
              <div className="pointer-events-auto mt-2.5 flex items-center gap-2.5">
                <BrandMark size="sm" />
                {search}
              </div>
              {preview && (
                <div
                  className={cx(
                    "mt-2 flex justify-center transition-opacity duration-200",
                    snap === "full" && "opacity-0"
                  )}
                >
                  <SampleBanner compact />
                </div>
              )}
            </div>

            <BottomSheet
              snap={snap}
              onSnapChange={setSnap}
              heights={sheetHeights}
              scrollKey={selectedId ?? "browse"}
              pinned={browsing ? dock : null}
              header={
                selectedPin ? null : (
                  <PriceIndex
                    variant="compact"
                    index={priceIndex}
                    scope={scope}
                    sample={preview}
                    band={band}
                    onBandChange={setBand}
                  />
                )
              }
              floating={
                <div className="flex items-end justify-between px-3 pb-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showLeads}
                    onClick={() => setShowLeads(!showLeads)}
                    className={cx(
                      "aluminum flex h-10 items-center gap-2 rounded-full pr-3.5 pl-2.5 text-[12.5px] font-medium transition-opacity",
                      showLeads ? "text-ink" : "text-ink-3"
                    )}
                  >
                    <LeadGlyph className={cx(!showLeads && "opacity-40")} />
                    {showLeads ? "Needs check: on" : "Needs check: off"}
                  </button>
                  <div className="flex flex-col items-end gap-2.5">
                    {snap === "peek" && (
                      <MapControls
                        showZoom={false}
                        located={userLocation !== null}
                        onZoom={(delta) => mapRef.current?.zoomBy(delta)}
                        onLocate={locate}
                        onReset={() => mapRef.current?.reset()}
                      />
                    )}
                    <button
                      type="button"
                      className="btn btn-accent h-[52px] !rounded-full pr-5 pl-4 !text-[15px]"
                      onClick={() => openSheet({ kind: "new" })}
                    >
                      <Plus size={19} strokeWidth={2.6} />
                      Drop a sighting
                    </button>
                  </div>
                </div>
              }
            >
              {content}
            </BottomSheet>
          </>
        )
      )}

      {placing && (
        <PlacingBar
          desktop={desktop}
          left={desktop ? PANEL_WIDTH + GUTTER * 2 : 0}
          onCancel={() => setPlacing(false)}
          onConfirm={confirmPlacement}
        />
      )}

      <AnimatePresence>
        {sheet && (
          <AddPinSheet
            key={sheetKey}
            mode={sheet}
            place={place}
            onPlaceChange={changePlace}
            leads={leads}
            hasGoogle={google}
            desktop={desktop}
            hidden={placing}
            preview={preview}
            onPlaceOnMap={startPlacing}
            onPickLead={openLead}
            onSubmit={submit}
            onClose={closeSheet}
          />
        )}
      </AnimatePresence>

      <Toasts
        toasts={toasts}
        left={desktop ? PANEL_WIDTH + GUTTER * 2 : 0}
        top={desktop ? 72 : 14}
      />
    </main>
  );
}

function DataModeTag({
  preview,
  loading,
  count,
}: {
  preview: boolean;
  loading: boolean;
  count: number;
}) {
  if (loading || preview) return null;
  return (
    <span className="label inline-flex items-center gap-1.5 !text-ink-2">
      <span className="h-1.5 w-1.5 rounded-full bg-in-stock" />
      Live · {count.toLocaleString()}
    </span>
  );
}

/** Shown whenever sightings are sample data, so they never pass for live stock. */
function SampleBanner({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <div
      role="status"
      className={cx(
        "badge badge-sample !h-auto justify-center text-center !normal-case !tracking-normal",
        compact ? "!rounded-full !px-3 !py-1 !text-[10.5px]" : "w-full !rounded-xl !px-3 !py-2 !text-[11.5px]",
        className
      )}
    >
      {SAMPLE_NOTICE}
    </div>
  );
}

function PlacingBar({
  desktop,
  left,
  onCancel,
  onConfirm,
}: {
  desktop: boolean;
  left: number;
  onCancel(): void;
  onConfirm(): void;
}) {
  return (
    <>
      <div
        className="safe-top pointer-events-none absolute right-0 top-0 z-30 flex justify-center px-4"
        style={{ left }}
      >
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="porcelain mt-4 rounded-full px-4 py-2.5 text-[13px] font-medium text-ink"
        >
          Move the map until the marker sits on the store
        </motion.div>
      </div>
      <div
        className="safe-bottom pointer-events-none absolute right-0 bottom-0 z-30 flex justify-center px-4"
        style={{ left }}
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className={cx(
            "porcelain pointer-events-auto mb-5 flex gap-2 rounded-[22px] p-2",
            !desktop && "w-full"
          )}
        >
          <button type="button" className="btn btn-plain flex-1 px-5" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-accent flex-[2] px-6" onClick={onConfirm}>
            Set location here
          </button>
        </motion.div>
      </div>
    </>
  );
}
