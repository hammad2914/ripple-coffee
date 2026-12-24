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
let timed = Infinity;
/** Settles once the first screen has timed one frame. The other scenes wait for it before they pick a size. */
export const cardTimed = new Promise<void>((done) => (tell = done));
export function timedCard(ms: number) {
  card.slow = ms > 12;
  timed = performance.now();
  tell();
}

/** How much of full sharpness to use for a canvas this big: all of it, unless the card is slow. */
export const sharpness = (w: number, h: number, pixels = 1.1e6) => (card.slow ? Math.min(1, Math.max(0.6, Math.sqrt(pixels / (w * h)))) : 1);

/*
 * Getting a 3D scene ready can hold up the page, so they take turns. The first screen has the page to itself until
 * its opening is over. After that the others go one by one while nobody is scrolling, and whatever is on screen goes first.
 */

const OPENING = 3800;
type Turn = { el: Element; mount: () => void };
const line: Turn[] = [];
let busy = 0, timer: ReturnType<typeof setTimeout> | undefined;

/** Say that something is being made ready (1) or is done (-1). */
export const working = (n: 1 | -1) => void (busy += n);

function next() {
  timer = undefined;
  if (!busy) {
    const at = line.findIndex(({ el }) => {
      const r = el.getBoundingClientRect();
      return r.top < window.innerHeight * 0.98 && r.bottom > 0;
    });
    const calm = performance.now() - timed > OPENING && performance.now() - scrolled > 500;
    if (at >= 0 || calm) line.splice(Math.max(at, 0), 1)[0]?.mount();
  }
  if (line.length) timer = setTimeout(next, 120);
}

/** Resolves when the graphics card has finished everything asked of it so far, so work never piles up on it. */
export async function caughtUp(context: RenderingContext | null) {
  const gl = context as WebGL2RenderingContext;
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const until = performance.now() + 2000;
  do await new Promise((r) => setTimeout(r, 16));
  while (mark && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED && performance.now() < until);
  gl.deleteSync(mark);
}

/**
 * Keeps a scene from sending pictures faster than the card can finish them. Unfinished ones pile up unseen, and the
 * whole page then stops until the pile is cleared. Skip the frame when `behind`, and call `sent` after drawing one.
 */
export function pace(context: RenderingContext | null) {
  const gl = context as WebGL2RenderingContext, marks: WebGLSync[] = [];
  return {
    behind() {
      while (marks.length && gl.getSyncParameter(marks[0], gl.SYNC_STATUS) !== gl.UNSIGNALED) gl.deleteSync(marks.shift()!);
      return marks.length > 1;
    },
    sent() {
      const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (mark) marks.push(mark);
    },
  };
}

/** Runs `mount` when it's this section's turn. Returns the way to undo it, whether or not it has run. */
export function inTurn(el: Element, mount: () => () => void) {
  let undo: (() => void) | undefined;
  const turn = { el, mount: () => void (undo = mount()) };
  line.push(turn);
  timer ??= setTimeout(next, 0);
  return () => {
    const i = line.indexOf(turn);
    if (i >= 0) line.splice(i, 1);
    undo?.();
  };
}
