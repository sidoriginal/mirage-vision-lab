/**
 * Fetches the Cactus browser engine and the Mirage weights into public/.
 * Idempotent: existing files of a plausible size are left alone.
 *
 *   bun run fetch:assets
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

const FILES = [
  {
    path: "public/engine/cactus.js",
    url: "https://huggingface.co/Cactus-Compute/cactus/resolve/main/releases/4.0.0/wasm/cactus.js",
    minBytes: 40_000,
  },
  {
    path: "public/engine/cactus.wasm",
    url: "https://huggingface.co/Cactus-Compute/cactus/resolve/main/releases/4.0.0/wasm/cactus.wasm",
    minBytes: 1_000_000,
  },
  {
    path: "public/models/mirage.cact",
    url: "https://huggingface.co/Cactus-Compute/mirage/resolve/main/mirage.cact",
    minBytes: 20_000_000,
  },
  {
    path: "public/samples/stop-sign.jpg",
    url: "https://cactuscompute.com/mirage/coco-231049.jpg",
    minBytes: 20_000,
  },
];

async function sizeOf(path) {
  try {
    const info = await stat(`${root}${path}`);
    return info.size;
  } catch {
    return 0;
  }
}

let failed = false;
for (const file of FILES) {
  const existing = await sizeOf(file.path);
  if (existing >= file.minBytes) {
    console.log(`✓ ${file.path} (${(existing / 1048576).toFixed(1)} MB) already present`);
    continue;
  }
  console.log(`↓ ${file.path}`);
  try {
    const response = await fetch(file.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < file.minBytes) throw new Error(`unexpected size ${bytes.length}`);
    await mkdir(dirname(`${root}${file.path}`), { recursive: true });
    await writeFile(`${root}${file.path}`, bytes);
    console.log(`  saved ${(bytes.length / 1048576).toFixed(1)} MB`);
  } catch (error) {
    failed = true;
    console.error(`  failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failed) {
  console.error("\nSome assets are missing — the app will not run until they are fetched.");
  process.exitCode = 1;
}
