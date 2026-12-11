import { useCallback, useEffect, useState } from "react";
import { findNeighborhood } from "@/lib/neighborhoods";
import {
  DATA_MODE_HEADER,
  type DataMode,
  type NewPin,
  type Pin,
  type VerifyInput,
} from "@/lib/types";

export type LoadState = "loading" | "ready" | "error";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body as T;
}

function optimisticPin(input: NewPin): Pin {
  const now = new Date().toISOString();
  const notCarried = input.carries === false;
  return {
    id: `temp-${crypto.randomUUID()}`,
    name: input.name,
    address: input.address ?? null,
    lat: input.lat,
    lng: input.lng,
    price: notCarried ? null : (input.price ?? null),
    availability: notCarried ? "out_of_stock" : (input.availability ?? null),
    flavors: notCarried ? null : (input.flavors ?? null),
    notes: input.notes ?? null,
    created_at: now,
    neighborhood: findNeighborhood(input.lat, input.lng)?.short ?? null,
    strength: notCarried ? null : (input.strength ?? null),
    carries: input.carries ?? null,
    confirmations: 1,
    last_verified_at: now,
    category: input.category ?? null,
    source: input.source ?? null,
    pending: true,
  };
}

/** Verified sightings plus optimistic create, update, verify and delete. */
export function usePins() {
  const [pins, setPins] = useState<Pin[]>([]);
  const [mode, setMode] = useState<DataMode | null>(null);
  const [state, setState] = useState<LoadState>("loading");

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/pins", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      setPins(Array.isArray(data) ? (data as Pin[]) : []);
      setMode(res.headers.get(DATA_MODE_HEADER) === "sample" ? "sample" : "live");
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Shows the sighting immediately; `saved` settles with the stored row. */
  const add = useCallback((input: NewPin): { temp: Pin; saved: Promise<Pin> } => {
    const temp = optimisticPin(input);
    setPins((prev) => [temp, ...prev]);
    const saved = request<Pin>("/api/pins", { method: "POST", body: JSON.stringify(input) }).then(
      (pin) => {
        setPins((prev) => prev.map((p) => (p.id === temp.id ? pin : p)));
        return pin;
      },
      (error: unknown) => {
        setPins((prev) => prev.filter((p) => p.id !== temp.id));
        throw error;
      }
    );
    return { temp, saved };
  }, []);

  const update = useCallback(async (previous: Pin, input: NewPin): Promise<Pin> => {
    const next: Pin = { ...optimisticPin(input), id: previous.id, created_at: previous.created_at };
    setPins((prev) => prev.map((p) => (p.id === previous.id ? { ...previous, ...next } : p)));
    try {
      const pin = await request<Pin>(`/api/pins/${previous.id}`, {
        method: "PUT",
        body: JSON.stringify(input),
      });
      setPins((prev) => prev.map((p) => (p.id === previous.id ? pin : p)));
      return pin;
    } catch (error) {
      setPins((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
      throw error;
    }
  }, []);

  const verify = useCallback(async (previous: Pin, input: VerifyInput): Promise<Pin> => {
    const changed =
      (input.availability !== undefined && input.availability !== previous.availability) ||
      (input.carries !== undefined && (input.carries === false) !== (previous.carries === false));
    const notCarried = input.carries === false;
    const optimistic: Pin = {
      ...previous,
      availability: notCarried ? "out_of_stock" : (input.availability ?? previous.availability),
      carries: input.carries ?? previous.carries,
      price: notCarried ? null : previous.price,
      flavors: notCarried ? null : previous.flavors,
      strength: notCarried ? null : previous.strength,
      confirmations: changed ? 1 : (previous.confirmations ?? 0) + 1,
      last_verified_at: new Date().toISOString(),
    };
    setPins((prev) => prev.map((p) => (p.id === previous.id ? optimistic : p)));
    try {
      const pin = await request<Pin>(`/api/pins/${previous.id}/verify`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      setPins((prev) => prev.map((p) => (p.id === previous.id ? pin : p)));
      return pin;
    } catch (error) {
      setPins((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
      throw error;
    }
  }, []);

  const remove = useCallback(async (pin: Pin): Promise<void> => {
    setPins((prev) => prev.filter((p) => p.id !== pin.id));
    try {
      await request(`/api/pins/${pin.id}`, { method: "DELETE" });
    } catch (error) {
      setPins((prev) => (prev.some((p) => p.id === pin.id) ? prev : [pin, ...prev]));
      throw error;
    }
  }, []);

  return { pins, mode, state, reload, add, update, verify, remove };
}
