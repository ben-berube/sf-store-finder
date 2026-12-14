/**
 * Lets `node --test` load the app's TypeScript modules directly (Node strips
 * the types), without a bundler or a test framework. It teaches Node the
 * things the Next.js build does for us: the "@/…" alias, extensionless
 * relative imports, JSON imports, and extensionless deep imports of packages
 * that have no export map ("next/server").
 *
 * It also swaps two packages that need a deployment behind them for in-process
 * stand-ins, so API routes can run under test: `@vercel/postgres` becomes a
 * real Postgres compiled to WebAssembly (PGlite), and `next/cache` becomes a
 * pass-through.
 */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolvePath(ROOT, "src");
const EXTENSIONS = [".ts", ".mjs", ".js", ".json"];
const STAND_INS = {
  "@vercel/postgres": resolvePath(ROOT, "tests/support/postgres.ts"),
  "next/cache": resolvePath(ROOT, "tests/support/next-cache.ts"),
};

function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

function localTarget(specifier, parentURL) {
  // Packages resolve their own files; the hooks see their require() calls too.
  if (parentURL?.includes("/node_modules/")) return null;
  if (Object.hasOwn(STAND_INS, specifier)) return STAND_INS[specifier];
  if (specifier.startsWith("@/")) return resolvePath(SRC, specifier.slice(2));
  if (specifier.startsWith(".") && parentURL?.startsWith("file:")) {
    return resolvePath(dirname(fileURLToPath(parentURL)), specifier);
  }
  return null;
}

function resolvePackage(specifier, context, nextResolve) {
  try {
    return nextResolve(specifier, context);
  } catch (error) {
    const bare = !/^(\.|\/|[a-z]+:)/i.test(specifier);
    if (!bare || error?.code !== "ERR_MODULE_NOT_FOUND") throw error;
    return nextResolve(specifier + ".js", context);
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = localTarget(specifier, context.parentURL);
    const file =
      target && (isFile(target) ? target : EXTENSIONS.map((ext) => target + ext).find(isFile));

    if (file?.endsWith(".json")) {
      return {
        url: pathToFileURL(file).href,
        format: "json",
        importAttributes: { type: "json" },
        shortCircuit: true,
      };
    }

    const resolved = resolvePackage(file ? pathToFileURL(file).href : specifier, context, nextResolve);
    // The app's package.json has no "type", so say outright that its .ts files are ES modules.
    return resolved.url.endsWith(".ts") && !resolved.url.includes("/node_modules/")
      ? { ...resolved, format: "module-typescript" }
      : resolved;
  },
});
