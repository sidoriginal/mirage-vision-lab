import type { Frame } from "./types";

type Media = HTMLImageElement | HTMLVideoElement;

export function mediaSize(media: Media): { width: number; height: number } {
  if (media instanceof HTMLVideoElement) {
    return { width: media.videoWidth, height: media.videoHeight };
  }
  return { width: media.naturalWidth, height: media.naturalHeight };
}

export function mediaReady(media: Media | null): media is Media {
  if (!media) return false;
  const { width, height } = mediaSize(media);
  return width > 1 && height > 1;
}

/** Draws the current frame at `maxEdge` (long edge) and returns packed RGB, no alpha. */
export function frameFromMedia(media: Media, maxEdge: number): Frame {
  const { width: nw, height: nh } = mediaSize(media);
  if (nw < 2 || nh < 2) throw new Error("That frame has no pixels yet — try again once the preview is visible.");

  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * scale));
  const height = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser did not give us a 2D canvas.");
  ctx.drawImage(media, 0, 0, width, height);

  const { data } = ctx.getImageData(0, 0, width, height);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    rgb[j++] = data[i];
    rgb[j++] = data[i + 1];
    rgb[j++] = data[i + 2];
  }
  return { rgb, width, height };
}

/** Small JPEG preview kept in history. */
export async function thumbnailOf(media: Media, maxEdge = 720): Promise<Blob | null> {
  const { width: nw, height: nh } = mediaSize(media);
  if (nw < 2 || nh < 2) return null;
  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(nw * scale));
  canvas.height = Math.max(1, Math.round(nh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.72));
}

export function loadImageFile(file: File): Promise<{ url: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ url, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be decoded as an image."));
    };
    img.src = url;
  });
}
