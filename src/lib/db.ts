import { sql } from "@vercel/postgres";

export { sql };

/**
 * Creates the pins table if it doesn't already exist.
 * Called from the setup script or can be called on first request.
 */
export async function ensurePinsTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS pins (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      price TEXT,
      availability TEXT CHECK (availability IN ('in_stock', 'limited', 'out_of_stock')),
      flavors TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
}
