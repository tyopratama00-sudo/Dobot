import { activePhotos, autoPick, canRetake, randomPick, DEFAULT_TEMPLATE_ID, defaultEdit, type PhotoTemplate, type SessionCommand } from '@photobooth/shared';

import type { SessionSnapshot } from './snapshot';

/**
 * Langkah booth (GLOSSARY: Langkah, ADR 0005): one row each in the table below. Names are
 * still the old status codes, not yet the 18 Langkah of ADR 0005.
 */
export type BoothStep =
  | 'IDLE'
  | 'REGISTRATION'
  | 'SELECT_PRINT'
  | 'WAITING_PAYMENT'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_SUCCESS'
  | 'FRAME_SELECTION'
  | 'READY'
  | 'ROBOT_MOVING'
  | 'RETAKE'
  | 'REVIEW'
  | 'PHOTO_SELECTION'
  | 'EDITING'
  | 'FINAL_PREVIEW'
  | 'COMPOSING'
  | 'QR_READY'
  | 'FINISHED'
  | 'ERROR'
  | 'CANCELLED';

/** Layar: the screen a Langkah is shown on. */
export type BoothScreen = 'welcome' | 'pay' | 'register' | 'ready' | 'session' | 'review' | 'tpl' | 'pick' | 'edit' | 'final' | 'print' | 'qr' | 'thanks' | 'error';

/** Customer commands that move the Langkah. */
export type CustomerEvent =
  | Extract<
      SessionCommand,
      { type: 'begin' | 'register' | 'frame' | 'move' | 'retake' | 'choose_frame' | 'photos' | 'edit_done' | 'back' | 'confirm' | 'auto_complete' | 'finish' | 'cancel' | 'retry_payment' | 'skip_angles' }
    >
  /** The customer went quiet for the page's time limit; the row's `timeout` says what that means. */
  | { type: 'timeout' };

/**
 * Results of async work (payment, render, print, robot). Each carries the id of the booth
 * session that started the work, so a result of an earlier session is rejected.
 */
export type ResultEvent = { sessionId: string } & (
  | {
      type: 'payment_created';
      /** From `BoothSession.beginPaymentAttempt`: only the newest request counts. */
      attempt: number;
      goId: string;
      orderId: string;
      /** Paid at once (free voucher, free mode). */
      paid: boolean;
      quantity: number;
      amount: number;
      qrString: string;
      expiresAt: string;
      at: string;
      /** Asked from the free page: a QR to pay means the price changed since the config was loaded. */
      freeMode?: boolean;
    }
  | { type: 'payment_confirmed'; orderId: string; at: string }
  | { type: 'payment_failed'; orderId: string; status: 'EXPIRED' | 'FAILED' }
  /** The strip is composed and saved on the Go session. */
  | { type: 'composed' }
  | { type: 'render_failed'; error: string; userMessage: string | null }
  | { type: 'printed' }
  | { type: 'print_failed'; error: string; userMessage: string | null }
  | { type: 'gallery_ready'; url: string; preview?: string; expiresAt: string }
  /** The shoot ran past the Langkah's `captureLimit`: only rescues a stuck robot. */
  | { type: 'capture_limit' }
  /** Robot off and the photos shot so far collected. */
  | { type: 'angles_skipped' }
  /** ROBOT_UNAVAILABLE: the robot stayed off after the retries of `enableRobot`. */
  | { type: 'robot_unavailable'; userMessage: string }
  | RobotObservation
);

/** What the robot port reports while it watches a shoot (Memotret, Retake). */
export type RobotObservation =
  /** The robot moves to a pose, or holds it while the customer gets ready (until `prepEnd`, epoch ms). */
  | { type: 'robot_pose'; phase: 'move' | 'prep'; angle: number; prepEnd: number | null }
  /** Go fires the shutter at `at` (epoch ms). */
  | { type: 'shutter_armed'; at: number }
  /** A new photo of pose `angle` is on the snapshot. */
  | { type: 'photo_arrived'; angle: number }
  /** Every pose is shot, or the robot stopped on its own: nothing more will be shot. */
  | { type: 'sequence_done' }
  /** The robot or camera could not be watched any more; the shoot waits for its `captureLimit`. */
  | { type: 'robot_failed'; userMessage: string };

/** Admin switched the payment mode (gratis, berbayar, registrasi): it applies only where the table allows it. */
export type AdminEvent = { type: 'switch_mode' };

export type BoothEvent = CustomerEvent | ResultEvent | AdminEvent;
export type BoothEventType = BoothEvent['type'];

export type PendingRegistration = { name: string; email: string; whatsapp: string };

export type Effect =
  /** Save the Registrasi typed before the package on the now-paid Go session. */
  | { type: 'flushRegistration' }
  /** Robot shoots only these poses (1-based). A failure comes back as `robot_unavailable`. */
  | { type: 'enableRobot'; only: number[] }
  /** Robot off, the shot in flight collected, then `angles_skipped`. */
  | { type: 'skipAngles' }
  /** Go session → shooting, then robot on. */
  | { type: 'startShooting' }
  /** Siap: count the seconds down on the snapshot, then `move`. */
  | { type: 'readyCountdown' }
  /** Watch the robot through the robot port; what it reports comes back as events. */
  | { type: 'watchRobot' }
  /** Stop polling and drop any payment request still on its way. */
  | { type: 'stopPayment' }
  | { type: 'pollPayment' }
  /** Expire the Go session the visit had before this transition, or the one named. */
  | { type: 'expireSession'; goId?: string }
  /** The prices on screen are out of date: fetch the config again. */
  | { type: 'configOutdated' }
  | { type: 'render'; template: PhotoTemplate }
  /** Ask Go for the QR target of a strip it already has, then `gallery_ready`. */
  | { type: 'galleryLinks' }
  /** Fire and forget. */
  | { type: 'disableRobot' }
  /** Say something on an event that keeps the Langkah (a print that went out). */
  | { type: 'say'; voice: Voice };

export interface Transition {
  to: BoothStep;
  patch?: Partial<SessionSnapshot>;
  /** Set (or drop, with null) the Registrasi kept until payment. */
  registration?: PendingRegistration | null;
  /** Forget the Go session ids; an `expireSession` effect still gets the old one. */
  forgetGo?: true;
  /** The Go session and order this Langkah now belongs to. */
  go?: { goId: string; orderId: string };
  /**
   * Started after the Langkah moved, so they see the new snapshot. The Langkah moves first;
   * an effect that fails comes back as an event (ADR 0005, Konsekuensi).
   */
  after?: Effect[];
}

/** Slot edits from the edit screen, laid over the slots the session holds. */
export function withEdits(slots: SessionSnapshot['slots'], edits: { slotIndex: number; edit: SessionSnapshot['slots'][number]['edit'] }[]) {
  return slots.map((x) => ({ ...x, edit: edits.find((y) => y.slotIndex === x.slotIndex)?.edit ?? x.edit }));
}

export interface StepContext {
  templates: PhotoTemplate[];
  /** Length of the package the booth sells (admin), in seconds. */
  packageSeconds: number;
}

type Handler<T extends BoothEventType> = (s: SessionSnapshot, e: Extract<BoothEvent, { type: T }>, ctx: StepContext) => Transition | null;
type Handlers = { [T in BoothEventType]?: Handler<T> };

interface Row {
  /** Layar of this Langkah. */
  screen: BoothScreen;
  on?: Handlers;
  /** Events that already led here: a double tap, a stale button or a repeated result. */
  already?: BoothEventType[];
  /** Tujuan tombol Kembali. */
  back?: BoothStep;
  /** Saat restart: where a saved snapshot of this Langkah resumes; none (or null) keeps it. */
  restart?: (s: SessionSnapshot) => Transition | null;
  /** Boleh ganti mode bayar: nothing here is paid for or waiting to be paid. */
  switchMode?: true;
  /** Not paid yet: the payment timer runs, and the error screen may reset at once. */
  unpaid?: true;
  /** The robot may be moving: a visit left here turns it off, and the booth watches it. */
  robot?: true;
  /** Batas waktu Memotret (ms): a shoot still running this long after the Langkah began is cut short, as if skipped. */
  captureLimit?: (s: SessionSnapshot, ctx: StepContext) => number;
  /** The visit is over (Welcome, Batal, Selesai): no heartbeat, no Registrasi sent. */
  ended?: true;
  /** Saat timeout: the button the quiet customer is taken to press, or a Transition when there is none; none ignores it. */
  timeout?: (s: SessionSnapshot, ctx: StepContext) => CustomerEvent | Transition;
  /** Suara tombol: said the moment the customer presses the button (or the table presses it for them), before its event. */
  buttonVoice?: Partial<Record<CustomerEvent['type'], string>>;
  /** Suara masuk Langkah, played on entering it (and on a restart in it); none: the voice of its screen, when the screen is new. */
  voice?: (s: SessionSnapshot, v: VoiceContext) => Voice | null;
}

/** What the booth says: `cut` stops the clip playing, else it waits for it. */
export type Voice = { cues: string[]; cut?: boolean };

export interface VoiceContext {
  /** Admin Free Mode: the pay screen is the free page. */
  free: boolean;
  /** The Langkah before was on another screen (or there was none). */
  newScreen: boolean;
}

/** The voice of a screen, queued as it opens. */
const SCREEN_VOICE: Partial<Record<BoothScreen, string[]>> = {
  pay: ['pay_mode', 'pay_qty'],
  register: ['reg_show'],
  review: ['review_show'],
  tpl: ['tpl_type'],
  pick: ['pick_show'],
  edit: ['edit_show'],
  final: ['final_show'],
  print: ['print_wait'],
  qr: ['qr_show'],
  thanks: ['thanks'],
  error: ['err_general'],
};

const screenVoice = (s: SessionSnapshot, v: VoiceContext): Voice | null => {
  const cues = v.newScreen ? SCREEN_VOICE[screenOf(s)] : undefined;
  return cues ? { cues } : null;
};

/** On the pay screen: the free page cuts in with pay_free as it opens and says nothing more; else `paid`. */
const payVoice =
  (paid: (s: SessionSnapshot, v: VoiceContext) => Voice | null = screenVoice) =>
  (s: SessionSnapshot, v: VoiceContext): Voice | null =>
    v.free ? (v.newScreen ? { cues: ['pay_free'], cut: true } : null) : paid(s, v);

function templateFor(s: SessionSnapshot, templates: PhotoTemplate[]): PhotoTemplate {
  const n = activePhotos(s.photos).length;
  return templates.find((t) => t.id === s.templateId) ?? templates.find((t) => t.photoCount <= n) ?? templates[0];
}

/** Confirm, or the idle timeout: fill any empty slot from the shot photos, then render. */
function toRendering(s: SessionSnapshot, _e: BoothEvent, ctx: StepContext): Transition {
  const t = templateFor(s, ctx.templates);
  let slots = s.slots;
  if (slots.length < t.photoCount) {
    const ids = autoPick(activePhotos(s.photos).map((p) => p.id), t.photoCount);
    slots = ids.map((photoId, slotIndex) => ({ slotIndex, photoId, edit: s.slots[slotIndex]?.edit ?? defaultEdit() }));
  }
  return {
    to: 'COMPOSING',
    patch: { templateId: t.id, slots, print: { jobId: '', status: 'RENDERING', progress: 0, copies: s.quantity, error: null, userMessage: null, stripSent: false } },
    after: [{ type: 'render', template: t }],
  };
}

/** Leaving before payment: nothing was paid, so the Go session and the Registrasi go. */
const cancel = (): Transition => ({ to: 'CANCELLED', registration: null, forgetGo: true, after: [{ type: 'stopPayment' }, { type: 'expireSession' }] });

/** Go made a QR (or, for a free voucher, a paid order) for this visit. */
const paymentCreated: Handler<'payment_created'> = (s, e) =>
  e.freeMode && !e.paid
    ? // The free page has no QR, so waiting would never end: drop it and pick up the new prices.
      {
        to: 'SELECT_PRINT',
        patch: { payment: null },
        forgetGo: true,
        after: [{ type: 'stopPayment' }, { type: 'expireSession' }, { type: 'expireSession', goId: e.goId }, { type: 'configOutdated' }],
      }
    : paymentRequested(s, e);

const paymentRequested = (_s: SessionSnapshot, e: Extract<BoothEvent, { type: 'payment_created' }>): Transition => ({
  to: e.paid ? 'PAYMENT_SUCCESS' : 'WAITING_PAYMENT',
  go: { goId: e.goId, orderId: e.orderId },
  patch: {
    code: e.goId.slice(0, 8).toUpperCase(),
    quantity: e.quantity,
    amount: e.amount,
    expiresAt: e.expiresAt,
    paidAt: e.paid ? e.at : null,
    payment: { id: e.orderId, provider: 'midtrans', status: e.paid ? 'PAID' : 'PENDING', amount: e.amount, quantity: e.quantity, qrString: e.qrString, expiresAt: e.expiresAt, paidAt: e.paid ? e.at : null },
  },
  // The Go session of the attempt this one replaces can no longer be paid.
  after: e.paid ? [{ type: 'expireSession' }] : [{ type: 'expireSession' }, { type: 'pollPayment' }],
});

/** Only the QR on screen can be paid; a confirmation for a replaced one is stale. */
const paymentConfirmed: Handler<'payment_confirmed'> = (s, e) =>
  s.payment?.id === e.orderId ? { to: 'PAYMENT_SUCCESS', patch: { paidAt: e.at, payment: { ...s.payment, status: 'PAID', paidAt: e.at } } } : null;

/** Said when the print went out; a digital-only package prints nothing. */
const printDoneCue = (quantity: number) => (quantity > 0 ? 'print_done' : null);

const printing = (s: SessionSnapshot, p: Partial<NonNullable<SessionSnapshot['print']>>) => ({ ...s.print!, ...p });

const galleryReady: Handler<'gallery_ready'> = (_s, e) => ({ to: 'QR_READY', patch: { gallery: { url: e.url, preview: e.preview, expiresAt: e.expiresAt } } });

const anglesSkipped: Handler<'angles_skipped'> = (s) => ({ to: 'REVIEW', patch: { capture: { ...s.capture, retakeAngle: null } } });

/**
 * Lewati sudut: the Langkah stays in Memotret until the robot is off and the photos are
 * collected, since a Review without photos is NO_PHOTOS (ADR 0005).
 */
const skipAngles = (s: SessionSnapshot): Transition => ({ to: s.status, after: [{ type: 'skipAngles' }] });

/** Every capture Langkah: skipping the rest of the poses opens Review. */
const capture = (row: Partial<Row> = {}): Row => ({ screen: 'session', ...row, robot: true, on: { ...row.on, skip_angles: skipAngles, angles_skipped: anglesSkipped } });

/** The robot is watched (Memotret, Retake): what it reports is the phase on screen. */
const watched = (row: Partial<Row> = {}): Row =>
  capture({
    ...row,
    on: {
      ...row.on,
      robot_pose: (s, e) => ({ to: s.status, patch: { capture: { ...s.capture, phase: e.phase, angle: e.angle, prepEnd: e.prepEnd, shutterAt: null } } }),
      shutter_armed: (s, e) => ({ to: s.status, patch: { capture: { ...s.capture, phase: 'cd', shutterAt: e.at } } }),
      sequence_done: skipAngles,
      capture_limit: skipAngles,
      robot_failed: (s, e) => ({ to: s.status, patch: { notice: e.userMessage } }),
      photo_arrived: (s, e) => ({ to: s.status, patch: { capture: { ...s.capture, phase: 'nice', angle: e.angle, shutterAt: null, message: cheer(s) } } }),
    },
  });

/** Bubble after each shot; voice clip is `sess_nice_<index+1>` (≤2s, the bubble shows 2s). */
export const NICE = ['Bagus banget!', 'Keren abis!', 'Nice!', 'Mantul!', 'Gaya kamu oke!', 'Fotogenik banget!', 'Posenya pas banget!', 'Senyumnya juara!'];
export const RETAKE_SAVED = 'Foto baru tersimpan!';
export const ALL_ANGLES_DONE = 'Mantap! Semua angle selesai.';

/** The line over the photo that just arrived (on the snapshot): random, never the previous one. */
function cheer(s: SessionSnapshot): string {
  if (s.status === 'RETAKE') return RETAKE_SAVED;
  if (new Set(s.photos.map((p) => p.angle)).size >= s.plan.angles) return ALL_ANGLES_DONE;
  const last = NICE.indexOf(s.capture.message ?? '');
  return NICE[(last + 1 + Math.floor(Math.random() * (NICE.length - 1))) % NICE.length];
}

/** Siap counts down again, then the robot starts. */
const toReady = (): Transition => ({ to: 'READY', after: [{ type: 'readyCountdown' }] });
/**
 * The visit ended: Welcome (IDLE), where flow clears it at once. The one way a visit ends, whether
 * left alone (timeout) or found ended after a restart.
 */
const welcome = (): Transition => ({ to: 'IDLE' });

const TABLE: Record<BoothStep, Row> = {
  REGISTRATION: {
    screen: 'register',
    timeout: () => ({ type: 'cancel' }),
    on: {
      register: (_s, e) => ({ to: 'SELECT_PRINT', registration: { name: e.name, email: e.email, whatsapp: e.whatsapp ?? '' } }),
      cancel,
    },
    // Saved by the booth before Registrasi moved ahead of the package: that customer already paid.
    restart: (s) => (s.paidAt ? { to: 'PAYMENT_SUCCESS' } : null),
    switchMode: true,
    unpaid: true,
  },
  SELECT_PRINT: {
    screen: 'pay',
    voice: payVoice(),
    timeout: () => ({ type: 'cancel' }),
    on: { cancel, payment_created: paymentCreated },
    already: ['register'],
    switchMode: true,
    unpaid: true,
  },
  WAITING_PAYMENT: {
    screen: 'pay',
    voice: payVoice(),
    timeout: () => ({ type: 'cancel' }),
    on: {
      cancel,
      payment_created: paymentCreated,
      payment_confirmed: paymentConfirmed,
      payment_failed: (s, e) => (s.payment?.id === e.orderId ? { to: 'PAYMENT_FAILED', patch: { payment: { ...s.payment, status: e.status } } } : null),
    },
    restart: () => ({ to: 'WAITING_PAYMENT', after: [{ type: 'pollPayment' }] }),
    unpaid: true,
  },
  PAYMENT_FAILED: {
    screen: 'pay',
    voice: payVoice((s) => ({ cues: [s.payment?.status === 'EXPIRED' ? 'pay_qr_expired' : 'pay_retry'], cut: true })),
    timeout: () => ({ type: 'cancel' }),
    on: {
      cancel,
      retry_payment: () => ({ to: 'SELECT_PRINT', patch: { payment: null } }),
      payment_created: paymentCreated,
      // Paid after all (a poll answer that was still on its way): the customer paid, so honour it.
      payment_confirmed: paymentConfirmed,
    },
    already: ['payment_failed'],
    switchMode: true,
    unpaid: true,
  },
  CANCELLED: { screen: 'welcome', timeout: welcome, already: ['cancel'], restart: welcome, ended: true },
  QR_READY: {
    screen: 'qr',
    timeout: () => ({ type: 'finish' }),
    // After a restart the QR opens before Go has answered with the link.
    on: { finish: () => ({ to: 'FINISHED' }), gallery_ready: (s, e, ctx) => (s.gallery ? null : galleryReady(s, e, ctx)) },
    already: ['gallery_ready'],
  },
  FINISHED: { screen: 'thanks', timeout: welcome, already: ['finish'], restart: welcome, ended: true },
  ERROR: { screen: 'error', timeout: welcome, restart: welcome },
  /** Welcome: the visit ended (`welcome`); flow clears it at once. */
  IDLE: { screen: 'welcome', ended: true },
  PAYMENT_SUCCESS: {
    screen: 'pay',
    voice: payVoice(() => ({ cues: ['pay_ok'], cut: true })),
    // Paid: pick the frame first; its slot ratio drives the capture preview.
    // A Registrasi that cannot be saved now is sent again by the heartbeat.
    on: { begin: () => ({ to: 'FRAME_SELECTION', after: [{ type: 'flushRegistration' }] }) },
    already: ['payment_created', 'payment_confirmed'],
  },
  FRAME_SELECTION: {
    screen: 'tpl',
    timeout: (s, ctx) => ({ type: 'frame', templateId: (ctx.templates.find((t) => t.id === (s.templateId ?? DEFAULT_TEMPLATE_ID)) ?? ctx.templates[0]).id }),
    // Same order as the glambot kiosk: session → shooting, then robot on.
    on: { frame: (_s, e) => ({ to: 'READY', patch: { templateId: e.templateId, slots: [] }, after: [{ type: 'startShooting' }, { type: 'readyCountdown' }] }) },
    already: ['begin'],
  },
  READY: capture({
    screen: 'ready',
    // Cuts pay_ok: the countdown must start with the digits on screen.
    voice: (_s, v) => (v.newScreen ? { cues: ['countdown'], cut: true } : null),
    restart: toReady,
    on: { move: (s, e) => ({ to: 'ROBOT_MOVING', patch: { capture: { ...s.capture, angle: e.angle, shot: 0, phase: 'move', shutterAt: null, message: '' } }, after: [{ type: 'watchRobot' }] }) },
    already: ['begin', 'frame'],
  }),
  // Restart mid-shoot: Siap re-observes the robot.
  // No on-screen timer: the session runs until all poses are shot. The limit only rescues a stuck robot.
  ROBOT_MOVING: watched({ already: ['move'], restart: toReady, captureLimit: (_s, ctx) => (ctx.packageSeconds + 60) * 1000 }),
  REVIEW: {
    screen: 'review',
    // No photo to pick (robot or camera failed): the booth apologises instead (NO_PHOTOS).
    voice: (s, v) => (activePhotos(s.photos).length === 0 ? { cues: ['err_general'], cut: true } : screenVoice(s, v)),
    timeout: () => ({ type: 'choose_frame' }),
    buttonVoice: { choose_frame: 'review_ok' },
    already: ['angles_skipped'],
    on: {
      retake: (s, e) =>
        canRetake(s.retakenAngles, e.angle, s.plan.retakeLimit, s.plan.angles)
          ? {
              to: 'RETAKE',
              patch: { retakenAngles: [...s.retakenAngles, e.angle], capture: { ...s.capture, angle: e.angle, retakeAngle: e.angle, phase: 'move', shutterAt: null, message: '' } },
              // Robot shoots only this pose (1-based position in the dobot sequence).
              after: [{ type: 'enableRobot', only: [e.angle + 1] }, { type: 'watchRobot' }],
            }
          : null,
      choose_frame: () => ({ to: 'PHOTO_SELECTION', patch: { slots: [] } }),
      auto_complete: toRendering,
    },
  },
  RETAKE: watched({
    // One pose: well below the limit of a whole shoot.
    captureLimit: () => 120_000,
    on: {
      // Back to Review with the message; the retake chance of that pose is not spent.
      robot_unavailable: (s, e) => {
        const i = s.retakenAngles.lastIndexOf(s.capture.retakeAngle ?? -1);
        return {
          to: 'REVIEW',
          patch: { retakenAngles: s.retakenAngles.filter((_, j) => j !== i), capture: { ...s.capture, retakeAngle: null }, notice: e.userMessage },
        };
      },
    },
    already: ['retake'],
    // A cut-off retake returns to Review: its chance is already spent.
    restart: () => ({ to: 'REVIEW', after: [{ type: 'disableRobot' }] }),
  }),
  PHOTO_SELECTION: {
    screen: 'pick',
    // Like the Pilihkan button: a random pick, spread over the poses.
    buttonVoice: { photos: 'pick_ok' },
    timeout: (s, ctx) => ({ type: 'photos', photoIds: randomPick(activePhotos(s.photos), templateFor(s, ctx.templates).photoCount) }),
    on: {
      // A photo picked again keeps the edit it had.
      photos: (s, e) => ({
        to: 'EDITING',
        patch: { slots: e.photoIds.map((photoId, slotIndex) => ({ slotIndex, photoId, edit: s.slots.find((x) => x.photoId === photoId)?.edit ?? defaultEdit() })) },
      }),
      auto_complete: toRendering,
    },
    already: ['choose_frame'],
    back: 'REVIEW',
  },
  EDITING: {
    screen: 'edit',
    // The edits made so far are already on the snapshot (the edit screen saves them first).
    timeout: () => ({ type: 'edit_done', slots: [] }),
    buttonVoice: { edit_done: 'edit_ok' },
    on: {
      edit_done: (s, e) => ({ to: 'FINAL_PREVIEW', patch: { slots: withEdits(s.slots, e.slots) } }),
      auto_complete: toRendering,
    },
    already: ['photos'],
    back: 'PHOTO_SELECTION',
  },
  FINAL_PREVIEW: {
    screen: 'final',
    timeout: () => ({ type: 'confirm' }),
    on: { confirm: toRendering, auto_complete: toRendering },
    already: ['edit_done'],
    back: 'EDITING',
  },
  /**
   * Menyusun hasil: render, print and their outcome are print.status. Once the strip is on the Go
   * session (stripSent) a restart opens the QR and never prints again (ADR 0005); before that it
   * goes back to Pratinjau, which composes and prints anew.
   */
  COMPOSING: {
    screen: 'print',
    on: {
      // Digital only: nothing to print, print.status stays RENDERING until the gallery link.
      composed: (s) =>
        s.print?.stripSent ? null : { to: 'COMPOSING', patch: { print: printing(s, s.quantity > 0 ? { status: 'PRINTING', progress: 30, stripSent: true } : { stripSent: true }) } },
      render_failed: (s, e) => ({ to: 'ERROR', patch: { print: printing(s, { status: 'FAILED', error: e.error, userMessage: e.userMessage }) } }),
      printed: (s) => {
        if (s.print?.status !== 'PRINTING') return null;
        const cue = printDoneCue(s.quantity);
        return { to: 'COMPOSING', patch: { print: printing(s, { status: 'COMPLETED', progress: 100 }) }, after: cue ? [{ type: 'say', voice: { cues: [cue], cut: true } }] : [] };
      },
      // Raw printer error stays in print.error for staff; the customer gets plain words.
      print_failed: (s, e) =>
        s.print?.status === 'PRINTING' ? { to: 'COMPOSING', patch: { print: printing(s, { status: 'FAILED', error: e.error, userMessage: e.userMessage }) } } : null,
      gallery_ready: (s, e, ctx) => (s.print?.stripSent ? galleryReady(s, e, ctx) : null),
    },
    already: ['confirm', 'auto_complete', 'composed', 'printed', 'print_failed'],
    restart: (s) =>
      s.print?.stripSent ? { to: 'QR_READY', after: [{ type: 'galleryLinks' }] } : { to: 'FINAL_PREVIEW', patch: { print: null } },
  },
};

/** The row of a Langkah; none for a name this booth does not know (a saved snapshot). */
function rowOf(step: string): Row | undefined {
  return (TABLE as Partial<Record<string, Row>>)[step];
}

/** The screen of a Langkah. A digital-only package has nothing to print: it shows the QR while composing. */
export function screenOf(s: SessionSnapshot): BoothScreen {
  if (s.status === 'COMPOSING' && s.quantity === 0) return 'qr';
  return rowOf(s.status)?.screen ?? 'welcome';
}

/** Suara masuk Langkah of `s`, entered from a Langkah on `from` (null: none on screen before, as after a restart). */
export function voiceOf(s: SessionSnapshot, from: BoothScreen | null, free: boolean): Voice | null {
  const v = { free, newScreen: from !== screenOf(s) };
  return (rowOf(s.status)?.voice ?? screenVoice)(s, v);
}

/** Suara tombol of `button` in this Langkah; null: it has none. */
export function buttonVoiceOf(step: BoothStep, button: CustomerEvent['type']): string | null {
  return rowOf(step)?.buttonVoice?.[button] ?? null;
}

/** Admin may switch the payment mode in this Langkah (none: the booth is idle). */
export function switchModeAllowed(step: BoothStep | undefined): boolean {
  return step === undefined || rowOf(step)?.switchMode === true;
}

/** The robot may be moving in this Langkah (Memotret, Retake). */
export function robotOn(step: BoothStep): boolean {
  return rowOf(step)?.robot === true;
}

/** Batas waktu Memotret of this Langkah in ms; null: none. */
export function captureLimitOf(s: SessionSnapshot, ctx: StepContext): number | null {
  return rowOf(s.status)?.captureLimit?.(s, ctx) ?? null;
}

/** The visit is over: nothing more is sent for it. */
export function isEnded(step: BoothStep): boolean {
  return rowOf(step)?.ended === true;
}

/** The visit has not been paid for yet. */
export function isUnpaid(step: BoothStep): boolean {
  return rowOf(step)?.unpaid === true;
}

/** Saat timeout of this Langkah: the button pressed for the quiet customer, a Transition, or null (ignored). */
export function timeoutOf(s: SessionSnapshot, ctx: StepContext): CustomerEvent | Transition | null {
  return rowOf(s.status)?.timeout?.(s, ctx) ?? null;
}

/**
 * Where a saved Langkah resumes after the booth restarts; null: where it was. A Langkah this
 * booth does not know resumes on Pilih frame once paid; unpaid, the visit and its Go session end.
 */
export function restartOf(s: SessionSnapshot): Transition | null {
  const row = rowOf(s.status);
  if (!row) return s.paidAt ? { to: 'FRAME_SELECTION' } : { ...welcome(), after: [{ type: 'expireSession' }] };
  return row.restart?.(s) ?? null;
}

/**
 * Langkah names of an older booth, as saved in `pb.glambot`. Before Memotret was one Langkah its
 * phases had names of their own; before Menyusun hasil was one Langkah, from PRINTING on Go already had the strip.
 */
const composing = (stripSent: boolean) => (s: SessionSnapshot): SessionSnapshot => ({ ...s, status: 'COMPOSING', print: s.print && { ...s.print, stripSent } });
const strip = composing(true);
const renamedTo = (status: BoothStep) => (s: SessionSnapshot): SessionSnapshot => ({ ...s, status });
const shooting = renamedTo('ROBOT_MOVING');
const OLD_NAMES: Record<string, (s: SessionSnapshot) => SessionSnapshot> = {
  POSE_GUIDANCE: shooting,
  COUNTDOWN: shooting,
  CAPTURING: shooting,
  CAPTURE_SUCCESS: shooting,
  ANGLE_COMPLETE: shooting,
  SESSION_COMPLETE: renamedTo('REVIEW'),
  RENDERING: composing(false),
  PRINTING: strip,
  PRINT_SUCCESS: strip,
  PRINT_FAILED: strip,
};

/** A saved snapshot under the names of this booth (loader, once). */
export function fromOldNames(s: SessionSnapshot): SessionSnapshot {
  return OLD_NAMES[s.status]?.(s) ?? s;
}

export type Decision = { kind: 'changed'; transition: Transition } | { kind: 'already' } | { kind: 'rejected' };

/** (Langkah, event) → Langkah berikutnya + efek. Pure, except the random pick of a quiet customer on Pilih foto. */
export function decide(s: SessionSnapshot, e: BoothEvent, ctx: StepContext): Decision {
  const row: Partial<Row> = rowOf(s.status) ?? {};
  if (e.type === 'back' && row.back) return { kind: 'changed', transition: { to: row.back } };
  // The mode is booth config, not session data: the Langkah stays and the switch is let through.
  if (e.type === 'switch_mode') return row.switchMode ? { kind: 'changed', transition: { to: s.status } } : { kind: 'rejected' };
  if (e.type === 'timeout') {
    const next = timeoutOf(s, ctx);
    if (!next) return { kind: 'rejected' };
    return 'to' in next ? { kind: 'changed', transition: next } : decide(s, next, ctx);
  }
  const handler = row.on?.[e.type] as Handler<BoothEventType> | undefined;
  const t = handler?.(s, e, ctx);
  if (t) return { kind: 'changed', transition: t };
  if (row.already?.includes(e.type)) return { kind: 'already' };
  return { kind: 'rejected' };
}
