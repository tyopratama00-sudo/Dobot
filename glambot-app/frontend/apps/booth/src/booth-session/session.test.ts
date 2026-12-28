import { DEFAULT_TEMPLATES, type BoothConfig } from '@photobooth/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ModeSync } from './mode-sync';
import { BoothSession, readSaved, type BackendPort, type RobotPort, type VoicePort } from './session';
import type { SessionSnapshot } from './snapshot';
import { screenOf, type BoothStep, type CustomerEvent, type RobotObservation } from './steps';

/** Go backend as the booth sees it: records every call, answers at once unless told otherwise. */
function fakeGo() {
  const calls: unknown[][] = [];
  let robotReady = true;
  const hooks = {
    onCompose: (_s: SessionSnapshot) => undefined as unknown,
    /** Next answers of the payment status poll; the last one repeats. */
    payment: [{ paid: false, status: 'pending' }] as ({ paid: boolean; status: string } | Error)[],
    printError: null as Error | null,
    composeError: null as Error | null,
    /** Awaited by enableRobot and saveRegistration before they answer: a slow robot or backend. */
    robotGate: Promise.resolve() as Promise<unknown>,
    registrationGate: Promise.resolve() as Promise<unknown>,
    registrationError: null as Error | null,
  };
  const backend: BackendPort = {
    paymentStatus: async (orderId) => {
      calls.push(['paymentStatus', orderId]);
      const a = hooks.payment.length > 1 ? hooks.payment.shift()! : hooks.payment[0];
      if (a instanceof Error) throw a;
      return a;
    },
    compose: async (goId, t, s) => {
      if (!goId) throw Object.assign(new Error('Sesi glambot tidak ditemukan'), { userMessage: 'Fotomu belum berhasil disimpan.' });
      calls.push(['compose', goId, t.id]);
      await hooks.onCompose(s);
      if (hooks.composeError) throw hooks.composeError;
      return { previewUrl: '/strip.gif' };
    },
    print: async (goId) => {
      calls.push(['print', goId]);
      if (hooks.printError) throw hooks.printError;
    },
    galleryLinks: async (goId, preview) => ({ url: `https://drive/${goId}`, preview }),
    expireSession: (goId) => void calls.push(['expire', goId]),
    startShooting: (goId) => void calls.push(['shooting', goId]),
    enableRobot: async (only) => {
      calls.push(['robot', only]);
      await hooks.robotGate;
      if (!robotReady) throw Object.assign(new Error('robot busy'), { userMessage: 'Robot belum siap. Coba lagi sebentar.' });
    },
    disableRobot: async () => void calls.push(['robotOff']),
    collectPhotos: async () => void calls.push(['collect']),
    saveRegistration: async (goId, body) => {
      calls.push(['registration', goId, body]);
      await hooks.registrationGate;
      if (hooks.registrationError) throw hooks.registrationError;
      return { name: body.name, email: body.email, whatsapp: body.whatsapp };
    },
    configOutdated: () => void calls.push(['configOutdated']),
  };
  return Object.assign(hooks, { backend, calls, robotOff: () => void (robotReady = false), of: (kind: string) => calls.filter((c) => c[0] === kind) });
}

/** The Dobot as the booth sees it: each shoot it is asked to watch, and a way to report what it saw. */
function fakeRobot() {
  const watches: { shoot: { retakeAngle: number | null }; report: (o: RobotObservation) => Promise<unknown>; stopped: boolean }[] = [];
  const port: RobotPort = {
    watch: (shoot, report) => {
      const w = { shoot, report, stopped: false };
      watches.push(w);
      return () => void (w.stopped = true);
    },
  };
  return {
    port,
    watches,
    /** Shoots still being watched. */
    watching: () => watches.filter((w) => !w.stopped),
    report: (o: RobotObservation) => watches.at(-1)!.report(o),
  };
}

/** The booth's speaker: what it was told to play, `!` marking a cue that cuts what plays (else it queues). */
function fakeVoice() {
  const heard: string[] = [];
  const port: VoicePort = { play: (cues, { cut }) => void heard.push(...cues.map((c) => (cut ? `!${c}` : c))) };
  return { port, heard };
}

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

const template = DEFAULT_TEMPLATES[0];

/** What every BoothSession of these tests shares: one frame, a 10-minute package, no countdown clip. */
const defaults = { templates: () => [template], packageSeconds: () => 600, countdownClipSeconds: async () => 0, voice: fakeVoice().port };

function snapshot(status: BoothStep, extra: Partial<SessionSnapshot> = {}): SessionSnapshot {
  const now = new Date().toISOString();
  return {
    id: 'b-1',
    code: '',
    status,
    quantity: 1,
    amount: 0,
    templateId: null,
    createdAt: now,
    paidAt: null,
    expiresAt: null,
    plan: { angles: 4, shotsPerAngle: 1, countdownSeconds: 3, readySeconds: 3, retakeLimit: 2 },
    payment: null,
    photos: [],
    slots: [],
    retakenAngles: [],
    capture: { angle: null, shot: null, retakeAngle: null },
    print: null,
    gallery: null,
    version: 0,
    updatedAt: now,
    ...extra,
  };
}

const photo = (angle: number) => ({
  id: `p${angle}`,
  angle,
  shot: 0,
  selected: true,
  retaken: false,
  superseded: false,
  width: null,
  height: null,
  thumbUrl: `/storage/p${angle}.jpg`,
  previewUrl: `/storage/p${angle}.jpg`,
  createdAt: new Date().toISOString(),
});

function booth(status: BoothStep, extra: Partial<SessionSnapshot> = {}, ids: { goId?: string | null; free?: boolean } = {}) {
  const go = fakeGo();
  const robot = fakeRobot();
  const storage = memoryStorage();
  const voice = fakeVoice();
  /** Length of the countdown voice clip; 0: none. */
  const clip = { seconds: 0 };
  const session = new BoothSession({
    backend: go.backend,
    storage,
    ...defaults,
    countdownClipSeconds: async () => clip.seconds,
    robot: robot.port,
    voice: voice.port,
    free: () => ids.free === true,
  });
  session.start(snapshot(status, extra));
  /** What the booth says after the Langkah it started in. */
  const heard = voice.heard;
  heard.length = 0;
  session.goId = ids.goId === undefined ? 'go-1' : ids.goId;
  session.orderId = extra.payment?.id ?? null;
  return { session, go, robot, clip, storage, heard, step: () => session.snapshot?.status };
}

/** A QR waiting to be paid, as Go answered the payment request. */
const pending = (orderId = 'o-1', expiresAt = '2026-12-11T10:15:00.000Z') => ({
  id: orderId,
  provider: 'midtrans',
  status: 'PENDING' as const,
  amount: 35000,
  quantity: 1,
  qrString: 'qris',
  expiresAt,
  paidAt: null,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('Lanjut on registration opens the package and keeps the registration for after payment', async () => {
  const b = booth('REGISTRATION', {}, { goId: null });

  const r = await b.session.dispatch({ type: 'register', name: 'Rina', email: 'rina@gmail.com' });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('SELECT_PRINT');
  expect(b.go.calls).toEqual([]);
  expect(b.session.pendingRegistration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
});

test('once paid, begin opens frame selection at once and saves the waiting registration on the Go session while the backend is slow', async () => {
  const b = booth('PAYMENT_SUCCESS', { paidAt: new Date().toISOString() });
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };
  let answer!: () => void;
  b.go.registrationGate = new Promise<void>((r) => (answer = r));

  const r = await b.session.dispatch({ type: 'begin' });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('FRAME_SELECTION');
  expect(b.go.calls).toEqual([['registration', 'go-1', { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' }]]);

  answer();
  await vi.advanceTimersByTimeAsync(0);
  expect(b.session.snapshot?.registration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
  expect(b.session.pendingRegistration).toBeNull();
});

test('begin opens frame selection even when the registration cannot be saved; the heartbeat sends it again', async () => {
  const b = booth('PAYMENT_SUCCESS', { paidAt: new Date().toISOString() });
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };
  b.go.registrationError = Object.assign(new Error('Bad Gateway'), { status: 502 });

  await b.session.dispatch({ type: 'begin' });
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('FRAME_SELECTION');
  expect(b.session.pendingRegistration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });

  b.go.registrationError = null;
  await b.session.flushRegistration();
  expect(b.go.of('registration')).toHaveLength(2);
  expect(b.session.snapshot?.registration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
  expect(b.session.pendingRegistration).toBeNull();
});

test.each(['FINISHED', 'CANCELLED', 'IDLE'] as const)('the heartbeat sends no registration once the visit ended (%s)', async (step) => {
  const b = booth(step, { paidAt: new Date().toISOString() });
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  await b.session.flushRegistration();

  expect(b.go.of('registration')).toEqual([]);
});

test('a double tap on begin is already there, and does not save twice', async () => {
  const b = booth('PAYMENT_SUCCESS', { paidAt: new Date().toISOString() });
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  const [first, second] = await Promise.all([b.session.dispatch({ type: 'begin' }), b.session.dispatch({ type: 'begin' })]);

  expect([first.outcome, second.outcome]).toEqual(['changed', 'already']);
  expect(b.go.calls.filter((c) => c[0] === 'registration')).toHaveLength(1);
});

test('picking a frame gets the customer ready and starts shooting on the Go session', async () => {
  const b = booth('FRAME_SELECTION', { slots: [{ slotIndex: 0, photoId: 'old', edit: {} as never }] });

  await b.session.dispatch({ type: 'frame', templateId: template.id });

  expect(b.step()).toBe('READY');
  expect(b.session.snapshot).toMatchObject({ templateId: template.id, slots: [] });
  expect(b.go.calls).toEqual([['shooting', 'go-1']]);
  expect((await b.session.dispatch({ type: 'frame', templateId: template.id })).outcome).toBe('already');
  expect(b.go.calls).toHaveLength(1);
});

const shot = { photos: [photo(0), photo(1), photo(2), photo(3)] };

test('retake moves to Retake at once, then turns the robot on for that one pose', async () => {
  const b = booth('REVIEW', shot);
  let ready!: () => void;
  b.go.robotGate = new Promise<void>((r) => (ready = r));

  const r = await b.session.dispatch({ type: 'retake', angle: 2 });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('RETAKE');
  expect(b.go.calls).toEqual([['robot', [3]]]);
  expect(b.session.snapshot).toMatchObject({ retakenAngles: [2], capture: { angle: 2, retakeAngle: 2 } });

  ready();
  await vi.advanceTimersByTimeAsync(0);
  expect(b.step()).toBe('RETAKE');
  expect(b.session.snapshot?.notice ?? null).toBeNull();
});

test('retake with the robot unavailable goes back to Review, tells the customer, and keeps the retake chance', async () => {
  const b = booth('REVIEW', shot);
  b.go.robotOff();

  expect((await b.session.dispatch({ type: 'retake', angle: 2 })).outcome).toBe('changed');
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('REVIEW');
  expect(b.session.snapshot).toMatchObject({ retakenAngles: [], notice: 'Robot belum siap. Coba lagi sebentar.', capture: { retakeAngle: null } });
  expect(screenOf(b.session.snapshot!)).toBe('review');

  // The chance is still there, and the message goes with the next Langkah.
  expect((await b.session.dispatch({ type: 'retake', angle: 2 })).outcome).toBe('changed');
  expect(b.session.snapshot).toMatchObject({ status: 'RETAKE', retakenAngles: [2], notice: null });
});

test('a robot failure of a retake the visit already left is rejected', async () => {
  const b = booth('REVIEW', shot);

  await b.session.dispatch({ type: 'retake', angle: 2 });
  await b.session.dispatch({ type: 'angles_skipped', sessionId: 'b-1' });
  const r = await b.session.dispatch({ type: 'robot_unavailable', sessionId: 'b-1', userMessage: 'Robot belum siap.' });

  expect(r.outcome).toBe('rejected');
  expect(b.session.snapshot).toMatchObject({ status: 'REVIEW', retakenAngles: [2] });
});

test('a pose already retaken cannot be retaken again', async () => {
  const b = booth('REVIEW', { ...shot, retakenAngles: [2] });

  expect((await b.session.dispatch({ type: 'retake', angle: 2 })).outcome).toBe('rejected');
  expect(b.go.calls).toEqual([]);
});

const zoomed = { x: 0, y: 0, zoom: 1.5, rotation: 0, flipHorizontal: false, brightness: 1, filter: 'original' as const };

test('from Review the customer picks photos, edits them, previews and confirms, which starts the render', async () => {
  const b = booth('REVIEW', { ...shot, templateId: template.id });

  await b.session.dispatch({ type: 'choose_frame' });
  expect(b.step()).toBe('PHOTO_SELECTION');

  await b.session.dispatch({ type: 'photos', photoIds: ['p1', 'p3'] });
  expect(b.step()).toBe('EDITING');
  expect(b.session.snapshot?.slots.map((x) => [x.slotIndex, x.photoId, x.edit.zoom])).toEqual([
    [0, 'p1', 1],
    [1, 'p3', 1],
  ]);

  await b.session.dispatch({ type: 'edit_done', slots: [{ slotIndex: 1, edit: zoomed }] });
  expect(b.step()).toBe('FINAL_PREVIEW');
  expect(b.session.snapshot?.slots[1].edit.zoom).toBe(1.5);

  const r = await b.session.dispatch({ type: 'confirm' });
  expect(r.snapshot?.status).toBe('COMPOSING');
  expect(r.snapshot?.print).toMatchObject({ status: 'RENDERING', copies: 1, stripSent: false });
  expect(b.go.of('compose')).toEqual([['compose', 'go-1', template.id]]);
  expect((await b.session.dispatch({ type: 'confirm' })).outcome).toBe('already');
  expect(b.go.of('compose')).toHaveLength(1);
});

test('Kembali goes from Pratinjau to Edit, Edit to Pilih foto, Pilih foto to Review, keeping the edits', async () => {
  const b = booth('FINAL_PREVIEW', { ...shot, slots: [{ slotIndex: 0, photoId: 'p1', edit: zoomed }] });

  await b.session.dispatch({ type: 'back' });
  expect(b.step()).toBe('EDITING');
  await b.session.dispatch({ type: 'back' });
  expect(b.step()).toBe('PHOTO_SELECTION');
  expect(b.session.snapshot?.slots[0].edit.zoom).toBe(1.5);
  await b.session.dispatch({ type: 'back' });
  expect(b.step()).toBe('REVIEW');
  expect((await b.session.dispatch({ type: 'back' })).outcome).toBe('rejected');
});

test('back into Pilih foto then picking the same photo again keeps its edit', async () => {
  const b = booth('EDITING', { ...shot, slots: [{ slotIndex: 0, photoId: 'p1', edit: zoomed }] });

  await b.session.dispatch({ type: 'back' });
  await b.session.dispatch({ type: 'photos', photoIds: ['p1'] });

  expect(b.session.snapshot?.slots[0].edit.zoom).toBe(1.5);
});

test('the idle timeout fills the frame from the shot photos and renders', async () => {
  const b = booth('PHOTO_SELECTION', shot);

  const r = await b.session.dispatch({ type: 'auto_complete' });

  expect(r.snapshot?.status).toBe('COMPOSING');
  expect(r.snapshot?.templateId).toBe(template.id);
  expect(r.snapshot?.slots).toHaveLength(template.photoCount);
  expect(b.go.of('compose')).toEqual([['compose', 'go-1', template.id]]);
});

test('cancelling before payment stops the payment, expires the Go session and forgets the registration', async () => {
  const b = booth('WAITING_PAYMENT');
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  await b.session.dispatch({ type: 'cancel' });

  expect(b.step()).toBe('CANCELLED');
  expect(b.go.calls).toEqual([['expire', 'go-1']]);
  expect(b.session.goId).toBeNull();
  expect(b.session.pendingRegistration).toBeNull();
  expect((await b.session.dispatch({ type: 'cancel' })).outcome).toBe('already');
});

test('a paid customer cannot be cancelled by a stale button', async () => {
  const b = booth('EDITING', shot);

  expect((await b.session.dispatch({ type: 'cancel' })).outcome).toBe('rejected');
  expect(b.step()).toBe('EDITING');
  expect(b.go.calls).toEqual([]);
});

test('after a failed payment the customer can try again from the package', async () => {
  const b = booth('PAYMENT_FAILED', { payment: { id: 'o-1' } as never });

  await b.session.dispatch({ type: 'retry_payment' });

  expect(b.step()).toBe('SELECT_PRINT');
  expect(b.session.snapshot?.payment).toBeNull();
});

test('finishing on the QR screen ends the visit; a second finish is already there', async () => {
  const b = booth('QR_READY');

  expect((await b.session.dispatch({ type: 'finish' })).outcome).toBe('changed');
  expect(b.step()).toBe('FINISHED');
  expect((await b.session.dispatch({ type: 'finish' })).outcome).toBe('already');
});

test('a stale button from an earlier Langkah is rejected without changing anything', async () => {
  const b = booth('QR_READY');
  const before = b.session.snapshot;
  const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);

  const r = await b.session.dispatch({ type: 'edit_done', slots: [] });

  expect(r.outcome).toBe('rejected');
  expect(b.session.snapshot).toBe(before);
  expect(log).toHaveBeenCalled();
});

test('the snapshot and Go ids survive a reload through pb.glambot', async () => {
  const b = booth('REGISTRATION', {}, { goId: null });
  await b.session.dispatch({ type: 'register', name: 'Rina', email: 'rina@gmail.com' });

  const saved = readSaved(b.storage);
  const reloaded = new BoothSession({ backend: fakeGo().backend, storage: b.storage, ...defaults, robot: fakeRobot().port, initial: saved });

  expect(reloaded.snapshot?.status).toBe('SELECT_PRINT');
  expect(reloaded.pendingRegistration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
});

test('the render starts from the slots the Langkah moved with, not the ones before', async () => {
  const b = booth('PHOTO_SELECTION', shot);
  let seen: number | undefined;
  b.go.onCompose = (s) => (seen = s.slots.length);

  await b.session.dispatch({ type: 'auto_complete' });

  expect(seen).toBe(template.photoCount);
});

test('cancel forgets the Go session in the saved snapshot too', async () => {
  const b = booth('SELECT_PRINT');

  await b.session.dispatch({ type: 'cancel' });

  expect(readSaved(b.storage)?.goId).toBeNull();
  expect(b.go.calls).toEqual([['expire', 'go-1']]);
});

/* ---- hasil async: pembayaran */

/** Go answered the payment request for this booth session. */
function created(b: ReturnType<typeof booth>, attempt: number, over: { orderId?: string; paid?: boolean; expiresAt?: string } = {}) {
  const orderId = over.orderId ?? 'o-2';
  return b.session.dispatch({
    type: 'payment_created',
    sessionId: 'b-1',
    attempt,
    goId: 'go-2',
    orderId,
    paid: over.paid ?? false,
    quantity: 1,
    amount: 35000,
    qrString: 'qris',
    expiresAt: over.expiresAt ?? '2026-12-11T10:15:00.000Z',
    at: new Date().toISOString(),
  });
}

test('a QR is shown, then the poll sees it paid and the customer is Lunas', async () => {
  const b = booth('SELECT_PRINT');
  b.go.payment = [{ paid: false, status: 'pending' }, { paid: true, status: 'paid' }];

  expect((await created(b, b.session.beginPaymentAttempt())).outcome).toBe('changed');
  expect(b.step()).toBe('WAITING_PAYMENT');
  expect([b.session.goId, b.session.orderId]).toEqual(['go-2', 'o-2']);
  expect(b.session.snapshot?.payment).toMatchObject({ id: 'o-2', status: 'PENDING', qrString: 'qris' });
  // The Go session of an earlier attempt is expired.
  expect(b.go.of('expire')).toEqual([['expire', 'go-1']]);

  await vi.advanceTimersByTimeAsync(3000);
  expect(b.step()).toBe('WAITING_PAYMENT');
  await vi.advanceTimersByTimeAsync(3000);
  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.session.snapshot?.paidAt).toBe('2026-12-11T10:00:06.000Z');
  expect(b.session.snapshot?.payment).toMatchObject({ status: 'PAID', paidAt: '2026-12-11T10:00:06.000Z' });

  await vi.advanceTimersByTimeAsync(9000);
  expect(b.go.of('paymentStatus')).toHaveLength(2);
});

test('a payment Go reports as failed ends on Bayar gagal', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.go.payment = [{ paid: false, status: 'deny' }];

  b.session.pollPayment();
  await vi.advanceTimersByTimeAsync(3000);

  expect(b.step()).toBe('PAYMENT_FAILED');
  expect(b.session.snapshot?.payment?.status).toBe('FAILED');
});

test('a QR past its expiry is checked one last time, then expires', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending('o-1', '2026-12-11T10:00:02.000Z') });

  b.session.pollPayment();
  await vi.advanceTimersByTimeAsync(3000);

  expect(b.step()).toBe('PAYMENT_FAILED');
  expect(b.session.snapshot?.payment?.status).toBe('EXPIRED');
  expect(b.go.of('paymentStatus')).toHaveLength(1);
});

test('paid in the last seconds before expiry still counts', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending('o-1', '2026-12-11T10:00:02.000Z') });
  b.go.payment = [{ paid: true, status: 'paid' }];

  b.session.pollPayment();
  await vi.advanceTimersByTimeAsync(3000);

  expect(b.step()).toBe('PAYMENT_SUCCESS');
});

test('a transaction Go no longer knows expires the QR', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.go.payment = [Object.assign(new Error('not found'), { status: 404 })];

  b.session.pollPayment();
  await vi.advanceTimersByTimeAsync(3000);

  expect(b.step()).toBe('PAYMENT_FAILED');
  expect(b.session.snapshot?.payment?.status).toBe('EXPIRED');
});

test('a payment confirmed late, after Bayar gagal, is still honoured', async () => {
  const b = booth('PAYMENT_FAILED', { payment: { ...pending(), status: 'FAILED' } });

  const r = await b.session.dispatch({ type: 'payment_confirmed', sessionId: 'b-1', orderId: 'o-1', at: new Date().toISOString() });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.session.snapshot?.paidAt).not.toBeNull();
});

test('a confirmation for a QR the customer already replaced is rejected', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending('o-2') });

  const r = await b.session.dispatch({ type: 'payment_confirmed', sessionId: 'b-1', orderId: 'o-1', at: new Date().toISOString() });

  expect(r.outcome).toBe('rejected');
  expect(b.step()).toBe('WAITING_PAYMENT');
});

test('a free voucher pays at once: Lunas, and nothing is polled', async () => {
  const b = booth('SELECT_PRINT', {}, { goId: null });

  await created(b, b.session.beginPaymentAttempt(), { paid: true });
  await vi.advanceTimersByTimeAsync(9000);

  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.session.snapshot?.paidAt).toBe('2026-12-11T10:00:00.000Z');
  expect(b.go.calls).toEqual([]);
});

test('only the newest payment request counts; an older one landing late is rejected', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  const older = b.session.beginPaymentAttempt();
  const newer = b.session.beginPaymentAttempt();

  expect((await created(b, newer, { orderId: 'o-3' })).outcome).toBe('changed');
  expect((await created(b, older, { orderId: 'o-2' })).outcome).toBe('rejected');
  expect(b.session.orderId).toBe('o-3');
});

test('a payment request from before cancel is rejected', async () => {
  const b = booth('SELECT_PRINT');
  const attempt = b.session.beginPaymentAttempt();

  await b.session.dispatch({ type: 'cancel' });

  expect((await created(b, attempt)).outcome).toBe('rejected');
  expect(b.session.goId).toBeNull();
});

test('cancel stops polling the QR', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.session.pollPayment();

  await b.session.dispatch({ type: 'cancel' });
  await vi.advanceTimersByTimeAsync(9000);

  expect(b.go.of('paymentStatus')).toEqual([]);
});

test('a poll answer still on its way when the customer asks for a new QR does not count', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  let answer = (_: { paid: boolean; status: string }) => undefined as unknown;
  b.go.backend.paymentStatus = () => new Promise((r) => (answer = r));
  b.session.pollPayment();
  await vi.advanceTimersByTimeAsync(3000);

  // payment(): new attempt, old Go session expired and forgotten.
  b.session.beginPaymentAttempt();
  b.session.goId = null;
  b.session.orderId = null;
  answer({ paid: true, status: 'paid' });
  await vi.advanceTimersByTimeAsync(9000);

  expect(b.step()).toBe('WAITING_PAYMENT');
});

/* ---- hasil async: menyusun hasil */

const toPrint = { ...shot, templateId: template.id, slots: [{ slotIndex: 0, photoId: 'p0', edit: zoomed }] };

test('confirm composes, prints and opens the QR with the gallery link', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);

  await b.session.dispatch({ type: 'confirm' });
  expect(screenOf(b.session.snapshot!)).toBe('print');
  await vi.advanceTimersByTimeAsync(0);
  expect(b.step()).toBe('COMPOSING');
  expect(b.session.snapshot?.print).toMatchObject({ status: 'COMPLETED', stripSent: true });
  expect(b.go.of('print')).toEqual([['print', 'go-1']]);

  await vi.advanceTimersByTimeAsync(2500);
  expect(b.step()).toBe('QR_READY');
  expect(b.session.snapshot?.gallery).toMatchObject({ url: 'https://drive/go-1', preview: '/strip.gif', expiresAt: '2026-12-12T10:00:02.500Z' });
});

test('a failed print holds the print screen for 6.5 s, then goes on to the QR, with words the customer understands', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);
  b.go.printError = Object.assign(new Error('printer out of paper'), { userMessage: 'Printer sedang bermasalah.' });
  const printStatus: (string | undefined)[] = [];
  b.session.subscribe((s) => printStatus.push(s.print?.status));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(6499);
  expect(b.step()).toBe('COMPOSING');
  expect(screenOf(b.session.snapshot!)).toBe('print');
  expect(b.session.snapshot?.print).toMatchObject({ status: 'FAILED', error: 'printer out of paper', userMessage: 'Printer sedang bermasalah.' });

  await vi.advanceTimersByTimeAsync(1);
  expect(b.step()).toBe('QR_READY');
  expect(printStatus).toEqual(['RENDERING', 'PRINTING', 'FAILED', 'FAILED']);
});

test('a digital-only package shows the QR screen while composing and never calls the printer', async () => {
  const b = booth('FINAL_PREVIEW', { ...toPrint, quantity: 0 });

  await b.session.dispatch({ type: 'confirm' });
  expect(b.step()).toBe('COMPOSING');
  expect(screenOf(b.session.snapshot!)).toBe('qr');

  await vi.advanceTimersByTimeAsync(0);
  expect(b.step()).toBe('QR_READY');
  expect(b.go.of('print')).toEqual([]);
});

/* ---- restart di Menyusun hasil */

test('a restart in Menyusun hasil before the strip reached Go goes back to Pratinjau', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);
  b.go.onCompose = () => new Promise(() => undefined);
  await b.session.dispatch({ type: 'confirm' });

  const after = new BoothSession({ backend: b.go.backend, storage: b.storage, ...defaults, robot: fakeRobot().port, initial: readSaved(b.storage) });
  await vi.advanceTimersByTimeAsync(0);

  expect(after.snapshot?.status).toBe('FINAL_PREVIEW');
  expect(after.snapshot?.print).toBeNull();
  expect(readSaved(b.storage)?.snap.status).toBe('FINAL_PREVIEW');
});

test('a restart after the strip reached Go opens the QR without printing again', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);
  b.go.backend.print = async (goId) => {
    b.go.calls.push(['print', goId]);
    await new Promise(() => undefined);
  };
  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(0);
  expect(b.session.snapshot?.print?.stripSent).toBe(true);

  const after = new BoothSession({ backend: b.go.backend, storage: b.storage, ...defaults, robot: fakeRobot().port, initial: readSaved(b.storage) });
  await vi.advanceTimersByTimeAsync(0);

  expect(after.snapshot?.status).toBe('QR_READY');
  expect(after.snapshot?.gallery).toMatchObject({ url: 'https://drive/go-1' });
  expect(b.go.of('print')).toHaveLength(1);
});

test('without a Go session the strip cannot be saved, and the customer is told so', async () => {
  const b = booth('FINAL_PREVIEW', toPrint, { goId: null });

  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('ERROR');
  expect(b.session.snapshot?.print?.userMessage).toBe('Fotomu belum berhasil disimpan.');
});

test('a strip that cannot be saved ends on Error, without printing', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);
  b.go.composeError = Object.assign(new Error('upload failed'), { userMessage: 'Fotomu belum berhasil disimpan.' });

  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('ERROR');
  expect(b.session.snapshot?.print).toMatchObject({ status: 'FAILED', error: 'upload failed', userMessage: 'Fotomu belum berhasil disimpan.' });
  expect(b.go.of('print')).toEqual([]);
});

/* ---- hasil dari sesi lama */

test('a render of the previous session landing after a reset does not touch the new one', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);
  let finishCompose = () => undefined as unknown;
  b.go.onCompose = () => new Promise((r) => (finishCompose = () => r(undefined)));
  await b.session.dispatch({ type: 'confirm' });

  b.session.clear();
  b.session.start(snapshot('SELECT_PRINT', { id: 'b-2' }));
  finishCompose();
  await vi.advanceTimersByTimeAsync(5000);

  expect(b.session.snapshot).toMatchObject({ id: 'b-2', status: 'SELECT_PRINT', print: null, gallery: null });
  expect(b.go.of('print')).toEqual([]);
});

test('a payment result of the previous session is rejected by the new one', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.session.clear();
  b.session.start(snapshot('WAITING_PAYMENT', { id: 'b-2', payment: pending() }));

  const r = await b.session.dispatch({ type: 'payment_confirmed', sessionId: 'b-1', orderId: 'o-1', at: new Date().toISOString() });

  expect(r.outcome).toBe('rejected');
  expect(b.step()).toBe('WAITING_PAYMENT');
});

test('a reset stops the payment poll of the previous session', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.session.pollPayment();

  b.session.clear();
  await vi.advanceTimersByTimeAsync(9000);

  expect(b.go.of('paymentStatus')).toEqual([]);
});

/* ---- memotret */

test('the robot starting moves Siap to Memotret, and skipping the rest of the poses opens Review', async () => {
  const b = booth('READY', shot);

  await b.session.dispatch({ type: 'move', angle: 0 });
  expect(b.step()).toBe('ROBOT_MOVING');
  expect(b.session.snapshot?.capture).toMatchObject({ angle: 0, shot: 0 });
  expect((await b.session.dispatch({ type: 'move', angle: 0 })).outcome).toBe('already');

  await b.session.dispatch({ type: 'angles_skipped', sessionId: 'b-1' });
  expect(b.step()).toBe('REVIEW');
  expect(b.session.snapshot?.capture.retakeAngle).toBeNull();
});

test('Siap counts down as long as the countdown clip lasts, then the robot starts and is watched', async () => {
  const b = booth('FRAME_SELECTION');
  b.clip.seconds = 4.2;

  await b.session.dispatch({ type: 'frame', templateId: template.id });
  await vi.advanceTimersByTimeAsync(0);
  expect(b.session.snapshot?.capture).toMatchObject({ readyLeft: 5, readyTotal: 5 });

  await vi.advanceTimersByTimeAsync(1000);
  expect(b.session.snapshot?.capture.readyLeft).toBe(4);
  await vi.advanceTimersByTimeAsync(3999);
  expect(b.step()).toBe('READY');
  expect(b.robot.watching()).toEqual([]);

  await vi.advanceTimersByTimeAsync(1);
  expect(b.step()).toBe('ROBOT_MOVING');
  expect(b.session.snapshot?.capture).toMatchObject({ angle: 0, phase: 'move' });
  expect(b.robot.watching()).toHaveLength(1);
});

test('without a countdown clip Siap counts the seconds the admin set', async () => {
  const b = booth('FRAME_SELECTION', { plan: { angles: 4, shotsPerAngle: 1, countdownSeconds: 3, readySeconds: 2, retakeLimit: 2 } });

  await b.session.dispatch({ type: 'frame', templateId: template.id });
  await vi.advanceTimersByTimeAsync(1999);
  expect(b.step()).toBe('READY');
  await vi.advanceTimersByTimeAsync(1);

  expect(b.step()).toBe('ROBOT_MOVING');
});

test('the countdown of a visit that was replaced does not start the next one', async () => {
  const b = booth('FRAME_SELECTION');
  await b.session.dispatch({ type: 'frame', templateId: template.id });

  b.session.start(snapshot('READY', { id: 'b-2' }));
  await vi.advanceTimersByTimeAsync(5000);

  expect(b.step()).toBe('READY');
  expect(b.robot.watching()).toEqual([]);
});

test('Memotret watches the robot and shows what it reports: the pose, then the shutter countdown', async () => {
  const b = booth('READY');

  await b.session.dispatch({ type: 'move', angle: 0 });
  expect(b.robot.watching().map((w) => w.shoot)).toEqual([{ retakeAngle: null }]);

  await b.robot.report({ type: 'robot_pose', phase: 'prep', angle: 1, prepEnd: 12_000 });
  expect(b.session.snapshot?.capture).toMatchObject({ phase: 'prep', angle: 1, prepEnd: 12_000, shutterAt: null });

  await b.robot.report({ type: 'shutter_armed', at: 15_000 });
  expect(b.step()).toBe('ROBOT_MOVING');
  expect(b.session.snapshot?.capture).toMatchObject({ phase: 'cd', angle: 1, shutterAt: 15_000 });
});

test('each photo that arrives gets a cheer that is never the same twice in a row, and the last pose says every angle is done', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const b = booth('READY');
  await b.session.dispatch({ type: 'move', angle: 0 });
  await b.robot.report({ type: 'shutter_armed', at: 15_000 });

  b.session.patch({ photos: [photo(0)] });
  await b.robot.report({ type: 'photo_arrived', angle: 0 });
  const first = b.session.snapshot!.capture;
  expect(first).toMatchObject({ phase: 'nice', angle: 0, shutterAt: null });
  expect(first.message).toBeTruthy();

  b.session.patch({ photos: [photo(0), photo(1)] });
  await b.robot.report({ type: 'photo_arrived', angle: 1 });
  expect(b.session.snapshot!.capture.message).toBeTruthy();
  expect(b.session.snapshot!.capture.message).not.toBe(first.message);

  b.session.patch({ photos: shot.photos });
  await b.robot.report({ type: 'photo_arrived', angle: 3 });
  expect(b.session.snapshot!.capture).toMatchObject({ phase: 'nice', angle: 3, message: 'Mantap! Semua angle selesai.' });
  expect(b.step()).toBe('ROBOT_MOVING');
});

test('a retake the robot cannot do goes back to Review and the robot is no longer watched', async () => {
  const b = booth('REVIEW', shot);
  b.go.robotOff();

  await b.session.dispatch({ type: 'retake', angle: 2 });
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('REVIEW');
  expect(b.robot.watches).toHaveLength(1);
  expect(b.robot.watching()).toEqual([]);
});

test('the robot starts at the first pose still without a photo, with no cheer left from before', async () => {
  const b = booth('READY', { photos: [photo(0), photo(1)], capture: { angle: null, shot: null, retakeAngle: null, message: 'Nice!' } });

  await vi.advanceTimersByTimeAsync(0);
  b.session.patch({});
  const r = restart(b);
  await vi.advanceTimersByTimeAsync(3000);

  expect(r.step()).toBe('ROBOT_MOVING');
  expect(r.session.snapshot?.capture).toMatchObject({ angle: 2, phase: 'move', message: '' });
});

test('the photo of a retake is announced as the new photo of that pose', async () => {
  const b = booth('REVIEW', shot);
  await b.session.dispatch({ type: 'retake', angle: 2 });
  expect(b.robot.watching().map((w) => w.shoot)).toEqual([{ retakeAngle: 2 }]);

  await b.robot.report({ type: 'photo_arrived', angle: 2 });

  expect(b.session.snapshot!.capture).toMatchObject({ phase: 'nice', angle: 2, message: 'Foto baru tersimpan!' });
});

test('the robot finishing its poses opens Review once it is off and the photos are collected, and the robot is no longer watched', async () => {
  const b = booth('READY', shot);
  await b.session.dispatch({ type: 'move', angle: 0 });

  await b.robot.report({ type: 'sequence_done' });
  expect(b.step()).toBe('ROBOT_MOVING');
  await vi.advanceTimersByTimeAsync(1500);

  expect(b.go.calls).toEqual([['robotOff'], ['collect']]);
  expect(b.step()).toBe('REVIEW');
  expect(b.robot.watching()).toEqual([]);
});

test('a shoot still running when the package time plus a minute is up opens Review, as if the poses were skipped', async () => {
  const b = booth('READY', shot);
  await b.session.dispatch({ type: 'move', angle: 0 });

  await vi.advanceTimersByTimeAsync(660_000 - 1);
  expect(b.go.calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(b.go.calls).toEqual([['robotOff']]);
  await vi.advanceTimersByTimeAsync(1500);

  expect(b.step()).toBe('REVIEW');
  expect(b.robot.watching()).toEqual([]);
});

test('a retake still running after two minutes opens Review', async () => {
  const b = booth('REVIEW', shot);
  await b.session.dispatch({ type: 'retake', angle: 2 });
  b.go.calls.length = 0;

  await vi.advanceTimersByTimeAsync(120_000 - 1);
  expect(b.go.calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1 + 1500);

  expect(b.go.calls).toEqual([['robotOff'], ['collect']]);
  expect(b.step()).toBe('REVIEW');
});

test('the time limit of a shoot the visit already left does nothing', async () => {
  const b = booth('REVIEW', shot);
  await b.session.dispatch({ type: 'retake', angle: 2 });
  await b.session.dispatch({ type: 'angles_skipped', sessionId: 'b-1' });
  b.go.calls.length = 0;

  await vi.advanceTimersByTimeAsync(130_000);

  expect(b.go.calls).toEqual([]);
  expect(b.step()).toBe('REVIEW');
});

test('a robot that cannot be watched any more tells the customer, and the shoot waits for its limit', async () => {
  const b = booth('READY', shot);
  await b.session.dispatch({ type: 'move', angle: 0 });

  await b.robot.report({ type: 'robot_failed', userMessage: 'Robot atau kamera sedang terkendala. Panggil staf.' });

  expect(b.step()).toBe('ROBOT_MOVING');
  expect(b.session.snapshot?.notice).toBe('Robot atau kamera sedang terkendala. Panggil staf.');
  await vi.advanceTimersByTimeAsync(661_500);
  expect(b.step()).toBe('REVIEW');
  expect(b.session.snapshot?.notice ?? null).toBeNull();
});

test('what the robot reports for an earlier visit does not reach the new one', async () => {
  const b = booth('READY', shot);
  await b.session.dispatch({ type: 'move', angle: 0 });
  const old = b.robot.watches[0];
  b.session.start(snapshot('ROBOT_MOVING', { id: 'b-2', ...shot }));

  expect(old.stopped).toBe(true);
  expect((await old.report({ type: 'sequence_done' })) as { outcome: string }).toMatchObject({ outcome: 'rejected' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(b.go.calls).toEqual([]);
});

test('skipping the rest of the poses stops watching the robot at once, so the robot finishing too does not skip twice', async () => {
  const b = booth('READY', shot);
  await b.session.dispatch({ type: 'move', angle: 0 });

  await b.session.dispatch({ type: 'skip_angles' });

  expect(b.robot.watching()).toEqual([]);
  await vi.advanceTimersByTimeAsync(1500);
  expect(b.go.calls).toEqual([['robotOff'], ['collect']]);
});

test('skipping the rest of the poses stays in Memotret until the robot is off and the photos are collected', async () => {
  const b = booth('ROBOT_MOVING', shot);

  expect((await b.session.dispatch({ type: 'skip_angles' })).outcome).toBe('changed');
  expect(b.step()).toBe('ROBOT_MOVING');
  await vi.advanceTimersByTimeAsync(0);
  expect(b.go.calls).toEqual([['robotOff']]);

  // The shot in flight lands in storage first.
  await vi.advanceTimersByTimeAsync(1400);
  expect(b.step()).toBe('ROBOT_MOVING');
  await vi.advanceTimersByTimeAsync(100);
  expect(b.go.calls).toEqual([['robotOff'], ['collect']]);
  expect(b.step()).toBe('REVIEW');
});

test('a visit left while the robot may be moving turns the robot off; one left elsewhere does not', () => {
  for (const step of ['READY', 'ROBOT_MOVING', 'RETAKE'] as const) {
    const b = booth(step, { ...shot, paidAt: '2026-12-11T10:00:00Z' });
    b.session.clear();
    expect(b.go.of('robotOff')).toHaveLength(1);
  }
  for (const step of ['FRAME_SELECTION', 'REVIEW', 'QR_READY'] as const) {
    const b = booth(step, { ...shot, paidAt: '2026-12-11T10:00:00Z' });
    b.session.clear();
    expect(b.go.of('robotOff')).toEqual([]);
  }
});

test('skipping outside the capture Langkah does nothing', async () => {
  const b = booth('REVIEW', shot);

  expect((await b.session.dispatch({ type: 'skip_angles' })).outcome).toBe('rejected');
  await vi.advanceTimersByTimeAsync(2000);
  expect(b.go.calls).toEqual([]);
});

/* ---- ganti mode bayar */

test('a mode switch from admin waits while a QR is on screen, and applies at once on the package', async () => {
  const waiting = booth('WAITING_PAYMENT', { payment: pending() });
  const before = waiting.session.snapshot;

  expect((await waiting.session.dispatch({ type: 'switch_mode' })).outcome).toBe('rejected');
  expect(waiting.session.snapshot).toBe(before);
  expect(waiting.session.maySwitchMode()).toBe(false);

  const choosing = booth('SELECT_PRINT');
  expect(choosing.session.maySwitchMode()).toBe(true);
  expect((await choosing.session.dispatch({ type: 'switch_mode' })).outcome).toBe('changed');
  expect(choosing.step()).toBe('SELECT_PRINT');
});

test('a mode switch waits while a payment request is on its way to Go', async () => {
  const b = booth('SELECT_PRINT', {}, { goId: null });
  let answer = () => undefined as unknown;
  const request = b.session.paymentRequest(() => new Promise<void>((r) => (answer = r)));

  expect(b.session.maySwitchMode()).toBe(false);
  expect((await b.session.dispatch({ type: 'switch_mode' })).outcome).toBe('rejected');

  answer();
  await request;
  expect((await b.session.dispatch({ type: 'switch_mode' })).outcome).toBe('changed');
});

test('a mode switch is let through on Registrasi and after a failed payment, and refused once paid', async () => {
  for (const step of ['REGISTRATION', 'SELECT_PRINT', 'PAYMENT_FAILED'] as const) expect((await booth(step).session.dispatch({ type: 'switch_mode' })).outcome).toBe('changed');
  for (const step of ['PAYMENT_SUCCESS', 'FRAME_SELECTION', 'EDITING', 'QR_READY'] as const)
    expect((await booth(step, { paidAt: '2026-12-11T10:00:00Z' }).session.dispatch({ type: 'switch_mode' })).outcome).toBe('rejected');
});

/* ---- admin mengganti mode: what the booth picks up from the config every few seconds */

type Admin = { freeMode?: boolean; freeDigitalOnly?: boolean; registrationScreen?: boolean; onScreenKeyboard?: boolean; timingScale?: number };

/** Admin's settings as the booth polls them, and the screen state a switch changes. */
function adminSwitch(session: BoothSession, admin: Admin, shown: Admin, qty = 1) {
  const view = { config: shown as BoothConfig | null, qty, busy: false, payError: 'lama' as string | null };
  const source = {
    /** What the cheap mode check answers. */
    admin: admin as Admin | Error,
    /** What the full config answers; null: the same as the check. */
    full: null as Admin | Promise<Admin> | null,
    configLoads: 0,
    async mode() {
      if (source.admin instanceof Error) throw source.admin;
      const a = source.admin;
      return { freeMode: a.freeMode === true, freeDigitalOnly: a.freeDigitalOnly === true, registrationScreen: a.registrationScreen === true, onScreenKeyboard: a.onScreenKeyboard !== false };
    },
    async config() {
      source.configLoads++;
      return (await (source.full ?? source.admin)) as BoothConfig;
    },
  };
  const sync = new ModeSync(session, source, { config: () => view.config, qty: () => view.qty, busy: () => view.busy, show: (p) => Object.assign(view, p) });
  return { sync, source, view };
}

/** A booth with no visit: Welcome. */
function idle() {
  const b = booth('SELECT_PRINT');
  b.session.clear();
  return b;
}

const paidMode = { freeMode: false, timingScale: 1 };

test('an idle booth picks up a switch, and loads the full config only when the mode changed', async () => {
  const m = adminSwitch(idle().session, { freeMode: true }, { freeMode: true });

  await m.sync.tick();
  expect(m.source.configLoads).toBe(0);

  m.source.admin = { freeMode: false };
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: false });
  expect(m.source.configLoads).toBe(1);
});

test('a switch moves a customer who has no QR yet, clears the old error and fixes the quantity', async () => {
  const b = booth('SELECT_PRINT');
  const m = adminSwitch(b.session, { freeMode: true, freeDigitalOnly: true }, paidMode, 5);

  await m.sync.tick();

  expect(m.view.config).toMatchObject({ freeMode: true, freeDigitalOnly: true });
  expect(m.view.qty).toBe(0);
  expect(m.view.payError).toBeNull();
  expect(b.step()).toBe('SELECT_PRINT');
});

test('a QR on screen keeps its mode, and the switch applies once it failed', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  const m = adminSwitch(b.session, { freeMode: true }, paidMode);

  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: false });
  expect(m.source.configLoads).toBe(0);

  await b.session.dispatch({ type: 'payment_failed', sessionId: 'b-1', orderId: 'o-1', status: 'EXPIRED' });
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: true });
});

test('a switch waits while a QR is being requested or a button is being handled', async () => {
  const b = booth('SELECT_PRINT');
  const m = adminSwitch(b.session, { freeMode: true }, paidMode);
  let answer = () => undefined as unknown;
  const request = b.session.paymentRequest(() => new Promise<void>((r) => (answer = r)));

  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: false });

  answer();
  await request;
  m.view.busy = true;
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: false });

  m.view.busy = false;
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: true });
});

test('a QR requested while the switch is loading the config stops the switch', async () => {
  const b = booth('SELECT_PRINT');
  const m = adminSwitch(b.session, { freeMode: true }, paidMode);
  let loaded = (_: Admin) => undefined as unknown;
  m.source.full = new Promise<Admin>((r) => (loaded = r));

  const syncing = m.sync.tick();
  await vi.advanceTimersByTimeAsync(0);
  expect(m.source.configLoads).toBe(1);
  const attempt = b.session.beginPaymentAttempt();
  await b.session.paymentRequest(() => created(b, attempt));
  loaded({ freeMode: true });
  await syncing;

  expect(m.view.config).toMatchObject({ freeMode: false });
  expect(b.step()).toBe('WAITING_PAYMENT');
});

test('a failed check, or a full config that fell back to the paid defaults, changes nothing', async () => {
  const m = adminSwitch(booth('SELECT_PRINT').session, {}, { freeMode: true });
  m.source.admin = new Error('down');
  await m.sync.tick();
  expect(m.view.config).toEqual({ freeMode: true });

  // The check says free, but the full config lost /api/config and fell back to paid.
  m.source.admin = { freeMode: true, freeDigitalOnly: true };
  m.source.full = paidMode;
  await m.sync.tick();
  expect(m.view.config).toEqual({ freeMode: true });
  expect(m.view.qty).toBe(1);

  // A failed check does not block the ticks after it.
  m.source.full = null;
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ freeMode: true, freeDigitalOnly: true });
});

test('Keyboard di Layar switched off reaches a customer mid-registration, and one with a QR without the other modes', async () => {
  const m = adminSwitch(booth('REGISTRATION').session, { ...paidMode, onScreenKeyboard: false }, { ...paidMode, onScreenKeyboard: true });
  await m.sync.tick();
  expect(m.view.config).toMatchObject({ onScreenKeyboard: false });

  const q = adminSwitch(booth('WAITING_PAYMENT', { payment: pending() }).session, { freeMode: true, onScreenKeyboard: false }, { ...paidMode, onScreenKeyboard: true });
  await q.sync.tick();
  expect(q.view.config).toMatchObject({ freeMode: false, onScreenKeyboard: false });
});

test('registration switched on in admin reaches a booth that is already open', async () => {
  const m = adminSwitch(idle().session, { freeMode: true, registrationScreen: true }, { freeMode: true });

  await m.sync.tick();

  expect(m.view.config).toMatchObject({ freeMode: true, registrationScreen: true });
});

/** Go's answer to a payment request the free page made. */
function freePageAsked(b: ReturnType<typeof booth>, paid: boolean) {
  return b.session.dispatch({
    type: 'payment_created',
    sessionId: 'b-1',
    attempt: b.session.beginPaymentAttempt(),
    goId: 'go-2',
    orderId: 'o-2',
    paid,
    quantity: 1,
    amount: paid ? 0 : 35000,
    qrString: 'qris',
    expiresAt: '2026-12-11T10:15:00.000Z',
    at: new Date().toISOString(),
    freeMode: true,
  });
}

test('a free page asked to pay drops the QR, expires its Go session and fetches the new config', async () => {
  const b = booth('SELECT_PRINT', {}, { goId: null });

  const r = await freePageAsked(b, false);
  await vi.advanceTimersByTimeAsync(9000);

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('SELECT_PRINT');
  expect(b.session.snapshot?.payment).toBeNull();
  expect(b.session.goId).toBeNull();
  expect(b.go.of('expire')).toEqual([['expire', 'go-2']]);
  expect(b.go.of('configOutdated')).toHaveLength(1);
  expect(b.go.of('paymentStatus')).toEqual([]);
});

test('a free session paid straight away is not outdated', async () => {
  const b = booth('SELECT_PRINT', {}, { goId: null });

  await freePageAsked(b, true);

  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.go.of('configOutdated')).toEqual([]);
});

/* ---- timeout dan layar */

test('a customer who has not paid and goes quiet is cancelled, and the Go session expires', async () => {
  for (const step of ['SELECT_PRINT', 'WAITING_PAYMENT', 'PAYMENT_FAILED'] as const) {
    const b = booth(step, { payment: step === 'SELECT_PRINT' ? null : pending() });

    expect((await b.session.dispatch({ type: 'timeout' })).outcome).toBe('changed');
    expect(b.step()).toBe('CANCELLED');
    expect(b.go.calls).toEqual([['expire', 'go-1']]);
    expect(screenOf(b.session.snapshot!)).toBe('welcome');
  }
});

test('a Registrasi left alone ends the visit and expires the Go session', async () => {
  const b = booth('REGISTRATION');
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('CANCELLED');
  expect(b.go.calls).toEqual([['expire', 'go-1']]);
  expect(b.session.pendingRegistration).toBeNull();
});

test('a quiet customer on Pilih frame gets the frame on screen and shooting starts', async () => {
  const b = booth('FRAME_SELECTION', { paidAt: '2026-12-11T10:00:00Z', templateId: template.id });

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('READY');
  expect(b.session.snapshot?.templateId).toBe(template.id);
  expect(b.go.calls).toEqual([['shooting', 'go-1']]);
});

test('a quiet customer on Pilih frame with no frame chosen yet gets the first one', async () => {
  const b = booth('FRAME_SELECTION', { paidAt: '2026-12-11T10:00:00Z' });

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('READY');
  expect(b.session.snapshot?.templateId).toBe(template.id);
});

test('a quiet customer on Review moves on to Pilih foto', async () => {
  const b = booth('REVIEW', shot);

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('PHOTO_SELECTION');
});

test('a quiet customer on Pilih foto gets photos picked for the frame and goes to Edit', async () => {
  const b = booth('PHOTO_SELECTION', { ...shot, templateId: template.id });

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('EDITING');
  const ids = b.session.snapshot!.slots.map((x) => x.photoId);
  expect(ids).toHaveLength(template.photoCount);
  expect(ids.every((id) => ['p0', 'p1', 'p2', 'p3'].includes(id))).toBe(true);
});

test('a quiet customer on Pilih foto gets a random pick, one photo per pose, like the Pilihkan button', async () => {
  // Two shots of each pose; the frame takes one per pose.
  const photos = [0, 1].flatMap((a) => [photo(a), { ...photo(a), id: `p${a}b`, shot: 1 }]);
  const picks = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const b = booth('PHOTO_SELECTION', { photos, templateId: template.id });
    await b.session.dispatch({ type: 'timeout' });
    const ids = b.session.snapshot!.slots.map((x) => x.photoId);
    expect(new Set(ids.map((id) => photos.find((p) => p.id === id)!.angle))).toEqual(new Set([0, 1]));
    picks.add(ids.join());
  }
  expect(picks.size).toBeGreaterThan(1);
});

test('a quiet customer on Edit keeps the edits made so far and goes to Pratinjau', async () => {
  const b = booth('EDITING', { ...shot, templateId: template.id, slots: [{ slotIndex: 0, photoId: 'p1', edit: zoomed }] });

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('FINAL_PREVIEW');
  expect(b.session.snapshot?.slots[0].edit.zoom).toBe(1.5);
});

test('a quiet customer on Pratinjau has the strip composed as if confirmed', async () => {
  const b = booth('FINAL_PREVIEW', { ...shot, templateId: template.id });

  await b.session.dispatch({ type: 'timeout' });

  expect(b.step()).toBe('COMPOSING');
  expect(b.go.of('compose')).toEqual([['compose', 'go-1', template.id]]);
});

test('the QR left alone finishes, and Selesai, Error and Batal left alone go back to Welcome', async () => {
  const qr = booth('QR_READY');
  await qr.session.dispatch({ type: 'timeout' });
  expect(qr.step()).toBe('FINISHED');

  for (const step of ['FINISHED', 'ERROR', 'CANCELLED'] as const) {
    const b = booth(step);
    expect((await b.session.dispatch({ type: 'timeout' })).outcome).toBe('changed');
    expect(screenOf(b.session.snapshot!)).toBe('welcome');
    expect(b.go.calls).toEqual([]);
  }
});

test('a quiet customer is taken to press the button of the Langkah, so the booth can give that button its voice and robot', () => {
  const quiet: [BoothStep, string | null][] = [
    ['SELECT_PRINT', 'cancel'],
    ['FRAME_SELECTION', 'frame'],
    ['REVIEW', 'choose_frame'],
    ['PHOTO_SELECTION', 'photos'],
    ['EDITING', 'edit_done'],
    ['FINAL_PREVIEW', 'confirm'],
    ['QR_READY', 'finish'],
    // No button: the visit ends.
    ['FINISHED', 'timeout'],
    ['READY', null],
  ];
  for (const [step, button] of quiet) expect(booth(step, { ...shot, paidAt }).session.timeoutEvent()?.type ?? null).toBe(button);
});

test('the button a quiet customer is taken to press moves the Langkah like the timeout', async () => {
  const b = booth('REVIEW', { ...shot, paidAt });

  await b.session.dispatch(b.session.timeoutEvent()!);

  expect(b.step()).toBe('PHOTO_SELECTION');
});

test('Langkah without a timeout ignore it', async () => {
  for (const step of ['PAYMENT_SUCCESS', 'READY', 'ROBOT_MOVING', 'RETAKE', 'COMPOSING'] as const) {
    const b = booth(step, { ...shot, paidAt: '2026-12-11T10:00:00Z' });
    expect((await b.session.dispatch({ type: 'timeout' })).outcome).toBe('rejected');
    expect(b.step()).toBe(step);
  }
});

test('each Langkah shows its screen', () => {
  const screens: [BoothStep, string][] = [
    ['REGISTRATION', 'register'],
    ['SELECT_PRINT', 'pay'],
    ['WAITING_PAYMENT', 'pay'],
    ['PAYMENT_FAILED', 'pay'],
    ['PAYMENT_SUCCESS', 'pay'],
    ['FRAME_SELECTION', 'tpl'],
    ['READY', 'ready'],
    ['ROBOT_MOVING', 'session'],
    ['RETAKE', 'session'],
    ['REVIEW', 'review'],
    ['PHOTO_SELECTION', 'pick'],
    ['EDITING', 'edit'],
    ['FINAL_PREVIEW', 'final'],
    ['COMPOSING', 'print'],
    ['QR_READY', 'qr'],
    ['FINISHED', 'thanks'],
    ['ERROR', 'error'],
    ['CANCELLED', 'welcome'],
  ];
  expect(screens.map(([s]) => [s, screenOf(snapshot(s))])).toEqual(screens);
});

/* ---- restart di setiap Langkah */

/** The booth restarts: a new BoothSession loads what the previous one saved. */
function restart(b: { storage: ReturnType<typeof memoryStorage>; session?: BoothSession }) {
  const go = fakeGo();
  const robot = fakeRobot();
  if (b.session?.snapshot) b.session.patch({}); // booth() sets the Go ids after the first save
  const voice = fakeVoice();
  const session = new BoothSession({ backend: go.backend, storage: b.storage, ...defaults, robot: robot.port, voice: voice.port, initial: readSaved(b.storage) });
  return { session, go, robot, heard: voice.heard, step: () => session.snapshot?.status };
}

const paidAt = '2026-12-11T09:55:00.000Z';

test.each<[BoothStep, Partial<SessionSnapshot>]>([
  ['REGISTRATION', {}],
  ['SELECT_PRINT', {}],
  ['PAYMENT_FAILED', {}],
  ['PAYMENT_SUCCESS', { paidAt }],
  ['FRAME_SELECTION', { paidAt }],
  ['READY', { paidAt }],
  ['REVIEW', { paidAt, ...shot }],
  ['PHOTO_SELECTION', { paidAt, ...shot }],
  ['EDITING', { paidAt, ...toPrint }],
  ['FINAL_PREVIEW', { paidAt, ...toPrint }],
  ['QR_READY', { paidAt, gallery: { url: 'https://drive/go-1', expiresAt: '2026-12-12T10:00:00.000Z' } }],
])('a restart in %s stays there', async (status, extra) => {
  const r = restart(booth(status, extra));
  await vi.advanceTimersByTimeAsync(0);

  expect(r.step()).toBe(status);
  expect(r.session.goId).toBe('go-1');
  expect(r.go.calls).toEqual([]);
});

test.each<BoothStep>(['READY', 'ROBOT_MOVING'])('a restart in %s counts down on Siap again, then watches the robot anew', async (status) => {
  const r = restart(booth(status, { paidAt }));

  expect(r.step()).toBe('READY');
  await vi.advanceTimersByTimeAsync(2999);
  expect(r.robot.watching()).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);

  expect(r.step()).toBe('ROBOT_MOVING');
  expect(r.robot.watching().map((w) => w.shoot)).toEqual([{ retakeAngle: null }]);
});

test('a restart in Registrasi after payment carries on from Lunas', async () => {
  const r = restart(booth('REGISTRATION', { paidAt }));

  expect(r.step()).toBe('PAYMENT_SUCCESS');
});

test('a restart while the QR waits to be paid keeps it and goes on polling', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  const r = restart(b);
  r.go.payment = [{ paid: true, status: 'paid' }];

  await vi.advanceTimersByTimeAsync(3000);

  expect(r.go.of('paymentStatus')).toEqual([['paymentStatus', 'o-1']]);
  expect(r.step()).toBe('PAYMENT_SUCCESS');
});

test('a restart in Memotret goes back to Siap', () => {
  expect(restart(booth('ROBOT_MOVING', { paidAt })).step()).toBe('READY');
});

test('a restart in Retake goes back to Review and turns the robot off', () => {
  const r = restart(booth('RETAKE', { paidAt, ...shot, retakenAngles: [1] }));

  expect(r.step()).toBe('REVIEW');
  expect(r.session.snapshot?.retakenAngles).toEqual([1]);
  expect(r.go.of('robotOff')).toHaveLength(1);
});

test.each<BoothStep>(['FINISHED', 'ERROR', 'CANCELLED'])('a restart in %s opens Welcome, where the visit ends like one left alone', async (status) => {
  const r = restart(booth(status, { paidAt }));
  const ended = booth(status, { paidAt });
  await ended.session.dispatch({ type: 'timeout' });

  expect(r.step()).toBe(ended.step());
  expect(screenOf(r.session.snapshot!)).toBe('welcome');
  expect(r.go.calls).toEqual([]);
});

/* ---- snapshot lama */

/** A snapshot saved by an older booth under a Langkah name this one no longer has. */
function savedAs(status: string, extra: Partial<SessionSnapshot> = {}) {
  const b = booth('REVIEW', extra);
  b.session.patch({});
  const raw = JSON.parse(b.storage.getItem('pb.glambot')!);
  raw.snap.status = status;
  b.storage.setItem('pb.glambot', JSON.stringify(raw));
  return { storage: b.storage };
}

const oldPrint = { jobId: '', status: 'PRINTING' as const, progress: 30, copies: 1, error: null, userMessage: null };

test('an old RENDERING snapshot is Menyusun hasil before the strip reached Go: back to Pratinjau', () => {
  const r = restart(savedAs('RENDERING', { paidAt, ...toPrint, print: { ...oldPrint, status: 'RENDERING' } }));

  expect(r.step()).toBe('FINAL_PREVIEW');
  expect(r.go.of('print')).toEqual([]);
});

test.each(['PRINTING', 'PRINT_SUCCESS', 'PRINT_FAILED'])('an old %s snapshot already sent the strip: the QR opens, nothing is printed', async (old) => {
  const r = restart(savedAs(old, { paidAt, ...toPrint, print: oldPrint }));
  await vi.advanceTimersByTimeAsync(0);

  expect(r.step()).toBe('QR_READY');
  expect(r.session.snapshot?.gallery).toMatchObject({ url: 'https://drive/go-1' });
  expect(r.go.of('print')).toEqual([]);
});

test.each(['POSE_GUIDANCE', 'COUNTDOWN', 'CAPTURING', 'CAPTURE_SUCCESS', 'ANGLE_COMPLETE'])('an old %s snapshot was Memotret: back to Siap', (old) => {
  expect(restart(savedAs(old, { paidAt })).step()).toBe('READY');
});

test('an old SESSION_COMPLETE snapshot opens Review', () => {
  expect(restart(savedAs('SESSION_COMPLETE', { paidAt, ...shot })).step()).toBe('REVIEW');
});

test('an unknown Langkah of a paid visit goes back to Pilih frame', () => {
  const r = restart(savedAs('SOMETHING_NEW', { paidAt, ...shot }));

  expect(r.step()).toBe('FRAME_SELECTION');
  expect(r.session.goId).toBe('go-1');
});

test('an unknown Langkah of an unpaid visit opens Welcome and expires its Go session', () => {
  const r = restart(savedAs('SOMETHING_NEW'));

  expect(screenOf(r.session.snapshot!)).toBe('welcome');
  expect(r.go.calls).toEqual([['expire', 'go-1']]);
});

/* ---- satu kunci */

test('boot drops the pb.session key the Node server left behind; only pb.glambot is written', async () => {
  const storage = memoryStorage();
  storage.setItem('pb.session', JSON.stringify({ id: 's-1', token: 't' }));
  const session = new BoothSession({ backend: fakeGo().backend, storage, ...defaults, robot: fakeRobot().port });

  session.start(snapshot('SELECT_PRINT'));
  await session.dispatch({ type: 'cancel' });

  expect([...storage.m.keys()]).toEqual(['pb.glambot']);
});

/* ---- suara masuk Langkah */

test('a Langkah on a new screen queues that screen voice behind what plays', async () => {
  const b = booth('REGISTRATION', {}, { goId: null });

  await b.session.dispatch({ type: 'register', name: 'Rina', email: 'rina@gmail.com' });

  expect(b.heard).toEqual(['pay_mode', 'pay_qty']);
});

test('a Langkah on the screen the one before was on says nothing: the QR after the package', async () => {
  const b = booth('SELECT_PRINT');

  await created(b, b.session.beginPaymentAttempt());

  expect(b.step()).toBe('WAITING_PAYMENT');
  expect(b.heard).toEqual([]);
});

test('Lunas cuts in with pay_ok, though the pay screen stays', async () => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });
  b.go.payment = [{ paid: true, status: 'paid' }];

  await b.session.checkPayment();

  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.heard).toEqual(['!pay_ok']);
});

test.each<['EXPIRED' | 'FAILED', string]>([
  ['EXPIRED', '!pay_qr_expired'],
  ['FAILED', '!pay_retry'],
])('a QR that ends %s cuts in with %s', async (status, cue) => {
  const b = booth('WAITING_PAYMENT', { payment: pending() });

  await b.session.dispatch({ type: 'payment_failed', sessionId: 'b-1', orderId: 'o-1', status });

  expect(b.step()).toBe('PAYMENT_FAILED');
  expect(b.heard).toEqual([cue]);
});

test('in free mode the pay screen cuts in with pay_free as it opens, and says nothing more on it', async () => {
  const b = booth('REGISTRATION', {}, { goId: null, free: true });

  await b.session.dispatch({ type: 'register', name: 'Rina', email: 'rina@gmail.com' });
  await created(b, b.session.beginPaymentAttempt(), { paid: true });

  expect(b.step()).toBe('PAYMENT_SUCCESS');
  expect(b.heard).toEqual(['!pay_free']);
});

test('Siap cuts in with the countdown, so it starts with the digits on screen', async () => {
  const b = booth('FRAME_SELECTION', { paidAt });

  await b.session.dispatch({ type: 'frame', templateId: template.id });

  expect(b.heard).toEqual(['!countdown']);
});

test('the shoot ending opens Review with its voice', async () => {
  const b = booth('ROBOT_MOVING', { paidAt, ...shot });

  await b.session.dispatch({ type: 'angles_skipped', sessionId: 'b-1' });

  expect(b.heard).toEqual(['review_show']);
});

test('a Review without one photo cuts in with err_general instead', async () => {
  const b = booth('ROBOT_MOVING', { paidAt });

  await b.session.dispatch({ type: 'angles_skipped', sessionId: 'b-1' });

  expect(b.step()).toBe('REVIEW');
  expect(b.heard).toEqual(['!err_general']);
});

test('a print that went out cuts in with print_done, then the QR opens with its voice', async () => {
  const b = booth('FINAL_PREVIEW', toPrint);

  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(0);
  expect(b.heard).toEqual(['print_wait', '!print_done']);

  await vi.advanceTimersByTimeAsync(2500);
  expect(b.step()).toBe('QR_READY');
  expect(b.heard).toEqual(['print_wait', '!print_done', 'qr_show']);
});

test('a digital-only package prints nothing and shows the QR while composing: no print_done, no second qr_show', async () => {
  const b = booth('FINAL_PREVIEW', { ...toPrint, quantity: 0 });

  await b.session.dispatch({ type: 'confirm' });
  await vi.advanceTimersByTimeAsync(0);

  expect(b.step()).toBe('QR_READY');
  expect(b.heard).toEqual(['qr_show']);
});

/* ---- suara tombol */

test.each<[BoothStep, CustomerEvent['type'], string, Partial<SessionSnapshot>]>([
  ['REVIEW', 'choose_frame', '!review_ok', shot],
  ['PHOTO_SELECTION', 'photos', '!pick_ok', shot],
  ['EDITING', 'edit_done', '!edit_ok', toPrint],
])('in %s, pressing %s cuts in with %s at once', (status, button, cue, extra) => {
  const b = booth(status, { paidAt, ...extra });

  b.session.pressed(button);

  expect(b.heard).toEqual([cue]);
});

test('a button without a voice says nothing', () => {
  const b = booth('FRAME_SELECTION', { paidAt });

  b.session.pressed('frame');

  expect(b.heard).toEqual([]);
});

test('the button the table presses for a quiet customer has the voice a customer gets', () => {
  const b = booth('REVIEW', { paidAt, ...shot });

  b.session.pressed(b.session.timeoutEvent()!.type);

  expect(b.heard).toEqual(['!review_ok']);
});

/* ---- suara saat kunjungan mulai dan saat restart */

test.each<[boolean, BoothStep, string[]]>([
  [false, 'REGISTRATION', ['reg_show']],
  [false, 'SELECT_PRINT', ['pay_mode', 'pay_qty']],
  [true, 'SELECT_PRINT', ['!pay_free']],
])('a new visit (free mode %s) opening on %s says %s', (free, status, cues) => {
  const voice = fakeVoice();
  const session = new BoothSession({ backend: fakeGo().backend, storage: memoryStorage(), ...defaults, robot: fakeRobot().port, voice: voice.port, free: () => free });

  session.start(snapshot(status));

  expect(voice.heard).toEqual(cues);
});

test('a restart says nothing until the booth shows the visit again; then its Langkah speaks as on entering it, once', () => {
  const r = restart(booth('PAYMENT_SUCCESS', { paidAt }));
  expect(r.heard).toEqual([]);

  r.session.resume();
  r.session.resume();

  expect(r.heard).toEqual(['!pay_ok']);
});

test.each<[string, BoothStep, Partial<SessionSnapshot>, string[]]>([
  ['the QR waiting to be paid', 'WAITING_PAYMENT', { payment: pending() }, ['pay_mode', 'pay_qty']],
  ['an expired QR', 'PAYMENT_FAILED', { payment: { ...pending(), status: 'EXPIRED' } }, ['!pay_qr_expired']],
  ['Memotret, now Siap again', 'ROBOT_MOVING', { paidAt }, ['!countdown']],
  ['a Review without photos', 'REVIEW', { paidAt }, ['!err_general']],
  ['a strip Go already has, now the QR', 'COMPOSING', { paidAt, ...toPrint, print: { jobId: '', status: 'COMPLETED', progress: 100, copies: 1, error: null, userMessage: null, stripSent: true } }, ['qr_show']],
])('a restart in %s says what entering it says', (_name, status, extra, cues) => {
  const r = restart(booth(status, extra));

  r.session.resume();

  expect(r.heard).toEqual(cues);
});
