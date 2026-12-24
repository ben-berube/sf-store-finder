import { useCallback, useEffect, useRef, useState } from "react";
import { scoutHeaders } from "@/lib/scout-client";
import { reportToFields } from "@/lib/status";
import { readStored, writeStored } from "@/lib/storage";
import {
  PINS_SOURCE_HEADER,
  type CheckIn,
  type CheckInReport,
  type NewPin,
  type Pin,
  type PinsSource,
} from "@/lib/types";
import { makeId } from "@/lib/utils";
import type { Notify } from "./useToasts";

const LOCAL_PINS_KEY = "zap.preview.pins.v1";
const LOCAL_CHECKINS_KEY = "zap.preview.checkins.v1";

type CheckinsByPin = Record<string, CheckIn[]>;

export interface PinsStore {
  pins: Pin[];
  status: "loading" | "ready" | "error";
  error: string | null;
  source: PinsSource | null;
  /** No database is connected: sightings are bundled samples and writes stay in this browser. */
  preview: boolean;
  reload: () => void;
  addPin: (input: NewPin) => Promise<Pin | null>;
  updatePin: (id: string, input: NewPin) => Promise<Pin | null>;
  deletePin: (id: string) => Promise<boolean>;
  checkIn: (id: string, report: CheckInReport) => Promise<boolean>;
  /** Check-ins that only exist in this browser (preview mode). */
  localCheckins: CheckinsByPin;
  /** Bumped when a pin's server-side history changed, so timelines refetch. */
  historyVersion: Record<string, number>;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not JSON.
  }
  return `Request failed (${response.status})`;
}

function applyInput(base: Pin, input: NewPin, now: string): Pin {
  const availability = input.availability ?? null;
  const availabilityChanged = availability !== null && availability !== base.availability;
  return {
    ...base,
    name: input.name,
    address: input.address ?? null,
    lat: input.lat,
    lng: input.lng,
    price: input.price ?? null,
    availability,
    flavors: input.flavors ?? null,
    notes: input.notes ?? null,
    carries:
      availability === "in_stock" || availability === "limited"
        ? true
        : (input.carries ?? base.carries ?? null),
    category: input.category ?? base.category ?? null,
    source_ref: input.source_ref ?? base.source_ref ?? null,
    last_verified_at: availabilityChanged ? now : (base.last_verified_at ?? null),
  };
}

function blankPin(id: string, now: string): Pin {
  return {
    id,
    name: "",
    address: null,
    lat: 0,
    lng: 0,
    price: null,
    availability: null,
    flavors: null,
    notes: null,
    created_at: now,
  };
}

function localCheckin(pin: Pin, now: string): CheckIn | null {
  if (!pin.availability) return null;
  return {
    id: makeId("checkin"),
    pin_id: pin.id,
    availability: pin.availability,
    carries: pin.carries ?? null,
    created_at: now,
    sample: pin.sample,
  };
}

export function usePins(notify: Notify): PinsStore {
  const [pins, setPins] = useState<Pin[]>([]);
  const [status, setStatus] = useState<PinsStore["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<PinsSource | null>(null);
  const [localCheckins, setLocalCheckins] = useState<CheckinsByPin>({});
  const [historyVersion, setHistoryVersion] = useState<Record<string, number>>({});
  const [reloadKey, setReloadKey] = useState(0);

  const pinsRef = useRef<Pin[]>([]);
  useEffect(() => {
    pinsRef.current = pins;
  }, [pins]);

  const preview = source === "sample";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/pins", { cache: "no-store" });
        if (!response.ok) throw new Error(await readError(response));
        const data = (await response.json()) as Pin[];
        const nextSource: PinsSource =
          response.headers.get(PINS_SOURCE_HEADER) === "sample" ? "sample" : "postgres";
        if (cancelled) return;
        if (nextSource === "sample") {
          const stored = readStored<Pin[]>(LOCAL_PINS_KEY, []).map((pin) => ({ ...pin, local: true }));
          setPins([...stored, ...data]);
          setLocalCheckins(readStored<CheckinsByPin>(LOCAL_CHECKINS_KEY, {}));
        } else {
          setPins(data);
          setLocalCheckins({});
        }
        setSource(nextSource);
        setError(null);
        setStatus("ready");
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not load sightings");
        setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // In preview mode the browser is the only place user-added sightings live.
  useEffect(() => {
    if (!preview) return;
    const mine = pins.filter((pin) => pin.local);
    writeStored(LOCAL_PINS_KEY, mine);
    const ids = new Set(mine.map((pin) => pin.id));
    writeStored(
      LOCAL_CHECKINS_KEY,
      Object.fromEntries(Object.entries(localCheckins).filter(([id]) => ids.has(id)))
    );
  }, [preview, pins, localCheckins]);

  const reload = useCallback(() => {
    setStatus("loading");
    setReloadKey((key) => key + 1);
  }, []);

  const replacePin = useCallback((id: string, next: Pin | null) => {
    setPins((current) =>
      next
        ? current.map((pin) => (pin.id === id ? next : pin))
        : current.filter((pin) => pin.id !== id)
    );
  }, []);

  const pushLocalCheckin = useCallback((entry: CheckIn | null) => {
    if (!entry) return;
    setLocalCheckins((current) => ({
      ...current,
      [entry.pin_id]: [entry, ...(current[entry.pin_id] ?? [])].slice(0, 20),
    }));
  }, []);

  const bumpHistory = useCallback((id: string) => {
    setHistoryVersion((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
  }, []);

  const addPin = useCallback(
    async (input: NewPin): Promise<Pin | null> => {
      const now = new Date().toISOString();

      if (preview) {
        const pin = { ...applyInput(blankPin(makeId("local"), now), input, now), local: true };
        setPins((current) => [pin, ...current]);
        pushLocalCheckin(localCheckin(pin, now));
        return pin;
      }

      const optimistic = { ...applyInput(blankPin(makeId("pending"), now), input, now), pending: true };
      setPins((current) => [optimistic, ...current]);
      try {
        const response = await fetch("/api/pins", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await scoutHeaders()) },
          body: JSON.stringify(input),
        });
        if (!response.ok) throw new Error(await readError(response));
        const saved = (await response.json()) as Pin;
        replacePin(optimistic.id, saved);
        return saved;
      } catch (cause) {
        replacePin(optimistic.id, null);
        notify(cause instanceof Error ? cause.message : "Could not save the sighting", "error");
        return null;
      }
    },
    [preview, notify, replacePin, pushLocalCheckin]
  );

  const updatePin = useCallback(
    async (id: string, input: NewPin): Promise<Pin | null> => {
      const previous = pinsRef.current.find((pin) => pin.id === id);
      if (!previous) return null;
      const now = new Date().toISOString();
      const next = applyInput(previous, input, now);
      replacePin(id, next);

      if (preview) {
        if (next.availability !== previous.availability || next.carries !== previous.carries) {
          pushLocalCheckin(localCheckin(next, now));
        }
        return next;
      }

      try {
        const response = await fetch(`/api/pins/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...(await scoutHeaders()) },
          body: JSON.stringify(input),
        });
        if (!response.ok) throw new Error(await readError(response));
        const saved = (await response.json()) as Pin;
        replacePin(id, saved);
        bumpHistory(id);
        return saved;
      } catch (cause) {
        replacePin(id, previous);
        notify(cause instanceof Error ? cause.message : "Could not save changes", "error");
        return null;
      }
    },
    [preview, notify, replacePin, pushLocalCheckin, bumpHistory]
  );

  const deletePin = useCallback(
    async (id: string): Promise<boolean> => {
      const previous = pinsRef.current;
      setPins((current) => current.filter((pin) => pin.id !== id));
      if (preview) return true;

      try {
        const response = await fetch(`/api/pins/${id}`, { method: "DELETE" });
        if (!response.ok) throw new Error(await readError(response));
        return true;
      } catch (cause) {
        setPins(previous);
        notify(cause instanceof Error ? cause.message : "Could not delete the sighting", "error");
        return false;
      }
    },
    [preview, notify]
  );

  const checkIn = useCallback(
    async (id: string, report: CheckInReport): Promise<boolean> => {
      const previous = pinsRef.current.find((pin) => pin.id === id);
      if (!previous) return false;
      const now = new Date().toISOString();
      const fields = reportToFields(report);
      const next: Pin = { ...previous, ...fields, last_verified_at: now };
      replacePin(id, next);

      if (preview) {
        pushLocalCheckin(localCheckin(next, now));
        return true;
      }

      try {
        const response = await fetch(`/api/pins/${id}/checkins`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await scoutHeaders()) },
          body: JSON.stringify(fields),
        });
        if (!response.ok) throw new Error(await readError(response));
        const result = (await response.json()) as { pin: Pin };
        replacePin(id, result.pin);
        bumpHistory(id);
        return true;
      } catch (cause) {
        replacePin(id, previous);
        notify(cause instanceof Error ? cause.message : "Could not save the check-in", "error");
        return false;
      }
    },
    [preview, notify, replacePin, pushLocalCheckin, bumpHistory]
  );

  return {
    pins,
    status,
    error,
    source,
    preview,
    reload,
    addPin,
    updatePin,
    deletePin,
    checkIn,
    localCheckins,
    historyVersion,
  };
}
