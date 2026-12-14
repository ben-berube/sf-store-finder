import { AVAILABILITIES, type Availability, type NewPin } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function isAvailability(value: unknown): value is Availability {
  return typeof value === "string" && (AVAILABILITIES as readonly string[]).includes(value);
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const LIMITS = {
  name: 120,
  address: 240,
  price: 40,
  flavors: 300,
  notes: 600,
  category: 40,
  source_ref: 120,
} as const;

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function coordinate(value: unknown, limit: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit
    ? value
    : undefined;
}

export type PinInput = Omit<NewPin, "lat" | "lng"> & { lat?: number; lng?: number };

/**
 * Normalizes a create/update payload. Empty strings count as "not provided",
 * matching the original API, and unknown availability values are rejected
 * instead of surfacing as a database constraint error.
 */
export function parsePinInput(body: unknown): Result<PinInput> {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid JSON body" };
  const raw = body as Record<string, unknown>;

  const name = text(raw.name, LIMITS.name);
  if (!name) return { ok: false, error: "name is required" };

  let availability: Availability | undefined;
  if (raw.availability !== undefined && raw.availability !== null && raw.availability !== "") {
    if (!isAvailability(raw.availability)) {
      return {
        ok: false,
        error: "availability must be one of in_stock, limited, out_of_stock",
      };
    }
    availability = raw.availability;
  }

  // A report can't contradict itself: stock on the shelf proves the store
  // carries it, and a store that doesn't carry it has no price or flavors.
  const stocked = availability === "in_stock" || availability === "limited";
  const notCarried = raw.carries === false && !stocked;
  const carries = stocked ? true : typeof raw.carries === "boolean" ? raw.carries : undefined;

  return {
    ok: true,
    value: {
      name,
      address: text(raw.address, LIMITS.address),
      lat: coordinate(raw.lat, 90),
      lng: coordinate(raw.lng, 180),
      price: notCarried ? undefined : text(raw.price, LIMITS.price),
      availability: notCarried ? "out_of_stock" : availability,
      flavors: notCarried ? undefined : text(raw.flavors, LIMITS.flavors),
      notes: text(raw.notes, LIMITS.notes),
      carries,
      category: text(raw.category, LIMITS.category),
      source_ref: text(raw.source_ref, LIMITS.source_ref),
    },
  };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
