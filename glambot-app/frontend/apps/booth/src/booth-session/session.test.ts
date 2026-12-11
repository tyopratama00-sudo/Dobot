import { DEFAULT_TEMPLATES, type SessionSnapshot, type SessionState } from '@photobooth/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BoothSession, readSaved, type BackendPort, type LocalPort } from './session';

/** Go backend as the booth sees it: records every call, answers at once. */
function fakeGo() {
  const calls: unknown[][] = [];
  let robotReady = true;
  const backend: BackendPort = {
    expireSession: (goId) => void calls.push(['expire', goId]),
    startShooting: (goId) => void calls.push(['shooting', goId]),
    enableRobot: async (only) => {
      calls.push(['robot', only]);
      if (!robotReady) throw Object.assign(new Error('robot busy'), { userMessage: 'Robot belum siap. Coba lagi sebentar.' });
    },
    saveRegistration: async (goId, body) => {
      calls.push(['registration', goId, body]);
      return { name: body.name, email: body.email, whatsapp: body.whatsapp };
    },
  };
  return { backend, calls, robotOff: () => void (robotReady = false) };
}

function fakeLocal() {
  const hooks = { onRender: () => undefined as unknown };
  const calls: unknown[][] = [];
  const local: LocalPort = {
    stopPayment: () => void calls.push(['stopPayment']),
    render: (t) => {
      hooks.onRender();
      calls.push(['render', t.id]);
    },
  };
  return Object.assign(hooks, { local, calls });
}

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

const template = DEFAULT_TEMPLATES[0];

function snapshot(status: SessionState, extra: Partial<SessionSnapshot> = {}): SessionSnapshot {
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

function booth(status: SessionState, extra: Partial<SessionSnapshot> = {}, ids: { goId?: string | null } = {}) {
  const go = fakeGo();
  const out = fakeLocal();
  const storage = memoryStorage();
  const session = new BoothSession({ backend: go.backend, local: out.local, storage, templates: () => [template] });
  session.start(snapshot(status, extra));
  session.goId = ids.goId === undefined ? 'go-1' : ids.goId;
  return { session, go, out, storage, step: () => session.snapshot?.status };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

test('Lanjut on registration opens the package and keeps the registration for after payment', async () => {
  const b = booth('REGISTRATION', {}, { goId: null });

  const r = await b.session.dispatch({ type: 'register', name: 'Rina', email: 'rina@gmail.com' });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('SELECT_PRINT');
  expect(b.go.calls).toEqual([]);
  expect(b.session.pendingRegistration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
});

test('once paid, begin saves the waiting registration on the Go session, then opens frame selection', async () => {
  const b = booth('PAYMENT_SUCCESS', { paidAt: new Date().toISOString() });
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  const r = await b.session.dispatch({ type: 'begin' });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('FRAME_SELECTION');
  expect(b.go.calls).toEqual([['registration', 'go-1', { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' }]]);
  expect(r.snapshot?.registration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
  expect(b.session.pendingRegistration).toBeNull();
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

test('retake turns the robot on for that one pose, then moves to Retake', async () => {
  const b = booth('REVIEW', shot);

  const r = await b.session.dispatch({ type: 'retake', angle: 2 });

  expect(r.outcome).toBe('changed');
  expect(b.step()).toBe('RETAKE');
  expect(b.go.calls).toEqual([['robot', [3]]]);
  expect(b.session.snapshot).toMatchObject({ retakenAngles: [2], capture: { angle: 2, retakeAngle: 2 } });
});

test('retake with the robot unavailable stays on Review and tells the customer', async () => {
  const b = booth('REVIEW', shot);
  b.go.robotOff();

  await expect(b.session.dispatch({ type: 'retake', angle: 2 })).rejects.toMatchObject({ userMessage: 'Robot belum siap. Coba lagi sebentar.' });

  expect(b.step()).toBe('REVIEW');
  expect(b.session.snapshot?.retakenAngles).toEqual([]);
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

  await b.session.dispatch({ type: 'confirm' });
  expect(b.step()).toBe('RENDERING');
  expect(b.session.snapshot?.print).toMatchObject({ status: 'RENDERING', copies: 1 });
  expect(b.out.calls).toEqual([['render', template.id]]);
  expect((await b.session.dispatch({ type: 'confirm' })).outcome).toBe('already');
  expect(b.out.calls).toHaveLength(1);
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

  await b.session.dispatch({ type: 'auto_complete' });

  expect(b.step()).toBe('RENDERING');
  expect(b.session.snapshot?.templateId).toBe(template.id);
  expect(b.session.snapshot?.slots).toHaveLength(template.photoCount);
  expect(b.out.calls).toEqual([['render', template.id]]);
});

test('cancelling before payment stops the payment, expires the Go session and forgets the registration', async () => {
  const b = booth('WAITING_PAYMENT');
  b.session.pendingRegistration = { name: 'Rina', email: 'rina@gmail.com', whatsapp: '' };

  await b.session.dispatch({ type: 'cancel' });

  expect(b.step()).toBe('CANCELLED');
  expect(b.out.calls).toEqual([['stopPayment']]);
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
  const reloaded = new BoothSession({ backend: fakeGo().backend, local: fakeLocal().local, storage: b.storage, templates: () => [template], initial: saved });

  expect(reloaded.snapshot?.status).toBe('SELECT_PRINT');
  expect(reloaded.pendingRegistration).toEqual({ name: 'Rina', email: 'rina@gmail.com', whatsapp: '' });
});

test('the render starts from the slots the Langkah moved with, not the ones before', async () => {
  const b = booth('PHOTO_SELECTION', shot);
  let seen: number | undefined;
  b.out.onRender = () => (seen = b.session.snapshot?.slots.length);

  await b.session.dispatch({ type: 'auto_complete' });

  expect(seen).toBe(template.photoCount);
});

test('cancel forgets the Go session in the saved snapshot too', async () => {
  const b = booth('SELECT_PRINT');

  await b.session.dispatch({ type: 'cancel' });

  expect(readSaved(b.storage)?.goId).toBeNull();
  expect(b.go.calls).toEqual([['expire', 'go-1']]);
});
