/*
 * Keeping the page smooth on a small graphics card: 3D that is only idling holds still while the page scrolls,
 * and a slow card is given fewer pixels to fill.
 */

let scrolled = -1e9;
if (typeof window !== "undefined") window.addEventListener("scroll", () => (scrolled = performance.now()), { passive: true });

/** The page is moving right now. */
export const scrolling = () => performance.now() - scrolled < 140;

export const card = { slow: false };
let tell: () => void;
/** Settles once the first screen has timed one frame. The other scenes wait for it before they pick a size. */
export const cardTimed = new Promise<void>((done) => (tell = done));
export function timedCard(ms: number) {
  card.slow = ms > 12;
  tell();
}

/** How much of full sharpness to use for a canvas this big: all of it, unless the card is slow. */
export const sharpness = (w: number, h: number, pixels = 1.1e6) => (card.slow ? Math.min(1, Math.max(0.6, Math.sqrt(pixels / (w * h)))) : 1);
