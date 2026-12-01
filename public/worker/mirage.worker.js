/*
 * Mirage inference worker.
 *
 * Plain classic worker on purpose: the Cactus Emscripten glue is a script that
 * defines a global `createCactus`, so it is loaded with importScripts() rather
 * than bundled. All inference and the ~23 MB download happen here so the page
 * never blocks for the 5–10 s a describe call can take.
 */

const ROOT = new URL("../", self.location.href);
const ENGINE_JS = new URL("engine/cactus.js", ROOT).href;
const ENGINE_WASM = new URL("engine/cactus.wasm", ROOT).href;
const MODEL_URL = new URL("models/mirage.cact", ROOT).href;

const CACTUS_VISION = 4;
const OUT_CAPACITY = 16 * 1024 * 1024;

let Module = null;
let outPtr = 0;
let loading = null;
let engineReady = false;

function post(message, transfer) {
  self.postMessage(message, transfer || []);
}

async function fetchBytes(url, asset) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${asset}: HTTP ${response.status}`);
  const total = Number(response.headers.get("content-length")) || 0;

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    post({ type: "progress", asset, loaded: bytes.length, total: bytes.length });
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    post({ type: "progress", asset, loaded: received, total });
  }

  const bytes = new Uint8Array(received);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

function cstring(text) {
  const bytes = new TextEncoder().encode(text);
  const ptr = Module._malloc(bytes.length + 1);
  Module.HEAPU8.set(bytes, ptr);
  Module.HEAPU8[ptr + bytes.length] = 0;
  return ptr;
}

function lastError() {
  const message = Module.UTF8ToString(Module._cactus_last_error());
  return message || "the engine reported a failure without a message";
}

async function load() {
  const started = performance.now();
  importScripts(ENGINE_JS);

  const wasmBinary = await fetchBytes(ENGINE_WASM, "engine");
  Module = await self.createCactus({ wasmBinary });

  const weights = await fetchBytes(MODEL_URL, "model");
  const weightsPtr = Module._malloc(weights.length);
  if (!weightsPtr) throw new Error("Out of memory while loading the model archive.");
  Module.HEAPU8.set(weights, weightsPtr);
  const code = Module._cactus_load(weightsPtr, BigInt(weights.length));
  Module._free(weightsPtr);
  if (code < 0) throw new Error(`cactus_load failed: ${lastError()}`);
  if (!(Module._cactus_models() & CACTUS_VISION)) {
    throw new Error("The loaded archive is not a Mirage vision model.");
  }

  outPtr = Module._malloc(OUT_CAPACITY);
  if (!outPtr) throw new Error("Out of memory while allocating the output buffer.");

  engineReady = true;
  post({ type: "ready", loadMs: Math.round(performance.now() - started) });
}

function ensureLoaded() {
  if (engineReady) return Promise.resolve();
  if (!loading) {
    loading = load().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

function describe(message) {
  const { id, rgb, width, height, options, language, keywords } = message;
  const pixels = new Uint8Array(rgb);

  const rgbPtr = Module._malloc(pixels.length);
  if (!rgbPtr) throw new Error("Out of memory while uploading the frame.");
  const optsPtr = cstring(JSON.stringify(options || {}));
  const langPtr = language ? cstring(language) : 0;
  const keywordsPtr = keywords ? cstring(keywords) : 0;

  try {
    // Re-read HEAPU8 after every malloc: growing the heap replaces the buffer.
    Module.HEAPU8.set(pixels, rgbPtr);
    const started = performance.now();
    const written = Module._cactus_describe(
      rgbPtr,
      width,
      height,
      optsPtr,
      langPtr,
      keywordsPtr,
      outPtr,
      OUT_CAPACITY,
    );
    const ms = Math.round(performance.now() - started);
    if (written < 0) throw new Error(lastError());
    const json = Module.UTF8ToString(outPtr);
    post({ type: "result", id, json, ms });
  } finally {
    Module._free(rgbPtr);
    Module._free(optsPtr);
    if (langPtr) Module._free(langPtr);
    if (keywordsPtr) Module._free(keywordsPtr);
  }
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.type === "init") {
      await ensureLoaded();
      return;
    }
    if (message.type === "describe") {
      await ensureLoaded();
      describe(message);
    }
  } catch (error) {
    post({
      type: "error",
      id: message && typeof message.id === "number" ? message.id : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
