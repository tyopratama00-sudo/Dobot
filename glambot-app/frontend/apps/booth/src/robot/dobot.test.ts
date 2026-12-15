import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { RobotConfig, RobotDetection } from '../api/client';
import type { RobotObservation } from '../booth-session/steps';
import { dobotWatcher } from './dobot';

/** Flask /detection, Go /api/robot/config and the Go session photos, as the booth reads them. */
function fakeDobot() {
  const state = {
    detection: null as RobotDetection | null,
    config: null as RobotConfig | null,
    photos: 0,
    /** The next photo pull finds this many photos. */
    arriving: null as number | null,
    fail: null as Error | null,
    /** How long the new photo takes to decode on screen. */
    decodeMs: 0,
  };
  const pulls: (number | undefined)[] = [];
  const reports: RobotObservation[] = [];
  const port = dobotWatcher({
    detection: async () => {
      if (state.fail) throw state.fail;
      return state.detection;
    },
    config: async () => state.config,
    refreshPhotos: async (angle) => {
      pulls.push(angle);
      if (state.arriving !== null) state.photos = state.arriving;
      state.arriving = null;
      return state.photos;
    },
    photoCount: () => state.photos,
    setPlanAngles: () => undefined,
    planAngles: () => 4,
    photoShown: () => new Promise<void>((res) => setTimeout(res, state.decodeMs)),
    failureMessage: () => 'Robot atau kamera sedang terkendala.',
  });
  const watch = (retakeAngle: number | null = null) =>
    port.watch({ retakeAngle }, async (o) => {
      reports.push(o);
    });
  return { state, pulls, reports, watch };
}

const at = (index: number, fsm_state: NonNullable<RobotDetection['fsm_state']>, seconds_left = 0, complete = false): RobotDetection => ({
  fsm_state,
  sequence: { index, total: 4, seconds_left, complete },
});
const shutterIn = (ms: number): RobotConfig => ({ current_preset: 1, auto_capture_active: true, auto_capture_remaining_ms: ms });
const idle: RobotConfig = { current_preset: 1, auto_capture_active: false, auto_capture_remaining_ms: 0 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const T0 = Date.parse('2026-12-11T10:00:00Z');

test('a pose is reported once per phase: the robot moving, the customer getting ready, the shutter countdown', async () => {
  const d = fakeDobot();
  d.state.detection = at(1, 'MOVING');
  d.state.config = idle;
  d.watch();

  await vi.advanceTimersByTimeAsync(500);
  expect(d.reports).toEqual([{ type: 'robot_pose', phase: 'move', angle: 0, prepEnd: null }]);

  d.state.detection = at(1, 'TRACKING', 3);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports.at(-1)).toEqual({ type: 'robot_pose', phase: 'prep', angle: 0, prepEnd: T0 + 750 + 3000 });

  d.state.config = shutterIn(2500);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports.at(-1)).toEqual({ type: 'shutter_armed', at: T0 + 1000 + 2500 });

  d.state.config = shutterIn(2250);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports).toHaveLength(3);
});

test('the photo of a fired shutter is filed under that pose, even once the robot has moved on, and the cheer holds for two seconds', async () => {
  const d = fakeDobot();
  d.state.detection = at(1, 'CAPTURING');
  d.state.config = shutterIn(500);
  d.watch();
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports.at(-1)).toEqual({ type: 'shutter_armed', at: T0 + 750 });

  d.state.config = idle;
  await vi.advanceTimersByTimeAsync(250);
  // Go fires; the robot is already at pose 2 when the photo comes in.
  d.state.detection = at(2, 'MOVING');
  d.state.arriving = 1;
  await vi.advanceTimersByTimeAsync(250);
  expect(d.pulls.at(-1)).toBe(0);
  expect(d.reports.at(-1)).toEqual({ type: 'photo_arrived', angle: 1 });

  const reads = d.pulls.length;
  await vi.advanceTimersByTimeAsync(2000);
  expect(d.pulls).toHaveLength(reads);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports.at(-1)).toEqual({ type: 'robot_pose', phase: 'move', angle: 1, prepEnd: null });
});

test('a shutter whose photo never arrives is given up after eight seconds, and the pose shows again', async () => {
  const d = fakeDobot();
  d.state.detection = at(1, 'CAPTURING');
  d.state.config = shutterIn(500);
  d.watch();
  await vi.advanceTimersByTimeAsync(250);
  d.state.config = idle;

  await vi.advanceTimersByTimeAsync(8500);
  expect(d.reports.at(-1)).toEqual({ type: 'shutter_armed', at: T0 + 750 });
  await vi.advanceTimersByTimeAsync(250);

  expect(d.reports.at(-1)).toEqual({ type: 'robot_pose', phase: 'prep', angle: 0, prepEnd: null });
});

test('the sequence is done once the robot, seen working, says it is complete; then nothing more is read', async () => {
  const d = fakeDobot();
  d.state.detection = at(4, 'DONE', 0, true);
  d.watch();
  await vi.advanceTimersByTimeAsync(250);
  // Not seen working yet: a DONE left from the previous shoot.
  expect(d.reports.some((o) => o.type === 'sequence_done')).toBe(false);

  d.state.detection = at(4, 'MOVING');
  await vi.advanceTimersByTimeAsync(250);
  d.state.detection = at(4, 'DONE', 0, true);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.reports.at(-1)).toEqual({ type: 'sequence_done' });

  const reads = d.pulls.length;
  await vi.advanceTimersByTimeAsync(1000);
  expect(d.pulls).toHaveLength(reads);
});

test('a robot that stopped on its own ends the sequence at once', async () => {
  const d = fakeDobot();
  d.state.detection = { session_stopped: true };
  d.watch();
  await vi.advanceTimersByTimeAsync(250);

  expect(d.reports).toEqual([{ type: 'sequence_done' }]);
});

test('without Flask, a shoot is done once every pose has a photo, and a retake once its new photo is in', async () => {
  const full = fakeDobot();
  full.state.photos = 3;
  full.watch();
  await vi.advanceTimersByTimeAsync(250);
  expect(full.reports.some((o) => o.type === 'sequence_done')).toBe(false);
  full.state.arriving = 4;
  await vi.advanceTimersByTimeAsync(2250 + 250);
  expect(full.reports.slice(-2)).toEqual([{ type: 'photo_arrived', angle: 3 }, { type: 'sequence_done' }]);

  const retake = fakeDobot();
  retake.state.photos = 4;
  retake.watch(2);
  retake.state.arriving = 5;
  await vi.advanceTimersByTimeAsync(250 + 2250);
  expect(retake.reports).toEqual([{ type: 'photo_arrived', angle: 2 }, { type: 'sequence_done' }]);
});

test('a stopped watch reads and reports nothing more', async () => {
  const d = fakeDobot();
  d.state.detection = at(1, 'MOVING');
  const stop = d.watch();
  await vi.advanceTimersByTimeAsync(250);
  stop();
  d.state.detection = at(2, 'TRACKING', 3);

  await vi.advanceTimersByTimeAsync(2000);

  expect(d.pulls).toHaveLength(1);
  expect(d.reports).toHaveLength(1);
});

test('a watch that breaks reports the failure in the customer\'s words', async () => {
  const d = fakeDobot();
  d.state.fail = new Error('boom');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  d.watch();

  await vi.advanceTimersByTimeAsync(250);

  expect(d.reports).toEqual([{ type: 'robot_failed', userMessage: 'Robot atau kamera sedang terkendala.' }]);
});

test('a photo that takes longer than the cheer to decode keeps the cheer up until it shows', async () => {
  const d = fakeDobot();
  d.state.decodeMs = 2600;
  d.watch();
  d.state.arriving = 1;
  await vi.advanceTimersByTimeAsync(250);
  const reads = d.pulls.length;

  await vi.advanceTimersByTimeAsync(2600);
  expect(d.pulls).toHaveLength(reads);
  await vi.advanceTimersByTimeAsync(250);
  expect(d.pulls).toHaveLength(reads + 1);
});
