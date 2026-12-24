/** Geometry for turning what the camera preview shows into the photo that is sent. */

export interface Crop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export const ZOOM_LEVELS = [1, 2, 4] as const;
export type Zoom = (typeof ZOOM_LEVELS)[number];

/** Longest side of the photo sent for identification. */
export const MAX_PHOTO_SIDE = 1600;

/**
 * The part of a video frame that is on screen when the preview fills a view
 * with `object-fit: cover` and is scaled up by `zoom` around its center.
 */
export function visibleCrop(
  videoWidth: number,
  videoHeight: number,
  viewWidth: number,
  viewHeight: number,
  zoom: number,
): Crop {
  const scale = Math.max(viewWidth / videoWidth, viewHeight / videoHeight) * Math.max(1, zoom);
  const sw = Math.min(videoWidth, viewWidth / scale);
  const sh = Math.min(videoHeight, viewHeight / scale);
  return {
    sx: Math.round((videoWidth - sw) / 2),
    sy: Math.round((videoHeight - sh) / 2),
    sw: Math.round(sw),
    sh: Math.round(sh),
  };
}

/** Scales a size down (never up) so its longest side fits `max`. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const ratio = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}
