import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "starting" | "live" | "error";
export type Facing = "user" | "environment";

function explain(err: unknown): string {
  if (!(err instanceof Error)) return "The camera could not be started.";
  switch (err.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Camera permission was denied. Allow camera access for this site in the browser, then try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No camera matched the request.";
    case "NotReadableError":
      return "The camera is busy in another app or tab.";
    default:
      return err.message || "The camera could not be started.";
  }
}

export function useCamera() {
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const streamRef = useRef<MediaStream | null>(null);
  const ticketRef = useRef(0);

  const stop = useCallback(() => {
    ticketRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    setStatus("idle");
    setError(null);
  }, []);

  const start = useCallback(async (mode: Facing) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setError("This browser has no camera API (getUserMedia).");
      return;
    }
    const ticket = ++ticketRef.current;
    setStatus("starting");
    setError(null);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    setStream(null);

    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (ticket !== ticketRef.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = next;
      setStream(next);
      // A device that is unplugged, grabbed by another app or released by the OS
      // must not leave the stage showing a frozen frame as if it were live.
      next.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => {
          if (streamRef.current !== next) return;
          streamRef.current = null;
          setStream(null);
          setStatus("error");
          setError("The camera stopped. Press Start camera to reconnect.");
        });
      });
      // Report the camera we actually got: a laptop usually has no rear camera,
      // and browsers may ignore the requested facing mode.
      const reported = next.getVideoTracks()[0]?.getSettings().facingMode;
      setFacing(reported === "user" || reported === "environment" ? reported : mode);
      setStatus("live");
    } catch (err) {
      if (ticket !== ticketRef.current) return;
      setStatus("error");
      setError(explain(err));
    }
  }, []);

  const switchFacing = useCallback(() => {
    void start(facing === "user" ? "environment" : "user");
  }, [facing, start]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  return { status, error, stream, facing, start, stop, switchFacing };
}
