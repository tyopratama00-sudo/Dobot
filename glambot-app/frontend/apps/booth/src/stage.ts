import type { BoothOrientation } from '@photobooth/shared';

/** The booth UI is laid out on a fixed 1920×1080 stage (1080×1920 in portrait), scaled to the viewport. */
export const STAGE_W = 1920;
export const STAGE_H = 1080;

/** Horizontal padding of `.scr` (packages/ui prototype.css: `padding: 56px 72px`). */
export const SCREEN_PAD_X = 72;

/** Width available to a screen's content inside the `.scr` padding. */
export const SCREEN_CONTENT_W = STAGE_W - 2 * SCREEN_PAD_X;

/** Stage size for the admin's Tampilan Layar: portrait turns the stage upright. */
export function stageSize(orientation: BoothOrientation | undefined): { w: number; h: number } {
  return orientation === 'portrait' ? { w: STAGE_H, h: STAGE_W } : { w: STAGE_W, h: STAGE_H };
}
