import { randomUUID } from "node:crypto";
import type { Pin } from "@/lib/types";
import type { PinsBackend } from "./pins-repo";
import { buildSamplePins } from "./sample-pins";

/**
 * In-memory stand-in for the `pins` table, used only when POSTGRES_URL is not
 * set. Seeded with clearly flagged sample rows. Anything added here lives for
 * the lifetime of the server process and is never presented as live data.
 */
const globalStore = globalThis as typeof globalThis & { __zapPreviewPins?: Pin[] };

function pins(): Pin[] {
  if (!globalStore.__zapPreviewPins) globalStore.__zapPreviewPins = buildSamplePins();
  return globalStore.__zapPreviewPins;
}

export const previewStore: PinsBackend = {
  async list() {
    return [...pins()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async insert(input) {
    const now = new Date().toISOString();
    const pin: Pin = {
      id: randomUUID(),
      ...input,
      created_at: now,
      confirmations: 1,
      last_verified_at: now,
    };
    pins().unshift(pin);
    return pin;
  },

  async update(id, input) {
    const list = pins();
    const index = list.findIndex((p) => p.id === id);
    if (index === -1) return null;
    const current = list[index];
    const next: Pin = {
      ...current,
      name: input.name,
      address: input.address,
      lat: input.lat ?? current.lat,
      lng: input.lng ?? current.lng,
      price: input.price,
      availability: input.availability,
      flavors: input.flavors,
      notes: input.notes,
      neighborhood: input.neighborhood ?? current.neighborhood,
      last_verified_at: new Date().toISOString(),
    };
    if (input.strength !== undefined) next.strength = input.strength;
    if (input.carries !== undefined) next.carries = input.carries;
    list[index] = next;
    return next;
  },

  async remove(id) {
    const list = pins();
    const index = list.findIndex((p) => p.id === id);
    if (index === -1) return false;
    list.splice(index, 1);
    return true;
  },

  async verify(id, input) {
    const list = pins();
    const index = list.findIndex((p) => p.id === id);
    if (index === -1) return null;
    const current = list[index];
    const stockChanged =
      input.availability !== undefined && input.availability !== current.availability;
    const carriesChanged =
      input.carries !== undefined && (input.carries === false) !== (current.carries === false);
    const next: Pin = {
      ...current,
      availability: input.availability ?? current.availability,
      carries: input.carries ?? current.carries,
      confirmations: stockChanged || carriesChanged ? 1 : (current.confirmations ?? 0) + 1,
      last_verified_at: new Date().toISOString(),
    };
    if (input.carries === false) {
      next.price = null;
      next.flavors = null;
      next.strength = null;
    }
    list[index] = next;
    return next;
  },
};
