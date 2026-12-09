// Right-click / long-press menu on Keikat rows (contract "Manual hot-day marks", 2026-12-09): the
// pure parts (timings, placement, items), so they are testable without React.
import type { HotDayMarkAction } from './queries';

/** How long a touch must be held to open the menu (ms). */
export const LONG_PRESS_MS = 500;
/** A touch that moves further than this (px) is a scroll, not a long-press. */
export const LONG_PRESS_SLOP = 10;
/** A click this soon (ms) after a long-press belongs to it (cancelled). */
export const CLICK_AFTER_PRESS_MS = 800;
/** Minimum distance from the viewport edge (px). */
const EDGE = 8;

/**
 * Where the menu goes: at the pointer, moved left / up so the whole menu stays on screen (opens
 * upwards when there is no room below the pointer). Pure, so it is testable.
 */
export function placeMenu(
  point: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(point.x, viewport.width - size.width - EDGE));
  const fitsBelow = point.y + size.height <= viewport.height - EDGE;
  const top = fitsBelow ? point.y : Math.max(EDGE, Math.min(point.y - size.height, viewport.height - size.height - EDGE));
  return { left, top };
}

/** The menu items for a date: hot → "Mark not hot", else "Mark hot"; "Reset" only when marked. */
export function hotDayMenuItems(hot: boolean, marked: boolean): HotDayMarkAction[] {
  return [hot ? 'notHot' : 'hot', ...(marked ? (['reset'] as const) : [])];
}

