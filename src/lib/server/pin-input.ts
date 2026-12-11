import { findNeighborhood } from "@/lib/neighborhoods";
import { AVAILABILITIES, type Availability, type VerifyInput } from "@/lib/types";

/** A validated, normalized sighting ready to be written. */
export interface PinInput {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  price: string | null;
  availability: Availability | null;
  flavors: string | null;
  notes: string | null;
  neighborhood: string | null;
  strength: string | null;
  carries: boolean | null;
  category: string | null;
  source: string | null;
}

/**
 * An update. The original columns are replaced wholesale, exactly as the PUT
 * route always did. The additive columns are only touched when the client
 * sends them, so older clients never wipe data they do not know about.
 */
export interface PinUpdate {
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  price: string | null;
  availability: Availability | null;
  flavors: string | null;
  notes: string | null;
  neighborhood: string | null;
  strength?: string | null;
  carries?: boolean | null;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): Parsed<never> => ({ ok: false, error });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function coordinate(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit
    ? value
    : null;
}

function availability(value: unknown): Parsed<Availability | null> {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  if (typeof value === "string" && (AVAILABILITIES as readonly string[]).includes(value)) {
    return { ok: true, value: value as Availability };
  }
  return fail("availability must be in_stock, limited, or out_of_stock");
}

/** Stock on the shelf means the store carries the product. */
function onShelf(value: Availability | null | undefined): boolean {
  return value === "in_stock" || value === "limited";
}

function neighborhoodFor(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null) return null;
  return findNeighborhood(lat, lng)?.short ?? null;
}

export function parseNewPin(body: unknown): Parsed<PinInput> {
  if (!isRecord(body)) return fail("name, lat, and lng are required");

  const name = text(body.name, 160);
  const lat = coordinate(body.lat, 90);
  const lng = coordinate(body.lng, 180);
  if (!name || lat === null || lng === null) {
    return fail("name, lat, and lng are required");
  }

  const stock = availability(body.availability);
  if (!stock.ok) return stock;

  const pin: PinInput = {
    name,
    address: text(body.address, 300),
    lat,
    lng,
    price: text(body.price, 40),
    availability: stock.value,
    flavors: text(body.flavors, 400),
    notes: text(body.notes, 600),
    neighborhood: neighborhoodFor(lat, lng),
    strength: text(body.strength, 40),
    carries: typeof body.carries === "boolean" ? body.carries : null,
    category: text(body.category, 60),
    source: text(body.source, 120),
  };
  if (pin.carries === false) {
    // Nothing to price or list at a store that does not carry the product.
    // Stored as out of stock so the original CHECK constraint still holds.
    pin.availability = "out_of_stock";
    pin.price = null;
    pin.flavors = null;
    pin.strength = null;
  } else if (onShelf(pin.availability)) {
    pin.carries = true;
  }
  return { ok: true, value: pin };
}

export function parsePinUpdate(body: unknown): Parsed<PinUpdate> {
  if (!isRecord(body)) return fail("name is required");

  const name = text(body.name, 160);
  if (!name) return fail("name is required");

  const stock = availability(body.availability);
  if (!stock.ok) return stock;

  const lat = coordinate(body.lat, 90);
  const lng = coordinate(body.lng, 180);

  const update: PinUpdate = {
    name,
    address: text(body.address, 300),
    lat,
    lng,
    price: text(body.price, 40),
    availability: stock.value,
    flavors: text(body.flavors, 400),
    notes: text(body.notes, 600),
    neighborhood: neighborhoodFor(lat, lng),
  };
  if ("strength" in body) update.strength = text(body.strength, 40);
  if ("carries" in body) {
    update.carries = typeof body.carries === "boolean" ? body.carries : null;
  }
  if (update.carries === false) {
    update.availability = "out_of_stock";
    update.price = null;
    update.flavors = null;
    update.strength = null;
  } else if (onShelf(update.availability)) {
    update.carries = true;
  }
  return { ok: true, value: update };
}

export function parseVerify(body: unknown): Parsed<VerifyInput> {
  if (body === undefined || body === null) return { ok: true, value: {} };
  if (!isRecord(body)) return fail("Invalid verification");

  const stock = availability(body.availability);
  if (!stock.ok) return stock;

  const input: VerifyInput = {};
  if (stock.value) input.availability = stock.value;
  if (typeof body.carries === "boolean") input.carries = body.carries;

  if (input.carries === false) input.availability = "out_of_stock";
  else if (onShelf(input.availability)) input.carries = true;
  return { ok: true, value: input };
}
