"use client";

import { APIProvider } from "@vis.gl/react-google-maps";
import {
  ChevronLeft,
  CircleCheck,
  Clock,
  Crosshair,
  DollarSign,
  FilterX,
  FlaskConical,
  LocateFixed,
  Navigation,
  Plus,
  Radar,
  RotateCcw,
  Search,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useCandidates } from "@/hooks/useCandidates";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useMediaQuery, useViewportSize } from "@/hooks/useMediaQuery";
import { useNow } from "@/hooks/useNow";
import { usePersistentState } from "@/hooks/usePersistentState";
import { usePins } from "@/hooks/usePins";
import { useScout } from "@/hooks/useScout";
import { useToasts } from "@/hooks/useToasts";
import { useVisits, type VisitOutcome } from "@/hooks/useVisits";
import { leadSourceSummary } from "@/lib/candidates";
import { FLAVORS, flavorAccent, hasFlavor, parseFlavors, type FlavorTheme } from "@/lib/flavors";
import { normalizeGroupCode } from "@/lib/groups";
import { neighborhoodAt, neighborhoodByName } from "@/lib/neighborhoods";
import {
  sortPinViews,
  toLeadView,
  toPinView,
  type LeadView,
  type PinView,
  type SortMode,
} from "@/lib/pin-view";
import { computePricePulse } from "@/lib/pricing";
import { SAMPLE_DATA_LABEL } from "@/lib/sample-pins";
import { solar } from "@/lib/solar/store";
import { STOCK_META, isNotCarried, stockKey } from "@/lib/status";
import type { CheckInReport, LatLng, NewPin, Pin } from "@/lib/types";
import { cx } from "@/lib/utils";
import { formatMiles } from "@/lib/walks";
import { wrappedWindow } from "@/lib/wrapped";
import AddPinSheet, { EMPTY_DRAFT, type SightingDraft } from "./AddPinSheet";
import SecretSign from "./bird/SecretSign";
import BrowsePanel, { type BrowseTab } from "./BrowsePanel";
import CommandPalette, { type PaletteAction } from "./CommandPalette";
import { Celebration, Toasts } from "./Feedback";
import FlavorVault from "./FlavorVault";
import LeadDetail from "./LeadDetail";
import { Legend, MapControls, ScoutToggle } from "./MapControls";
import MobileDrawer, { drawerHeights, type DrawerSnap } from "./MobileDrawer";
import SolarDial, { SolarModePills } from "./SolarDial";
import StoreDetail from "./StoreDetail";
import GoogleMapView from "./map/GoogleMapView";
import MapBoundary from "./map/MapBoundary";
import RadarMap from "./map/RadarMap";
import type { MapHandle, MapPadding, Selection } from "./map/types";
import ScoutButton from "./ScoutButton";
import ScoutHub, { type HubTab } from "./ScoutHub";
import { Kbd } from "./ui";
import WrappedPlayer from "./WrappedPlayer";

const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

const RAIL_WIDTH = 392;
const DETAIL_WIDTH = 400;
const GUTTER = 16;
const VAULT_HEIGHT = 92;
const MOBILE_HEADER = 192;

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

interface SheetState {
  key: number;
  mode: "new" | "edit";
  initial: SightingDraft;
  pinId?: string;
  allowNoStatus: boolean;
}

interface HubState {
  tab: HubTab;
  groupCode: string | null;
}

function awayText(meters: number): string {
  const feet = meters * 3.281;
  return feet < 1000 ? `${Math.round(feet / 10) * 10} ft` : `${formatMiles(meters / 1609.344)} mi`;
}

export default function ZapApp() {
  const [googleFailed, setGoogleFailed] = useState(false);
  const failGoogle = useCallback(() => setGoogleFailed(true), []);

  // If the key is rejected, fall back to the built-in radar map instead of a grey box.
  useEffect(() => {
    if (!GOOGLE_KEY) return;
    window.gm_authFailure = failGoogle;
    return () => {
      delete window.gm_authFailure;
    };
  }, [failGoogle]);

  if (!GOOGLE_KEY) return <RadarShell googleMaps={false} onMapError={failGoogle} />;
  // The provider stays mounted after a failure so the fallback keeps the open panels and filters.
  return (
    <APIProvider apiKey={GOOGLE_KEY} onError={failGoogle}>
      <RadarShell googleMaps={!googleFailed} onMapError={failGoogle} />
    </APIProvider>
  );
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function RadarShell({
  googleMaps,
  onMapError,
}: {
  googleMaps: boolean;
  onMapError: () => void;
}) {
  const { toasts, notify, dismiss } = useToasts();
  const store = usePins(notify);
  const candidates = useCandidates(store.pins);
  const geo = useGeolocation();
  const visits = useVisits();
  const scout = useScout();
  const meId = scout.status === "ready" ? scout.scout.id : null;
  const now = useNow();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const viewport = useViewportSize();

  const [flavor, setFlavor] = useState<FlavorTheme | null>(null);
  const [pingKey, setPingKey] = useState(0);
  const [sort, setSort] = useState<SortMode>("freshest");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [hood, setHood] = useState<string | null>(null);
  const [scoutOn, setScoutOn] = usePersistentState("zap.scout-radar", true);
  // The drawer is short on a phone, so the pulse starts folded there to keep the list in view.
  const [pulseOpen, setPulseOpen] = usePersistentState("zap.price-pulse", desktop && viewport.height >= 980);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [tab, setTab] = useState<BrowseTab>("sightings");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [draftLocation, setDraftLocation] = useState<LatLng | null>(null);
  const [placing, setPlacing] = useState(false);
  const [snap, setSnap] = useState<DrawerSnap>("peek");
  const [legendOpen, setLegendOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const [hub, setHub] = useState<HubState | null>(null);
  const [wrappedYear, setWrappedYear] = useState<number | null>(null);
  const mapRef = useRef<MapHandle>(null);
  const sheetKey = useRef(0);

  // The solar clock runs for as long as the app is on screen.
  useEffect(() => solar.start(), []);

  // The flavor accent is blended by the solar theme, so it is in tune with the hour.
  useEffect(() => {
    solar.setAccent(flavorAccent(flavor));
  }, [flavor]);

  // Each fix is a candidate trip start, so the walk to the next store can be measured.
  const { noteFix } = visits;
  useEffect(() => {
    if (geo.location) noteFix(geo.location);
  }, [geo.location, noteFix]);

  // A home-screen app resumes rather than reloads, so pick up a fresh fix when it comes back.
  const refreshFix = useEffectEvent(() => {
    if (document.visibilityState === "visible" && geo.status === "ready") void geo.request();
  });
  useEffect(() => {
    const listener = () => refreshFix();
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);

  // ── Derived data ───────────────────────────────────────────────────────────

  const allViews = useMemo(
    () => store.pins.map((pin) => toPinView(pin, { now, flavor, userLocation: geo.location })),
    [store.pins, now, flavor, geo.location]
  );

  const effectiveSort: SortMode = sort === "nearest" && !geo.location ? "freshest" : sort;

  const visibleViews = useMemo(
    () =>
      sortPinViews(
        allViews.filter(
          (view) =>
            (!flavor || view.matchesFlavor) &&
            (!inStockOnly || view.stock === "in_stock" || view.stock === "limited") &&
            (!hood || view.hood === hood)
        ),
        effectiveSort
      ),
    [allViews, flavor, inStockOnly, hood, effectiveSort]
  );

  const flavorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of FLAVORS) {
      counts[entry.id] = store.pins.filter(
        (pin) => !isNotCarried(pin) && hasFlavor(pin.flavors, entry)
      ).length;
    }
    return counts;
  }, [store.pins]);

  const hoodCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const view of allViews) {
      if (view.hood) counts.set(view.hood, (counts.get(view.hood) ?? 0) + 1);
    }
    return counts;
  }, [allViews]);

  const hoodPills = useMemo(
    () =>
      [...hoodCounts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    [hoodCounts]
  );

  const pulse = useMemo(
    () => computePricePulse(store.pins, (pin) => neighborhoodAt(pin.lat, pin.lng)),
    [store.pins]
  );

  const allLeadViews = useMemo(
    () => candidates.leads.map((lead) => toLeadView(lead, geo.location)),
    [candidates.leads, geo.location]
  );

  const visibleLeadViews = useMemo(() => {
    if (!scoutOn) return [];
    const filtered = hood ? allLeadViews.filter((view) => view.hood === hood) : [...allLeadViews];
    return filtered.sort((a, b) =>
      a.distanceMi !== null && b.distanceMi !== null
        ? a.distanceMi - b.distanceMi
        : a.lead.name.localeCompare(b.lead.name)
    );
  }, [allLeadViews, scoutOn, hood]);

  const mapLeads = useMemo(() => visibleLeadViews.map((view) => view.lead), [visibleLeadViews]);

  const selectedView =
    selection?.kind === "pin" ? allViews.find((view) => view.pin.id === selection.id) : undefined;
  const selectedLead =
    selection?.kind === "lead"
      ? allLeadViews.find((view) => view.lead.id === selection.id)
      : undefined;
  const detailOpen = Boolean(selectedView || selectedLead);
  const hasFilters = flavor !== null || inStockOnly || hood !== null;

  const heights = drawerHeights(viewport.height);
  const drawerVisible = heights[snap];

  const padding = useMemo<MapPadding>(
    () =>
      desktop
        ? {
            top: GUTTER + VAULT_HEIGHT + 12,
            left: RAIL_WIDTH + GUTTER * 2,
            right: detailOpen ? DETAIL_WIDTH + GUTTER * 2 : GUTTER,
            bottom: GUTTER,
          }
        : { top: MOBILE_HEADER, left: 0, right: 0, bottom: Math.min(drawerVisible, heights.half) },
    [desktop, detailOpen, drawerVisible, heights.half]
  );

  // ── Actions ────────────────────────────────────────────────────────────────

  const selectPin = useCallback(
    (view: PinView, motionKind: "fly" | "pan") => {
      setSelection({ kind: "pin", id: view.pin.id });
      setSnap("half");
      const target = { lat: view.pin.lat, lng: view.pin.lng };
      if (motionKind === "fly") mapRef.current?.flyTo(target);
      else mapRef.current?.panTo(target);
    },
    []
  );

  const selectLead = useCallback((view: LeadView, motionKind: "fly" | "pan") => {
    setSelection({ kind: "lead", id: view.lead.id });
    setSnap("half");
    const target = { lat: view.lead.lat, lng: view.lead.lng };
    if (motionKind === "fly") mapRef.current?.flyTo(target);
    else mapRef.current?.panTo(target);
  }, []);

  const clearSelection = useCallback(() => setSelection(null), []);

  const changeFlavor = useCallback((next: FlavorTheme | null) => {
    setFlavor(next);
    setPingKey((key) => key + 1);
  }, []);

  const changeSort = useCallback(
    async (next: SortMode) => {
      if (next === "nearest" && !geo.location) {
        const point = await geo.request();
        if (!point) {
          notify("Allow location access to sort by distance.", "error");
          return;
        }
      }
      setSort(next);
    },
    [geo, notify]
  );

  const focusHood = useCallback((name: string | null) => {
    setHood(name);
    if (!name) return;
    const target = neighborhoodByName(name);
    if (target) mapRef.current?.flyTo(target.label, 14.4);
  }, []);

  const clearFilters = useCallback(() => {
    setFlavor(null);
    setInStockOnly(false);
    setHood(null);
  }, []);

  const locate = useCallback(async () => {
    const point = geo.location ?? (await geo.request());
    if (point) mapRef.current?.flyTo(point, 15.5);
    else notify("Couldn't get your location. Check your browser's location permission.", "error");
  }, [geo, notify]);

  const openSheet = useCallback(
    (next: Omit<SheetState, "key">, location: LatLng | null) => {
      sheetKey.current += 1;
      setSheet({ ...next, key: sheetKey.current });
      setDraftLocation(location);
      setPlacing(false);
      setPaletteOpen(false);
    },
    []
  );

  const openNewSheet = useCallback(() => {
    openSheet({ mode: "new", initial: EMPTY_DRAFT, allowNoStatus: false }, null);
  }, [openSheet]);

  const verifyLead = useCallback(
    (view: LeadView, preset?: "not_carried") => {
      openSheet(
        {
          mode: "new",
          initial: {
            ...EMPTY_DRAFT,
            name: view.lead.name,
            address: view.lead.address ?? "",
            status: preset ?? null,
            category: view.lead.category,
            sourceRef: view.lead.id,
          },
          allowNoStatus: false,
        },
        { lat: view.lead.lat, lng: view.lead.lng }
      );
    },
    [openSheet]
  );

  const editPin = useCallback(
    (pin: Pin) => {
      const stock = stockKey(pin);
      openSheet(
        {
          mode: "edit",
          pinId: pin.id,
          initial: {
            name: pin.name,
            address: pin.address ?? "",
            status: stock === "unknown" ? null : stock,
            price: pin.price ?? "",
            flavors: parseFlavors(pin.flavors),
            notes: pin.notes ?? "",
            category: pin.category ?? undefined,
            sourceRef: pin.source_ref ?? undefined,
          },
          allowNoStatus: pin.availability === null,
        },
        { lat: pin.lat, lng: pin.lng }
      );
    },
    [openSheet]
  );

  const closeSheet = useCallback(() => {
    setSheet(null);
    setDraftLocation(null);
    setPlacing(false);
  }, []);

  const announceVisit = (outcome: VisitOutcome, explainMisses: boolean) => {
    switch (outcome.kind) {
      case "recorded": {
        const { visit } = outcome;
        const walk = visit.walk_status === "counted" ? ` · ${formatMiles(visit.miles)} mi walked` : "";
        notify(
          visit.points > 0
            ? `Visit logged: +${visit.points} pts${walk}.`
            : `Visit logged${walk}. Points for this store already counted today.`,
          "success"
        );
        return;
      }
      case "not_at_store":
        if (explainMisses) notify(`No visit points: you look about ${awayText(outcome.metersAway)} from the store.`, "info");
        return;
      case "no_location":
        if (explainMisses) notify("Allow location at the store to earn visit points and log your miles.", "info");
        return;
      case "unavailable":
        return;
      default: {
        const unreachable: never = outcome;
        return unreachable;
      }
    }
  };

  const submitSheet = async (input: NewPin): Promise<boolean> => {
    if (!sheet) return false;
    if (sheet.mode === "edit" && sheet.pinId) {
      const saved = await store.updatePin(sheet.pinId, input);
      if (!saved) return false;
      closeSheet();
      notify("Sighting updated.", "success");
      return true;
    }
    const saved = await store.addPin(input);
    if (!saved) return false;
    // Only when location is already allowed, so dropping a pin never prompts for it.
    if (geo.status === "ready") void visits.record(saved, "pin").then((outcome) => announceVisit(outcome, false));
    closeSheet();
    setTab("sightings");
    setSelection({ kind: "pin", id: saved.id });
    setSnap("half");
    mapRef.current?.flyTo({ lat: saved.lat, lng: saved.lng });
    setBurst((value) => value + 1);
    const where = neighborhoodAt(saved.lat, saved.lng);
    notify(
      saved.carries === false
        ? `Logged: ${saved.name} doesn't carry Zyn. Trip saved for the next person.`
        : `Pin dropped${where ? ` in ${where}` : ""}. Thanks, scout.${store.preview ? " (Saved on this device.)" : ""}`,
      "success"
    );
    return true;
  };

  const checkIn = async (view: PinView, report: CheckInReport) => {
    const ok = await store.checkIn(view.pin.id, report);
    if (!ok) return;
    if (!store.preview && !view.pin.sample && !view.pin.local) {
      void visits.record(view.pin, "checkin").then((outcome) => announceVisit(outcome, true));
    }
    if (report === "in_stock") setBurst((value) => value + 1);
    const label = report === "not_carried" ? "Doesn't carry" : STOCK_META[report].label;
    notify(
      view.pin.sample
        ? `Preview only: "${label}" isn't saved on sample data.`
        : `Checked in: ${label}. Thanks for keeping it fresh.`,
      view.pin.sample ? "info" : "success"
    );
  };

  const removePin = async (view: PinView) => {
    const ok = await store.deletePin(view.pin.id);
    if (!ok) return;
    setSelection(null);
    notify("Sighting removed.", "info");
  };

  const startPlacing = () => {
    setPlacing(true);
    setSnap("peek");
  };

  const handlePlace = (point: LatLng) => {
    setDraftLocation(point);
    setPlacing(false);
  };

  const toggleScout = () => {
    setScoutOn(!scoutOn);
    if (scoutOn && selection?.kind === "lead") setSelection(null);
  };

  // ── Shareable link: ?store=<id> opens that sighting ────────────────────────

  const linkedStore = useRef<string | null | undefined>(undefined);
  const openLinkedStore = useEffectEvent(() => {
    if (linkedStore.current === undefined) {
      linkedStore.current = new URLSearchParams(window.location.search).get("store");
    }
    const id = linkedStore.current;
    if (!id || store.status !== "ready") return;
    linkedStore.current = null;
    const view = allViews.find((entry) => entry.pin.id === id);
    if (view) selectPin(view, "fly");
  });

  useEffect(() => {
    openLinkedStore();
  }, [store.status]);

  const sharedPinId =
    selectedView && !selectedView.pin.local && !selectedView.pin.sample ? selectedView.pin.id : null;
  useEffect(() => {
    // Until the linked store has been opened, the address bar is left as it arrived.
    if (linkedStore.current !== null) return;
    const url = new URL(window.location.href);
    if (sharedPinId) url.searchParams.set("store", sharedPinId);
    else url.searchParams.delete("store");
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [sharedPinId]);

  // ── Invite link: ?group=<code> opens the hub ready to join ─────────────────

  const openInvite = useEffectEvent(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("group")) return;
    const code = normalizeGroupCode(url.searchParams.get("group") ?? "");
    url.searchParams.delete("group");
    window.history.replaceState(window.history.state, "", url);
    if (code) setHub({ tab: "groups", groupCode: code });
  });

  useEffect(() => {
    openInvite();
  }, []);

  const openHub = useCallback((tab: HubTab = "you") => {
    setHub({ tab, groupCode: null });
    setPaletteOpen(false);
  }, []);

  // ── Keyboard ───────────────────────────────────────────────────────────────

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (wrappedYear !== null) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      setPaletteOpen((open) => !open);
      return;
    }
    if (event.key === "/" && !isTyping(event.target) && !sheet && !hub) {
      event.preventDefault();
      setPaletteOpen(true);
      return;
    }
    if (event.key === "Escape") {
      if (paletteOpen) setPaletteOpen(false);
      else if (hub) setHub(null);
      else if (placing) setPlacing(false);
      else if (sheet) closeSheet();
      else if (selection) setSelection(null);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const paletteActions: PaletteAction[] = [
    {
      id: "drop",
      title: "Drop a pin",
      hint: "Report what you see in a store",
      keywords: "add new sighting report",
      icon: <Plus size={16} />,
      run: openNewSheet,
    },
    {
      id: "profile",
      title: "Your scout profile and miles",
      hint: "No sign-in: your handle lives on this device",
      keywords: "account handle rename miles walked points",
      icon: <UserRound size={16} />,
      run: () => openHub("you"),
    },
    {
      id: "groups",
      title: "Zyn groups",
      hint: "Join or start a group and climb the leaderboard",
      keywords: "group join leaderboard points rank",
      icon: <Users size={16} />,
      run: () => openHub("groups"),
    },
    {
      id: "wrapped",
      title: "Zyn Wrapped",
      hint: "Your year as flavor constellations",
      keywords: "year review constellation stars",
      icon: <Sparkles size={16} />,
      run: () => {
        const season = wrappedWindow(Date.now());
        if (season.open && !store.preview) {
          setPaletteOpen(false);
          setWrappedYear(season.year);
        } else openHub("wrapped");
      },
    },
    {
      id: "scout",
      title: scoutOn ? "Hide Scout Radar" : "Show Scout Radar",
      hint: "Unverified leads: real stores nobody has checked",
      keywords: "toggle unverified leads layer",
      icon: <Radar size={16} />,
      run: toggleScout,
    },
    {
      id: "cheapest",
      title: "Sort by cheapest",
      keywords: "price low",
      icon: <DollarSign size={16} />,
      run: () => void changeSort("cheapest"),
    },
    {
      id: "freshest",
      title: "Sort by freshest",
      keywords: "recent new latest",
      icon: <Clock size={16} />,
      run: () => void changeSort("freshest"),
    },
    {
      id: "nearest",
      title: "Sort by nearest",
      keywords: "distance close walk",
      icon: <Navigation size={16} />,
      run: () => void changeSort("nearest"),
    },
    {
      id: "instock",
      title: inStockOnly ? "Show all stock levels" : "Only show in stock",
      keywords: "available filter",
      icon: <CircleCheck size={16} />,
      run: () => setInStockOnly(!inStockOnly),
    },
    ...(hasFilters
      ? [
          {
            id: "clear",
            title: "Clear all filters",
            keywords: "reset flavor neighborhood",
            icon: <FilterX size={16} />,
            run: clearFilters,
          },
        ]
      : []),
    {
      id: "locate",
      title: "Go to my location",
      keywords: "gps near me",
      icon: <LocateFixed size={16} />,
      run: () => void locate(),
    },
    {
      id: "reset",
      title: "Reset map to all of San Francisco",
      keywords: "home zoom out",
      icon: <RotateCcw size={16} />,
      run: () => mapRef.current?.resetView(),
    },
  ];

  // ── Pieces ─────────────────────────────────────────────────────────────────

  const MapComponent = googleMaps ? GoogleMapView : RadarMap;
  const leadSummary = leadSourceSummary(candidates.meta, visibleLeadViews.length);

  // `isolate` keeps marker z-indexes from climbing above the HUD panels.
  const map = (
    <div className="absolute inset-0 isolate">
      <MapBoundary onError={onMapError}>
        <MapComponent
          pins={visibleViews}
          leads={mapLeads}
          selection={selection}
          onSelectPin={(id) => {
            const view = allViews.find((entry) => entry.pin.id === id);
            if (view) selectPin(view, "pan");
          }}
          onSelectLead={(id) => {
            const view = allLeadViews.find((entry) => entry.lead.id === id);
            if (view) selectLead(view, "pan");
          }}
          onClearSelection={clearSelection}
          userLocation={geo.location}
          placing={placing}
          onPlace={handlePlace}
          draft={sheet ? draftLocation : null}
          padding={padding}
          focusHood={hood}
          handleRef={mapRef}
        />
      </MapBoundary>
      {pingKey > 0 && (
        <div key={pingKey} className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="radar-ping" />
          <div className="radar-ping" />
        </div>
      )}
    </div>
  );

  const vault = (
    <FlavorVault
      active={flavor}
      onChange={changeFlavor}
      counts={flavorCounts}
      matched={visibleViews.length}
      total={allViews.length}
      compact={!desktop}
    />
  );

  const browse = (
    <BrowsePanel
      preview={store.preview}
      pulse={pulse}
      pulseOpen={pulseOpen}
      onTogglePulse={() => setPulseOpen(!pulseOpen)}
      sort={effectiveSort}
      onSort={(next) => void changeSort(next)}
      inStockOnly={inStockOnly}
      onToggleInStock={() => setInStockOnly(!inStockOnly)}
      hood={hood}
      hoods={hoodPills}
      onHood={focusHood}
      geoStatus={geo.status}
      tab={tab}
      onTab={setTab}
      sightings={visibleViews}
      totalSightings={allViews.length}
      leads={visibleLeadViews}
      scoutOn={scoutOn}
      onEnableScout={() => setScoutOn(true)}
      leadsMeta={candidates.meta}
      leadsLoading={candidates.status === "loading"}
      selectedPinId={selection?.kind === "pin" ? selection.id : null}
      selectedLeadId={selection?.kind === "lead" ? selection.id : null}
      onSelectPin={(view) => selectPin(view, "fly")}
      onSelectLead={(view) => selectLead(view, "fly")}
      onPulsePin={(pin) => {
        const view = allViews.find((entry) => entry.pin.id === pin.id);
        if (view) selectPin(view, "fly");
      }}
      onClearFilters={clearFilters}
      hasFilters={hasFilters}
      pinsLoading={store.status === "loading"}
      pinsError={store.status === "error" ? store.error : null}
      onRetry={store.reload}
      now={now}
    />
  );

  const detail = selectedView ? (
    <StoreDetail
      key={selectedView.pin.id}
      view={selectedView}
      now={now}
      cityAvg={pulse.avg}
      localCheckins={store.localCheckins[selectedView.pin.id]}
      historyVersion={store.historyVersion[selectedView.pin.id] ?? 0}
      onClose={clearSelection}
      onCheckIn={(report) => void checkIn(selectedView, report)}
      onEdit={() => editPin(selectedView.pin)}
      onDelete={() => void removePin(selectedView)}
      meId={meId}
      visit={visits.lastVisit?.pin_id === selectedView.pin.id ? visits.lastVisit : null}
      onLogBought={(flavors) =>
        visits.lastVisit ? visits.logBought(visits.lastVisit.id, flavors) : Promise.resolve(false)
      }
    />
  ) : selectedLead ? (
    <LeadDetail
      key={selectedLead.lead.id}
      view={selectedLead}
      onClose={clearSelection}
      onVerify={(preset) => verifyLead(selectedLead, preset)}
    />
  ) : null;

  const controls = (
    <MapControls
      showZoom={desktop}
      onZoomIn={() => mapRef.current?.zoomBy(1)}
      onZoomOut={() => mapRef.current?.zoomBy(-1)}
      onLocate={() => void locate()}
      onReset={() => mapRef.current?.resetView()}
      geoStatus={geo.status}
      scoutOn={scoutOn}
      onToggleScout={toggleScout}
      leadCount={visibleLeadViews.length}
      legendOpen={legendOpen}
      onToggleLegend={() => setLegendOpen(!legendOpen)}
    />
  );

  const dataStatus = store.preview
    ? "Preview · sample sightings"
    : store.status === "ready"
      ? "Live community sightings"
      : store.status === "error"
        ? "Offline"
        : "Connecting…";
  const statusDot = (
    <span
      className={cx(
        "h-1.5 w-1.5 flex-none rounded-full",
        store.preview ? "bg-amber" : store.status === "ready" ? "bg-stock-in" : "bg-ink-faint"
      )}
    />
  );

  const brand = desktop ? (
    <div className="flex items-center gap-2.5">
      <SecretSign to="bird" className="sign text-[34px] leading-none">
        ZAP
      </SecretSign>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-dim">
          SF Zyn Radar
        </span>
        <span className="flex items-center gap-1.5 text-[10.5px] text-ink-faint">
          {statusDot}
          {dataStatus}
        </span>
      </span>
    </div>
  ) : (
    <div className="flex items-center gap-1.5" title={dataStatus}>
      <SecretSign to="bird" className="sign text-[26px] leading-none">
        ZAP
      </SecretSign>
      {statusDot}
      <span className="sr-only">SF Zyn Radar. {dataStatus}</span>
    </div>
  );

  const overlays = (
    <>
      <AnimatePresence>
        {placing && (
          <motion.div
            className="fixed inset-x-0 z-40 flex justify-center px-4"
            style={{ top: desktop ? GUTTER + VAULT_HEIGHT + 16 : MOBILE_HEADER + 8 }}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <div className="glass-solid accent-glow flex items-center gap-3 rounded-full py-2 pl-4 pr-2 text-sm font-medium text-ink">
              <Crosshair size={16} className="text-accent-ink" />
              Tap the map where the store is
              <button
                type="button"
                onClick={() => setPlacing(false)}
                className="btn-ghost rounded-full px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sheet && (
          <AddPinSheet
            key={sheet.key}
            mode={sheet.mode}
            initial={sheet.initial}
            location={draftLocation}
            onLocationChange={setDraftLocation}
            collapsed={placing}
            onRequestPlace={startPlacing}
            onLocate={geo.request}
            leads={allLeadViews}
            preview={store.preview}
            googlePlaces={googleMaps}
            fullscreen={!desktop}
            allowNoStatus={sheet.allowNoStatus}
            onClose={closeSheet}
            onSubmit={submitSheet}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {paletteOpen && (
          <CommandPalette
            onClose={() => setPaletteOpen(false)}
            actions={paletteActions}
            pins={allViews}
            leads={allLeadViews}
            hoodCounts={hoodCounts}
            activeFlavor={flavor}
            onFlavor={changeFlavor}
            onHood={focusHood}
            onPin={(view) => {
              setTab("sightings");
              selectPin(view, "fly");
            }}
            onLead={(view) => {
              setScoutOn(true);
              setTab("leads");
              selectLead(view, "fly");
            }}
            fullscreen={!desktop}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hub && (
          <ScoutHub
            key="hub"
            initialTab={hub.tab}
            pendingGroupCode={hub.groupCode}
            onPendingGroupHandled={() => setHub((current) => (current ? { ...current, groupCode: null } : current))}
            version={visits.version}
            preview={store.preview}
            fullscreen={!desktop}
            notify={notify}
            onClose={() => setHub(null)}
            onPlayWrapped={setWrappedYear}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {wrappedYear !== null && (
          <WrappedPlayer key="wrapped" year={wrappedYear} onClose={() => setWrappedYear(null)} />
        )}
      </AnimatePresence>

      {burst > 0 && <Celebration key={burst} />}
      <Toasts toasts={toasts} onDismiss={dismiss} top={desktop ? null : MOBILE_HEADER + 14} />
    </>
  );

  const sampleBanner = store.preview && !placing && (
    <div className="plate pointer-events-auto max-w-full rounded-full p-[3px]">
      <p
        className="badge-sample flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold"
        title="Sightings tagged S are invented for the demo. Dashed leads are real stores that nobody has verified yet."
      >
        <FlaskConical size={13} className="flex-none" />
        <span className="truncate">{SAMPLE_DATA_LABEL}</span>
      </p>
    </div>
  );

  const attribution = (
    <p className="text-[10px] leading-tight text-ink-faint">
      {!googleMaps && "Basemap: DataSF open data. "}
      Leads © OpenStreetMap contributors. For adults 21+.
    </p>
  );

  if (desktop) {
    return (
      <main className="relative h-dvh w-full overflow-hidden bg-bg">
        {map}

        <aside
          className="glass absolute z-20 flex flex-col overflow-hidden rounded-[28px]"
          style={{ left: GUTTER, top: GUTTER, bottom: GUTTER, width: RAIL_WIDTH }}
        >
          <div className="space-y-3 px-4 pb-3 pt-4">
            {brand}
            <SolarDial compact={false} />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="input flex items-center gap-2.5 text-left text-ink-faint hover:border-line-strong"
            >
              <Search size={16} className="text-accent-ink" />
              <span className="flex-1 truncate text-sm">Search stores, flavors, neighborhoods</span>
              <Kbd>⌘K</Kbd>
            </button>
          </div>
          <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4">{browse}</div>
          <div className="space-y-2 border-t border-line px-4 pb-4 pt-3">
            <ScoutButton wide onClick={() => openHub()} />
            <button
              type="button"
              onClick={openNewSheet}
              className="btn-accent flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold"
            >
              <Plus size={17} strokeWidth={2.6} />
              Drop a pin
            </button>
          </div>
        </aside>

        <div
          className="absolute z-20"
          style={{ left: RAIL_WIDTH + GUTTER * 2, right: GUTTER, top: GUTTER }}
        >
          {vault}
        </div>

        {sampleBanner && (
          <motion.div
            className="pointer-events-none absolute z-10 flex justify-center px-3"
            style={{ left: padding.left, top: GUTTER + VAULT_HEIGHT + 10 }}
            animate={{ right: padding.right }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            initial={false}
          >
            {sampleBanner}
          </motion.div>
        )}

        <AnimatePresence>
          {detail && (
            <motion.aside
              key="detail"
              className="glass absolute z-20 overflow-hidden rounded-[28px]"
              style={{
                right: GUTTER,
                top: GUTTER + VAULT_HEIGHT + 12,
                bottom: GUTTER,
                width: DETAIL_WIDTH,
              }}
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 28 }}
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
            >
              {detail}
            </motion.aside>
          )}
        </AnimatePresence>

        <div
          className="absolute z-10 flex flex-col items-start gap-2"
          style={{ left: RAIL_WIDTH + GUTTER * 2, bottom: GUTTER }}
        >
          <ScoutToggle
            on={scoutOn}
            onToggle={toggleScout}
            summary={leadSummary}
            refreshing={candidates.meta?.refreshing ?? false}
          />
          <div className="plate rounded-full px-3 py-1">{attribution}</div>
        </div>

        <motion.div
          className="absolute z-10 flex items-end gap-2"
          style={{ bottom: GUTTER }}
          animate={{ right: detailOpen ? DETAIL_WIDTH + GUTTER * 2 : GUTTER }}
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
          initial={false}
        >
          {legendOpen && <Legend preview={store.preview} />}
          {controls}
        </motion.div>

        {overlays}
      </main>
    );
  }

  const hideFloating = snap === "full" || placing;

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-bg">
      {map}

      <header className="safe-top absolute inset-x-0 top-0 z-20 px-2.5 pt-2.5">
        <div className="glass rounded-[24px] px-2 pb-1 pt-2.5">
          <div className="flex items-center gap-2 px-2">
            <div className="min-w-0 flex-1">{brand}</div>
            <SolarDial compact popoverTop={MOBILE_HEADER + 8} />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search stores, flavors and neighborhoods"
              className="btn-ghost grid h-10 w-10 flex-none place-items-center rounded-full"
            >
              <Search size={17} className="text-accent-ink" />
            </button>
            <ScoutButton onClick={() => openHub()} />
          </div>
          <div className="mt-2 px-2">
            <SolarModePills />
          </div>
          <div className="mt-1">{vault}</div>
        </div>
        {sampleBanner && (
          <div className="pointer-events-none mt-2 flex justify-center">{sampleBanner}</div>
        )}
      </header>

      <AnimatePresence>
        {!hideFloating && (
          <motion.div
            key="floating"
            className="pointer-events-none fixed inset-x-0 z-20 flex items-end justify-between px-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, bottom: drawerVisible + 12 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
          >
            <button
              type="button"
              onClick={openNewSheet}
              className="btn-accent pointer-events-auto flex items-center gap-2 rounded-full py-3 pl-4 pr-5 text-sm font-bold"
            >
              <Plus size={17} strokeWidth={2.6} />
              Drop a pin
            </button>
            <div className="pointer-events-auto flex flex-col items-end gap-2">
              {legendOpen && <Legend preview={store.preview} />}
              {controls}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <MobileDrawer
        snap={snap}
        onSnap={setSnap}
        viewportHeight={viewport.height}
        header={
          <div className="flex items-center gap-2">
            {detailOpen ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  clearSelection();
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="btn-ghost flex flex-none items-center gap-1 rounded-full py-1 pl-2 pr-3 text-xs font-semibold text-ink-dim"
              >
                <ChevronLeft size={14} /> All stores
              </button>
            ) : (
              <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                <span className="tnum text-accent-ink">{visibleViews.length}</span> verified
                <span className="font-normal text-ink-faint">
                  {scoutOn &&
                    (candidates.status === "loading"
                      ? " · finding unverified leads…"
                      : ` · ${visibleLeadViews.length} unverified ${visibleLeadViews.length === 1 ? "lead" : "leads"}`)}
                </span>
              </p>
            )}
          </div>
        }
      >
        {detail ? (
          <div className="-mx-3 h-full">{detail}</div>
        ) : (
          <div className="pb-4">
            {browse}
            <div className="mt-4 px-1">{attribution}</div>
          </div>
        )}
      </MobileDrawer>

      {overlays}
    </main>
  );
}
