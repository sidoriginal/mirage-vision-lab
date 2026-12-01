/**
 * Protocol between the React app and public/worker/mirage.worker.js.
 * The worker is plain JS (it uses importScripts for the Emscripten glue).
 */
export interface InitRequest {
  type: "init";
}

export interface DescribeRequest {
  type: "describe";
  id: number;
  rgb: ArrayBuffer;
  width: number;
  height: number;
  options: Record<string, unknown>;
  language: string | null;
  keywords: string | null;
}

export type WorkerRequest = InitRequest | DescribeRequest;

export interface ProgressMessage {
  type: "progress";
  asset: "engine" | "model";
  loaded: number;
  total: number;
}

export interface ReadyMessage {
  type: "ready";
  loadMs: number;
}

export interface ResultMessage {
  type: "result";
  id: number;
  json: string;
  ms: number;
}

export interface ErrorMessage {
  type: "error";
  id?: number;
  message: string;
}

export type WorkerResponse = ProgressMessage | ReadyMessage | ResultMessage | ErrorMessage;
