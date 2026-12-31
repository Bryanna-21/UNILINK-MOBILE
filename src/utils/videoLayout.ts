// How tall a video's box should be. Pure, so it is tested on its own.
// A video player cannot be asked for a clip's true shape reliably (phones store portrait clips rotated, and the player
// reports the raw frame), so the shape is recorded by the server when the video is uploaded and passed in here. Older posts
// have no recorded shape and keep the fixed-height box they always had.

export const MIN_ASPECT = 9 / 16; // the tallest a box may be: a phone-portrait video
export const MAX_ASPECT = 2; // the widest: anything wider is a thin strip, so the video is letterboxed instead

export function aspectFromSize(width?: number | null, height?: number | null): number | null {
  const w = Number(width);
  const h = Number(height);
  return w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) ? w / h : null;
}

export function clampAspect(aspect: number): number {
  return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, aspect));
}

// What the player box should be: a shape that follows the video (never taller than `maxShare` of the screen), or the old fixed
// height when the shape is not known.
export function videoBox(aspect: number | null | undefined, fixedHeight: number, screenHeight: number, maxShare = 0.7) {
  if (!aspect || !(aspect > 0)) return { kind: 'fixed' as const, height: fixedHeight };
  return { kind: 'shaped' as const, aspectRatio: clampAspect(aspect), maxHeight: Math.round(screenHeight * maxShare) };
}
