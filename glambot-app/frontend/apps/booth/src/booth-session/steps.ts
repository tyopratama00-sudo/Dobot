import { activePhotos, autoPick, canRetake, defaultEdit, type PhotoTemplate, type SessionCommand, type SessionSnapshot, type SessionState } from '@photobooth/shared';

/**
 * Langkah booth (GLOSSARY: Langkah, ADR 0005). Names are still the old status codes,
 * not yet the 18 Langkah of ADR 0005.
 */
export type BoothStep = SessionState;

/** Customer commands that move the Langkah. */
export type CustomerEvent = Extract<
  SessionCommand,
  { type: 'begin' | 'register' | 'frame' | 'retake' | 'choose_frame' | 'photos' | 'edit_done' | 'back' | 'confirm' | 'auto_complete' | 'finish' | 'cancel' | 'retry_payment' }
>;
export type CustomerEventType = CustomerEvent['type'];

export type PendingRegistration = { name: string; email: string; whatsapp: string };

export type Effect =
  /** Save the Registrasi typed before the package on the now-paid Go session. */
  | { type: 'flushRegistration' }
  /** Robot shoots only these poses (1-based). May fail with a customer message. */
  | { type: 'enableRobot'; only: number[] }
  /** Go session → shooting, then robot on. */
  | { type: 'startShooting' }
  | { type: 'stopPayment' }
  /** Expire the Go session the visit had before this transition. */
  | { type: 'expireSession' }
  | { type: 'render'; template: PhotoTemplate };

export interface Transition {
  to: BoothStep;
  patch?: Partial<SessionSnapshot>;
  /** Set (or drop, with null) the Registrasi kept until payment. */
  registration?: PendingRegistration | null;
  /** Forget the Go session ids; an `expireSession` effect still gets the old one. */
  forgetGo?: true;
  /**
   * Awaited before the Langkah moves; a throw leaves the Langkah where it is. This is the
   * old behaviour, kept until these effects run after the move (ADR 0005, Konsekuensi).
   */
  before?: Effect[];
  /** Started after the Langkah moved, so they see the new snapshot. */
  after?: Effect[];
}

/** Slot edits from the edit screen, laid over the slots the session holds. */
export function withEdits(slots: SessionSnapshot['slots'], edits: { slotIndex: number; edit: SessionSnapshot['slots'][number]['edit'] }[]) {
  return slots.map((x) => ({ ...x, edit: edits.find((y) => y.slotIndex === x.slotIndex)?.edit ?? x.edit }));
}

export interface StepContext {
  templates: PhotoTemplate[];
}

type Handler<T extends CustomerEventType> = (s: SessionSnapshot, e: Extract<CustomerEvent, { type: T }>, ctx: StepContext) => Transition | null;

interface Row {
  on?: { [T in CustomerEventType]?: Handler<T> };
  /** Events that already led here: a double tap or a stale button. */
  already?: CustomerEventType[];
  /** Tujuan tombol Kembali. */
  back?: BoothStep;
}

function templateFor(s: SessionSnapshot, templates: PhotoTemplate[]): PhotoTemplate {
  const n = activePhotos(s.photos).length;
  return templates.find((t) => t.id === s.templateId) ?? templates.find((t) => t.photoCount <= n) ?? templates[0];
}

/** Confirm, or the idle timeout: fill any empty slot from the shot photos, then render. */
function toRendering(s: SessionSnapshot, _e: CustomerEvent, ctx: StepContext): Transition {
  const t = templateFor(s, ctx.templates);
  let slots = s.slots;
  if (slots.length < t.photoCount) {
    const ids = autoPick(activePhotos(s.photos).map((p) => p.id), t.photoCount);
    slots = ids.map((photoId, slotIndex) => ({ slotIndex, photoId, edit: s.slots[slotIndex]?.edit ?? defaultEdit() }));
  }
  return {
    to: 'RENDERING',
    patch: { templateId: t.id, slots, print: { jobId: '', status: 'RENDERING', progress: 0, copies: s.quantity, error: null, userMessage: null } },
    after: [{ type: 'render', template: t }],
  };
}

/** Leaving before payment: nothing was paid, so the Go session and the Registrasi go. */
const cancel = (): Transition => ({ to: 'CANCELLED', registration: null, forgetGo: true, after: [{ type: 'stopPayment' }, { type: 'expireSession' }] });

const TABLE: Partial<Record<BoothStep, Row>> = {
  REGISTRATION: {
    on: {
      register: (_s, e) => ({ to: 'SELECT_PRINT', registration: { name: e.name, email: e.email, whatsapp: e.whatsapp ?? '' } }),
      cancel,
    },
  },
  SELECT_PRINT: { on: { cancel }, already: ['register'] },
  WAITING_PAYMENT: { on: { cancel } },
  PAYMENT_FAILED: { on: { cancel, retry_payment: () => ({ to: 'SELECT_PRINT', patch: { payment: null } }) } },
  CANCELLED: { already: ['cancel'] },
  QR_READY: { on: { finish: () => ({ to: 'FINISHED' }) } },
  FINISHED: { already: ['finish'] },
  PAYMENT_SUCCESS: {
    // Paid: pick the frame first; its slot ratio drives the capture preview.
    on: { begin: () => ({ to: 'FRAME_SELECTION', before: [{ type: 'flushRegistration' }] }) },
  },
  FRAME_SELECTION: {
    // Same order as the glambot kiosk: session → shooting, then robot on.
    on: { frame: (_s, e) => ({ to: 'READY', patch: { templateId: e.templateId, slots: [] }, after: [{ type: 'startShooting' }] }) },
    already: ['begin'],
  },
  READY: { already: ['begin', 'frame'] },
  REVIEW: {
    on: {
      retake: (s, e) =>
        canRetake(s.retakenAngles, e.angle, s.plan.retakeLimit, s.plan.angles)
          ? {
              to: 'RETAKE',
              patch: { retakenAngles: [...s.retakenAngles, e.angle], capture: { ...s.capture, angle: e.angle, retakeAngle: e.angle } },
              // Robot shoots only this pose (1-based position in the dobot sequence).
              before: [{ type: 'enableRobot', only: [e.angle + 1] }],
            }
          : null,
      choose_frame: () => ({ to: 'PHOTO_SELECTION', patch: { slots: [] } }),
      auto_complete: toRendering,
    },
  },
  RETAKE: { already: ['retake'] },
  PHOTO_SELECTION: {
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
    on: {
      edit_done: (s, e) => ({ to: 'FINAL_PREVIEW', patch: { slots: withEdits(s.slots, e.slots) } }),
      auto_complete: toRendering,
    },
    already: ['photos'],
    back: 'PHOTO_SELECTION',
  },
  FINAL_PREVIEW: {
    on: { confirm: toRendering, auto_complete: toRendering },
    already: ['edit_done'],
    back: 'EDITING',
  },
  RENDERING: { already: ['confirm', 'auto_complete'] },
  PRINTING: { already: ['confirm', 'auto_complete'] },
  PRINT_SUCCESS: { already: ['confirm', 'auto_complete'] },
  PRINT_FAILED: { already: ['confirm', 'auto_complete'] },
};

export type Decision = { kind: 'changed'; transition: Transition } | { kind: 'already' } | { kind: 'rejected' };

/** (Langkah, event) → Langkah berikutnya + efek. Pure. */
export function decide(s: SessionSnapshot, e: CustomerEvent, ctx: StepContext): Decision {
  const row = TABLE[s.status] ?? {};
  if (e.type === 'back' && row.back) return { kind: 'changed', transition: { to: row.back } };
  const handler = row.on?.[e.type] as Handler<CustomerEventType> | undefined;
  const t = handler?.(s, e, ctx);
  if (t) return { kind: 'changed', transition: t };
  if (row.already?.includes(e.type)) return { kind: 'already' };
  return { kind: 'rejected' };
}
