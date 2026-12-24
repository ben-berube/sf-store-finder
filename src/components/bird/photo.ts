import { MAX_PHOTO_SIDE, fitWithin, visibleCrop, type Crop } from "@/lib/bird/frame";

const JPEG_QUALITY = 0.88;
export const THUMB_SIDE = 240;

function draw(source: CanvasImageSource, crop: Crop, maxSide: number, quality: number): string {
  const size = fitWithin(crop.sw, crop.sh, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  context.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size.width, size.height);
  return canvas.toDataURL("image/jpeg", quality);
}

/** The frame exactly as framed on screen, zoom included. */
export function captureFrame(video: HTMLVideoElement, zoom: number): string {
  const view = video.getBoundingClientRect();
  const crop = visibleCrop(video.videoWidth, video.videoHeight, view.width, view.height, zoom);
  return draw(video, crop, MAX_PHOTO_SIDE, JPEG_QUALITY);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That file isn't a photo this browser can open."));
    image.src = src;
  });
}

function whole(image: HTMLImageElement): Crop {
  return { sx: 0, sy: 0, sw: image.naturalWidth, sh: image.naturalHeight };
}

/** A picked photo, resized and re-encoded as JPEG (iOS hands over HEIC as JPEG already). */
export async function fileToPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    return draw(image, whole(image), MAX_PHOTO_SIDE, JPEG_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function thumbnail(photo: string): Promise<string> {
  const image = await loadImage(photo);
  return draw(image, whole(image), THUMB_SIDE, 0.7);
}
