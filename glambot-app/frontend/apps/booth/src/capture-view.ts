import { sessionTip } from '@photobooth/shared';

import type { SessionSnapshot } from './booth-session/snapshot';
import { ALL_ANGLES_DONE, NICE, robotOn } from './booth-session/steps';
import { get, set, type BoothState } from './store';
import { voice } from './voice';

/**
 * What the capture screens show between the robot's reports (the Langkah table writes the phase on
 * the snapshot): the 3-2-1 to Go's shutter, "Jepret!" with flash and frozen frame, the cheer with
 * the new photo swapped in once decoded, and the Siap countdown digits.
 */

/** Counts down to the armed shutter; one at a time. */
let ticker: ReturnType<typeof setInterval> | undefined;

function setCapture(p: Partial<BoothState['capture']>) {
  set({ capture: { ...get().capture, ...p } });
}
function cd(v: number | 'snap') {
  const c = get().capture;
  setCapture({ cd: v, cdKey: (c.cdKey ?? 0) + 1 });
}
function flash() {
  setCapture({ flashKey: (get().capture.flashKey ?? 0) + 1 });
}

/** Resolves once the image is decoded (or failed / timed out). */
export function preload(url: string, ms: number) {
  return new Promise<void>((res) => {
    const img = new Image();
    img.onload = img.onerror = () => res();
    setTimeout(res, ms);
    img.src = url;
  });
}

export function stopCapture() {
  clearInterval(ticker);
  ticker = undefined;
}

/** 3-2-1 from Go's shutter deadline (not from when the report arrived), then "Jepret!". */
function countTo(shutterAt: number, s: SessionSnapshot) {
  stopCapture();
  let lastCd: number | null = null;
  ticker = setInterval(() => {
    const left = shutterAt - Date.now();
    if (left <= 0) {
      stopCapture();
      // Go fires the shutter now: "Jepret!", flash, freeze the live frame.
      setCapture({ freeze: true });
      cd('snap');
      flash();
      voice('snap_' + sessionTip(s.id, s.capture.angle ?? 0, 0, s.plan.shotsPerAngle)[3], true);
      return;
    }
    const digit = left > 2000 ? 3 : left > 1000 ? 2 : 1;
    if (digit !== lastCd) {
      lastCd = digit;
      cd(digit);
      voice(['satu', 'dua', 'tiga'][digit - 1], digit !== 3);
    }
  }, 50);
}

/** The cheer's voice clip: `sess_nice_<n>` for the n-th line (≤2s, the bubble shows 2s). */
function cheerVoice(s: SessionSnapshot): string {
  if (s.status === 'RETAKE') return 'sess_retake_ok';
  if (s.capture.message === ALL_ANGLES_DONE) return 'sess_done';
  return `sess_nice_${NICE.indexOf(s.capture.message ?? '') + 1}`;
}

/** Show the snapshot `next` on the capture screens; `prev` is the one shown before. */
export function showCapture(prev: SessionSnapshot | null, next: SessionSnapshot) {
  const c = next.capture;
  const before = prev?.id === next.id && robotOn(prev.status) && prev.status !== 'READY' ? prev.capture : null;
  if (next.status === 'READY') {
    stopCapture();
    if (c.readyLeft !== undefined) set({ readyCd: c.readyLeft, readyTotal: c.readyTotal ?? c.readyLeft });
    return;
  }
  if (!robotOn(next.status)) {
    stopCapture();
    if (before) setCapture({ freeze: false, shotUrl: null, cd: null });
    return;
  }
  const phase = c.phase ?? 'move';
  const patch: Partial<BoothState['capture']> = { angle: c.angle ?? 0, shot: 1, phase, message: c.message ?? '', prepEnd: c.prepEnd ?? undefined };
  // A new shoot (or retake) starts on the live view.
  if (!before) Object.assign(patch, { cd: null, shotUrl: null, freeze: false });
  if ((c.shutterAt ?? null) !== (before?.shutterAt ?? null)) {
    stopCapture();
    if (c.shutterAt) countTo(c.shutterAt, next);
  }
  if (phase === 'nice' && (before?.phase !== 'nice' || before.message !== c.message)) {
    // No "Jepret!" seen (the shutter fired between two reads): flash now.
    if (!get().capture.freeze) flash();
    voice(cheerVoice(next));
    patch.cd = null;
    // The cheer shows at once over the frozen frame; the real photo swaps in once decoded (no blank gap).
    const last = next.photos.at(-1);
    if (last)
      void preload(last.previewUrl, 3000).then(() => {
        const now = get().session;
        if (now?.id === next.id && now.capture.phase === 'nice') setCapture({ shotUrl: last.previewUrl, freeze: false });
      });
  }
  if (phase !== 'nice' && before?.phase === 'nice') patch.shotUrl = null;
  // Moving or getting ready: the live view (a shot that never arrived is given up).
  if (phase === 'move' || phase === 'prep') Object.assign(patch, { freeze: false, cd: null });
  setCapture(patch);
}
