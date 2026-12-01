import type { Frame, MirageResult } from "./types";
import type { WorkerRequest, WorkerResponse } from "./workerProtocol";

export type EnginePhase = "idle" | "loading" | "ready" | "error";

export interface EngineProgress {
  asset: "engine" | "model";
  loaded: number;
  total: number;
}

export interface MirageClientHandlers {
  onProgress(progress: EngineProgress): void;
  onPhase(phase: EnginePhase, message?: string): void;
}

interface Pending {
  resolve(value: { result: MirageResult; ms: number }): void;
  reject(error: Error): void;
}

export class MirageClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((error: Error) => void) | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private handlers: MirageClientHandlers;

  constructor(handlers: MirageClientHandlers) {
    this.handlers = handlers;
  }

  /** Spawns the worker once and loads engine + weights. Safe to call repeatedly. */
  init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    const worker = new Worker(`${import.meta.env.BASE_URL}worker/mirage.worker.js`);
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.handle(event.data);
    worker.onerror = (event) => {
      const message = event.message || "The inference worker stopped unexpectedly.";
      this.handlers.onPhase("error", message);
      this.failAll(new Error(message));
    };
    this.worker = worker;

    this.handlers.onPhase("loading");
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    worker.postMessage({ type: "init" } satisfies WorkerRequest);
    return this.readyPromise;
  }

  private handle(message: WorkerResponse): void {
    switch (message.type) {
      case "progress":
        this.handlers.onProgress(message);
        break;

      case "ready":
        this.handlers.onPhase("ready");
        this.resolveReady?.();
        this.resolveReady = null;
        this.rejectReady = null;
        break;

      case "result": {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (!pending) break;
        try {
          pending.resolve({ result: JSON.parse(message.json) as MirageResult, ms: message.ms });
        } catch {
          pending.reject(new Error("Mirage returned a record that is not valid JSON."));
        }
        break;
      }

      case "error": {
        const error = new Error(message.message);
        if (typeof message.id === "number") {
          const pending = this.pending.get(message.id);
          this.pending.delete(message.id);
          pending?.reject(error);
        } else {
          this.handlers.onPhase("error", message.message);
          this.failAll(error);
        }
        break;
      }
    }
  }

  private failAll(error: Error): void {
    this.rejectReady?.(error);
    this.resolveReady = null;
    this.rejectReady = null;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  async describe(
    frame: Frame,
    options: Record<string, unknown>,
    language: string | null,
    keywords: string | null,
  ): Promise<{ result: MirageResult; ms: number }> {
    await this.init();
    const worker = this.worker;
    if (!worker) throw new Error("The inference worker is not available.");

    const id = this.nextId++;
    const buffer = frame.rgb.buffer;
    if (!(buffer instanceof ArrayBuffer)) throw new Error("Unexpected frame buffer type.");

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(
        {
          type: "describe",
          id,
          rgb: buffer,
          width: frame.width,
          height: frame.height,
          options,
          language,
          keywords,
        } satisfies WorkerRequest,
        [buffer],
      );
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.failAll(new Error("The engine was shut down."));
  }
}
