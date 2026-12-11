/**
 * Lets `node --test` load the app's TypeScript modules directly (Node strips
 * the types), without a bundler or a test framework. It teaches Node the three
 * things the Next.js build does for us: the "@/…" alias, extensionless
 * relative imports, and JSON imports.
 */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = resolvePath(dirname(fileURLToPath(import.meta.url)), "../src");
const EXTENSIONS = [".ts", ".mjs", ".js", ".json"];

function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

function localTarget(specifier, parentURL) {
  if (specifier.startsWith("@/")) return resolvePath(SRC, specifier.slice(2));
  if (specifier.startsWith(".") && parentURL?.startsWith("file:")) {
    return resolvePath(dirname(fileURLToPath(parentURL)), specifier);
  }
  return null;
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

    const resolved = nextResolve(file ? pathToFileURL(file).href : specifier, context);
    // The app's package.json has no "type", so say outright that its .ts files are ES modules.
    return resolved.url.endsWith(".ts") && !resolved.url.includes("/node_modules/")
      ? { ...resolved, format: "module-typescript" }
      : resolved;
  },
});
