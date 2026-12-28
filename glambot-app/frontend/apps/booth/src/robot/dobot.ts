import type { RobotConfig, RobotDetection } from '../api/client';
import type { RobotPort } from '../booth-session/session';
import type { RobotObservation } from '../booth-session/steps';
import { photoPose } from '../capture-pose';

/** What the booth can read about the Dobot and the photos it shoots. */
export interface DobotReadings {
  /** Flask /detection; null when Flask cannot be reached. */
  detection(): Promise<RobotDetection | null>;
  /** Go /api/robot/config (the shutter timer); null when it cannot be read. */
  config(): Promise<RobotConfig | null>;
  /** Pull the Go session photos into the snapshot, a new one filed under pose `angle`; the photo count after. */
  refreshPhotos(angle?: number): Promise<number>;
  photoCount(): number;
  /** The robot sequence knows how many poses the package has. */
  setPlanAngles(total: number): void;
  planAngles(): number;
  /** Resolves once the newest photo is decoded on screen (or gave up): the cheer stays up until then. */
  photoShown(): Promise<void>;
  /** The customer's words for a failure of the watch itself. */
  failureMessage(e: unknown): string;
  /** Dev speed-up of the polling and the cheer (System screen); 1 unless set. */
  timeScale?: () => number;
}

/** How often the robot and the photos are read. */
const POLL_MS = 250;
/** The cheer over a new photo stays this long before the next pose shows. */
const CHEER_MS = 2000;
/** A shutter whose photo has not arrived by then is given up: the live view comes back. */
const SHOT_LOST_MS = 8000;

class Stopped extends Error {}

/**
 * The robot port of the real booth. The dobot sequence runs on its own (enabled by `begin`):
 * it moves through the presets and Go auto-captures at each one. This only observes Flask
 * /detection, Go /api/robot/config and the session photos, and reports what changed.
 */
export function dobotWatcher(r: DobotReadings): RobotPort {
  return {
    watch(shoot, report) {
      let stopped = false;
      const wait = (ms: number) =>
        new Promise<void>((res, rej) => setTimeout(() => (stopped ? rej(new Stopped()) : res()), ms * (r.timeScale?.() ?? 1)));
      const tell = async (o: RobotObservation) => {
        if (stopped) throw new Stopped();
        await report(o);
      };
      void observe(r, shoot.retakeAngle, wait, tell).catch(async (e) => {
        if (e instanceof Stopped || stopped) return;
        console.warn('[booth] capture failed:', e);
        await report({ type: 'robot_failed', userMessage: r.failureMessage(e) });
      });
      return () => void (stopped = true);
    },
  };
}

async function observe(r: DobotReadings, retakeAngle: number | null, wait: (ms: number) => Promise<void>, tell: (o: RobotObservation) => Promise<void>) {
  let seenActive = false;
  const count0 = r.photoCount();
  let count = count0;
  /** Robot pose index (1-based) whose shutter is armed, and when Go fires it. */
  let armedKey: number | null = null;
  let shutterAt: number | null = null;
  /** The pose whose shutter last fired; its photo is filed under it, and it is not armed again. */
  let firedKey: number | null = null;
  let shotIndex: number | null = null;
  /** When the shutter fired; non-null until the photo arrives (or is given up). */
  let snapAt: number | null = null;
  /** The pose last reported, so polling reports each change once. */
  let lastPose = '';
  for (;;) {
    await wait(POLL_MS);
    // Go fires the shutter now ("Jepret!" on screen).
    if (shutterAt !== null && Date.now() >= shutterAt) {
      firedKey = armedKey;
      shotIndex = armedKey;
      shutterAt = null;
      snapAt = Date.now();
    }
    const [det, rc] = await Promise.all([r.detection(), r.config()]);
    const seq = det?.sequence;
    if (seq?.total) r.setPlanAngles(seq.total);
    const total = r.planAngles();
    const robotAngle = photoPose(null, seq?.index, total);
    const n = await r.refreshPhotos(photoPose(shotIndex, seq?.index, total));
    const robotState = det?.fsm_state;
    if (robotState === 'MOVING' || robotState === 'TRACKING' || robotState === 'CAPTURING' || rc?.auto_capture_active) seenActive = true;
    const angle = retakeAngle ?? robotAngle ?? Math.min(total - 1, n);

    if (n > count) {
      count = n;
      shotIndex = null;
      firedKey = armedKey;
      shutterAt = null;
      snapAt = null;
      lastPose = '';
      await tell({ type: 'photo_arrived', angle });
      await Promise.all([wait(CHEER_MS), r.photoShown()]);
      continue;
    }
    // Shot failed or never arrived: back to the pose (the live view comes back).
    if (snapAt !== null && Date.now() - snapAt > SHOT_LOST_MS) snapAt = null;

    const done =
      det?.session_stopped ||
      (seenActive && (seq?.complete || robotState === 'DONE')) ||
      (!det && (retakeAngle === null ? n >= total : n > count0));
    if (done) return void (await tell({ type: 'sequence_done' }));

    // 3-2-1 only from Go's timer, once per pose. Robot moves and the prep window show no digits.
    const key = seq?.index ?? -(n + 1);
    const leftMs = rc?.auto_capture_active ? rc.auto_capture_remaining_ms : 0;
    if (key !== firedKey && leftMs > 0 && (shutterAt === null || key !== armedKey)) {
      armedKey = key;
      shutterAt = Date.now() + leftMs;
      lastPose = '';
      await tell({ type: 'shutter_armed', at: shutterAt });
      continue;
    }
    if (shutterAt === null && snapAt === null) {
      const phase = robotState === 'TRACKING' || robotState === 'CAPTURING' || rc?.auto_capture_active ? 'prep' : 'move';
      const prepEnd = robotState === 'TRACKING' && seq ? Date.now() + seq.seconds_left * 1000 : null;
      const pose = `${phase}-${angle}-${prepEnd === null ? '' : Math.round(prepEnd / 1000)}`;
      if (pose !== lastPose) {
        lastPose = pose;
        await tell({ type: 'robot_pose', phase, angle, prepEnd });
      }
    }
  }
}
