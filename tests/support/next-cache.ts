/**
 * Stand-in for `next/cache` under `node --test`, where there is no Next.js
 * data cache: the loader runs every time it is asked.
 */
export function unstable_cache<Args extends unknown[], Result>(
  load: (...args: Args) => Promise<Result>
): (...args: Args) => Promise<Result> {
  return load;
}
