import type { PhotoTemplate, RegistrationDTO } from '@photobooth/shared';

import type { SessionSnapshot } from './snapshot';
import {
  buttonVoiceOf,
  captureLimitOf,
  decide,
  fromOldNames,
  isEnded,
  restartOf,
  robotOn,
  screenOf,
  switchModeAllowed,
  timeoutOf,
  voiceOf,
  type BoothEvent,
  type BoothScreen,
  type CustomerEvent,
  type Decision,
  type Effect,
  type PendingRegistration,
  type BoothStep,
  type RobotObservation,
  type StepContext,
} from './steps';

/** Go backend, as far as the Langkah table needs it. */
export interface BackendPort {
  /** Fire and forget. */
  expireSession(goId: string): void;
  /** Fire and forget: Go session → shooting, then robot on. */
  startShooting(goId: string): void;
  /** Rejects with an error carrying `userMessage` when the robot stays unavailable. */
  enableRobot(only: number[]): Promise<void>;
  /** Never rejects; resolves once Go has answered (fire and forget where nothing waits on it). */
  disableRobot(): Promise<void>;
  /** Pull the photos Go has for this session into the snapshot; never rejects. */
  collectPhotos(): Promise<void>;
  /** Rejects with an error carrying the HTTP `status` when the backend refuses it. */
  saveRegistration(goId: string, body: RegistrationDTO, timeoutMs?: number): Promise<RegistrationDTO>;
  /** Rejects with an error carrying the HTTP `status` (404: Go no longer knows the order). */
  paymentStatus(orderId: string): Promise<{ paid: boolean; status: string }>;
  /**
   * Draw the strip of `s` on `template` and save it on the Go session (none: it cannot be saved).
   * Rejects with an error carrying the customer's words in `userMessage`; the raw message stays for staff.
   */
  compose(goId: string | null, template: PhotoTemplate, s: SessionSnapshot): Promise<{ previewUrl?: string }>;
  /** Rejects like `compose`. */
  print(goId: string): Promise<void>;
  /** QR target and QR-screen preview; never rejects. */
  galleryLinks(goId: string, strip?: string): Promise<{ url: string; preview?: string }>;
  /** Fire and forget: the prices on screen are out of date, fetch the config again. */
  configOutdated(): void;
}

/**
 * The Dobot, watched while it shoots (Memotret, Retake). It only observes and reports: the Langkah
 * table turns each report into the phase on screen.
 */
export interface RobotPort {
  /**
   * Watch one shoot (`retakeAngle` null: every pose; else that one pose again). Each observation
   * goes to `report`, which resolves once the booth has taken it. Returns the function that stops it.
   */
  watch(shoot: { retakeAngle: number | null }, report: (o: RobotObservation) => Promise<unknown>): () => void;
}

/** The booth's speaker. */
export interface VoicePort {
  /** Play `cues` in order; `cut` stops the clip playing (and drops those waiting), else they wait for it. */
  play(cues: string[], o: { cut: boolean }): void;
}

/** Go order states that end a QR without payment. */
const GO_ORDER_FAILED = new Set(['failed', 'expired', 'cancel', 'deny']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The print screen stays this long after a print failure, so the customer reads it before the QR. */
const PRINT_FAILED_HOLD_MS = 6500;
/** And this long after a print that went out, before the QR. */
const PRINTED_HOLD_MS = 2500;
/** After the robot is told to stop, the shot in flight lands in storage within this. */
const SHOT_IN_FLIGHT_MS = 1500;
const ROBOT_UNAVAILABLE_MESSAGE = 'Robot belum siap. Coba lagi sebentar.';
const GALLERY_LINK_TTL_MS = 864e5;
const failure = (e: unknown) => ({ error: (e as Error).message, userMessage: (e as { userMessage?: string }).userMessage ?? null });

export interface KeyValueStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface Saved {
  snap: SessionSnapshot;
  goId: string | null;
  orderId: string | null;
  pendingRegistration?: PendingRegistration | null;
}

/** Hasil dispatch: berubah, sudah di sana, atau ditolak. */
export type Outcome = Decision['kind'];

export const STORE_KEY = 'pb.glambot';
const OLD_STORE_KEY = 'pb.session';

export function readSaved(storage: KeyValueStorage): Saved | null {
  try {
    const saved = JSON.parse(storage.getItem(STORE_KEY) || 'null') as Saved | null;
    return saved?.snap ? { ...saved, snap: fromOldNames(saved.snap) } : null;
  } catch {
    return null;
  }
}

interface Options {
  backend: BackendPort;
  robot: RobotPort;
  voice: VoicePort;
  /** Admin Free Mode is on (the pay screen is the free page). */
  free?: () => boolean;
  storage: KeyValueStorage;
  templates: () => PhotoTemplate[];
  /** Length of the package the booth sells, in seconds. */
  packageSeconds: () => number;
  /** Length of the Siap countdown voice clip in seconds; 0: no clip (the admin's readySeconds count). */
  countdownClipSeconds: () => Promise<number>;
  /** Dev speed-up of the Siap countdown (System screen); 1 unless set. */
  timeScale?: () => number;
  initial?: Saved | null;
}

/**
 * The booth's one session: holds the snapshot, persists it under `pb.glambot`, and
 * moves the Langkah only through the table (`dispatch`).
 */
export class BoothSession {
  snapshot: SessionSnapshot | null = null;
  /** Current glambot (Go) session id. A new one is created per payment attempt. */
  goId: string | null = null;
  orderId: string | null = null;
  /**
   * Registrasi typed before the package. The backend only takes it on a paid session (and a
   * new Go session is made per payment attempt), so it waits here until the session is paid.
   */
  pendingRegistration: PendingRegistration | null = null;
  private flushing = false;
  private poll: ReturnType<typeof setInterval> | undefined;
  /** Stops the robot port's watch of the shoot in progress. */
  private unwatch: (() => void) | null = null;
  /** Batas waktu Memotret (or Retake) of the Langkah the booth is in. */
  private limit: ReturnType<typeof setTimeout> | undefined;
  /** Bumped per payment request and when payment stops: only the newest request may land. */
  private paymentAttempt = 0;
  /** Payment requests (QR or voucher) still waiting for Go. */
  private paymentRequests = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<(s: SessionSnapshot) => void>();
  /** Loaded from a restart and not shown yet: its Langkah speaks once the booth shows it (`resume`). */
  private unannounced = false;

  constructor(private readonly opts: Options) {
    try {
      // Left by the Node server: pb.glambot is the only key now.
      opts.storage.removeItem(OLD_STORE_KEY);
    } catch {
      /* ignore */
    }
    if (opts.initial) {
      this.snapshot = opts.initial.snap;
      this.goId = opts.initial.goId;
      this.orderId = opts.initial.orderId;
      this.pendingRegistration = opts.initial.pendingRegistration ?? null;
      this.unannounced = true;
      const t = restartOf(this.snapshot);
      if (t) {
        this.patch({ ...t.patch, status: t.to });
        for (const fx of t.after ?? []) void this.effect(fx);
      }
    }
  }

  /** A new visit replaces whatever was held; its first Langkah speaks as the welcome screen gives way to it. */
  start(snap: SessionSnapshot): SessionSnapshot {
    this.endShoot();
    this.unannounced = false;
    this.snapshot = snap;
    const s = this.patch({});
    this.say(null);
    return s;
  }

  /**
   * The booth shows the visit it restarted with (boot): its Langkah speaks as on entering it.
   * Not before, since the booth loads its voice clips first. Once; nothing after no restart.
   */
  resume() {
    if (!this.unannounced || !this.snapshot) return;
    this.unannounced = false;
    this.say(null);
  }

  private ctx(): StepContext {
    return { templates: this.opts.templates(), packageSeconds: this.opts.packageSeconds() };
  }

  /** The Langkah just changed from `from`: the robot watch and the batas waktu Memotret follow it. */
  private entered(from: BoothStep) {
    const s = this.snapshot!;
    if (robotOn(from) && !robotOn(s.status)) this.stopWatching();
    clearTimeout(this.limit);
    const ms = captureLimitOf(s, this.ctx());
    if (ms !== null) this.limit = setTimeout(() => void this.dispatch({ type: 'capture_limit', sessionId: s.id }), ms);
  }

  /**
   * Suara masuk Langkah, from a Langkah shown on `from`. Played after subscribers saw the new
   * snapshot, so it follows what the screen itself says on it (as the screen's own voice did).
   */
  private say(from: BoothScreen | null) {
    const v = voiceOf(this.snapshot!, from, this.opts.free?.() ?? false);
    if (v) this.opts.voice.play(v.cues, { cut: v.cut === true });
  }

  /** No shoot any more: stop watching the robot and drop its time limit. */
  private endShoot() {
    this.stopWatching();
    clearTimeout(this.limit);
  }

  private stopWatching() {
    this.unwatch?.();
    this.unwatch = null;
  }

  /** Change data inside the current Langkah, persist it and tell subscribers. */
  patch(p: Partial<SessionSnapshot>): SessionSnapshot {
    if (!this.snapshot) return this.snapshot!;
    this.snapshot = { ...this.snapshot, ...p, version: this.snapshot.version + 1, updatedAt: new Date().toISOString() };
    try {
      this.opts.storage.setItem(STORE_KEY, JSON.stringify({ snap: this.snapshot, goId: this.goId, orderId: this.orderId, pendingRegistration: this.pendingRegistration } satisfies Saved));
    } catch {
      /* ignore */
    }
    const s = this.snapshot;
    this.listeners.forEach((l) => l(s));
    return s;
  }

  subscribe(l: (s: SessionSnapshot) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** The visit is over; left while the robot may be moving, the robot is turned off. */
  clear() {
    if (this.snapshot && robotOn(this.snapshot.status)) void this.opts.backend.disableRobot();
    this.endShoot();
    this.stopPayment();
    this.snapshot = null;
    this.goId = null;
    this.orderId = null;
    this.pendingRegistration = null;
    try {
      this.opts.storage.removeItem(STORE_KEY);
    } catch {
      /* ignore */
    }
  }

  /**
   * The button the table presses for a quiet customer, so the booth can give it that button's voice
   * and robot before dispatching it; `timeout` itself when there is none. null: nothing happens.
   * Asked once per timeout: the pick on Pilih foto is random.
   */
  timeoutEvent(): CustomerEvent | null {
    if (!this.snapshot) return null;
    const next = timeoutOf(this.snapshot, this.ctx());
    return next === null ? null : 'to' in next ? { type: 'timeout' } : next;
  }

  /**
   * The customer pressed `button` (or the table pressed it for a quiet one, `timeoutEvent`): its voice
   * cuts in at once, while the screen shows the press, before the event is dispatched.
   */
  pressed(button: CustomerEvent['type']) {
    const cue = this.snapshot && buttonVoiceOf(this.snapshot.status, button);
    if (cue) this.opts.voice.play([cue], { cut: true });
  }

  /** One event at a time, so a double tap sees the Langkah the first tap left. */
  dispatch(e: BoothEvent): Promise<{ outcome: Outcome; snapshot: SessionSnapshot | null }> {
    const run = this.queue.then(() => this.run(e));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async run(e: BoothEvent): Promise<{ outcome: Outcome; snapshot: SessionSnapshot | null }> {
    const ctx = this.ctx();
    const start = this.snapshot;
    if (!start) return this.reject(e);
    // A result of work an earlier session (or an older payment request) started.
    if ('sessionId' in e && e.sessionId !== start.id) return this.reject(e);
    if (e.type === 'payment_created' && e.attempt !== this.paymentAttempt) return this.reject(e);
    // A request on its way may land as a QR the customer is about to scan.
    if (e.type === 'switch_mode' && this.paymentInFlight) return this.reject(e);
    const d = decide(start, e, ctx);
    if (d.kind === 'already') return { outcome: 'already', snapshot: this.snapshot };
    if (d.kind === 'rejected') return this.reject(e);
    const t = d.transition;
    const goId = this.goId;
    if (t.registration !== undefined) this.pendingRegistration = t.registration;
    if (t.forgetGo) {
      this.goId = null;
      this.orderId = null;
    }
    if (t.go) {
      this.goId = t.go.goId;
      this.orderId = t.go.orderId;
    }
    // A message of a failed effect stays only until the Langkah moves on.
    const notice = start.notice && t.to !== start.status ? { notice: null } : {};
    const snapshot = this.patch({ ...notice, ...t.patch, status: t.to });
    if (t.to !== start.status) {
      this.entered(start.status);
      this.say(screenOf(start));
    }
    for (const fx of t.after ?? []) void this.effect(fx, goId);
    return { outcome: 'changed', snapshot };
  }

  private reject(e: BoothEvent) {
    console.info(`[booth] ${e.type} ignored in ${this.snapshot?.status ?? 'no session'}`);
    return { outcome: 'rejected' as const, snapshot: this.snapshot };
  }

  /** `goId`: the Go session the visit had when the event arrived. */
  private async effect(fx: Effect, goId = this.goId): Promise<void> {
    const { backend } = this.opts;
    switch (fx.type) {
      case 'flushRegistration':
        return this.flushRegistration();
      case 'enableRobot':
        return this.enableRobot(fx.only);
      case 'skipAngles':
        return this.skipAngles();
      case 'startShooting':
        if (goId) backend.startShooting(goId);
        return;
      case 'watchRobot':
        return this.watchRobot();
      case 'readyCountdown':
        return this.readyCountdown();
      case 'stopPayment':
        return this.stopPayment();
      case 'pollPayment':
        return this.pollPayment();
      case 'expireSession': {
        const id = fx.goId ?? goId;
        if (id) backend.expireSession(id);
        return;
      }
      case 'configOutdated':
        return backend.configOutdated();
      case 'render':
        return this.render(fx.template);
      case 'galleryLinks':
        return this.galleryLinks(goId);
      case 'disableRobot':
        return backend.disableRobot();
      case 'say':
        return this.opts.voice.play(fx.voice.cues, { cut: fx.voice.cut === true });
    }
  }

  /**
   * Call before asking Go for a payment; its `payment_created` must carry the number. The QR on
   * screen is no longer polled: the new order replaces it.
   */
  beginPaymentAttempt(): number {
    clearInterval(this.poll);
    return ++this.paymentAttempt;
  }

  /** Run a payment request (QR or voucher); while it waits for Go the payment mode cannot change. */
  async paymentRequest<T>(fn: () => Promise<T>): Promise<T> {
    this.paymentRequests++;
    try {
      return await fn();
    } finally {
      this.paymentRequests--;
    }
  }

  get paymentInFlight(): boolean {
    return this.paymentRequests > 0;
  }

  /** Admin may switch the payment mode now: nothing paid, no QR on screen, no payment request on its way. */
  maySwitchMode(): boolean {
    return !this.paymentInFlight && switchModeAllowed(this.snapshot?.status);
  }

  /** Poll Go every 3 s while the QR on screen waits to be paid. */
  pollPayment() {
    clearInterval(this.poll);
    this.poll = setInterval(() => void this.checkPayment(), 3000);
  }

  private stopPayment() {
    clearInterval(this.poll);
    this.poll = undefined;
    this.paymentAttempt++;
  }

  /** Ask Go once about the QR on screen and dispatch what it says. */
  async checkPayment(): Promise<void> {
    const s = this.snapshot;
    const orderId = this.orderId;
    if (!s || !orderId || s.status !== 'WAITING_PAYMENT' || !s.payment) {
      clearInterval(this.poll);
      return;
    }
    const base = { sessionId: s.id, orderId };
    // No webhook: past expiry, one last check catches a payment made in the final seconds.
    const expired = Date.parse(s.payment.expiresAt) < Date.now();
    if (expired) clearInterval(this.poll);
    let r: { paid: boolean; status: string } | null;
    try {
      r = await this.opts.backend.paymentStatus(orderId);
    } catch (e) {
      // 404: the transaction row is gone (usually a stale QR after a DB reset); let the customer get a new QR.
      if (!expired && (e as { status?: unknown }).status !== 404) return;
      r = null;
    }
    // The order was replaced or dropped while Go answered.
    if (orderId !== this.orderId) return;
    if (r?.paid || r?.status === 'paid') await this.dispatch({ type: 'payment_confirmed', ...base, at: new Date().toISOString() });
    else if (expired || !r) await this.dispatch({ type: 'payment_failed', ...base, status: 'EXPIRED' });
    else if (GO_ORDER_FAILED.has(r.status)) await this.dispatch({ type: 'payment_failed', ...base, status: r.status === 'expired' ? 'EXPIRED' : 'FAILED' });
  }

  /**
   * compose (canvas → Go) → print → QR to the session gallery. Each result is an event of this
   * session: once the visit has moved on, the next step (printing above all) is not taken.
   */
  private async render(t: PhotoTemplate) {
    const s = this.snapshot!;
    const goId = this.goId;
    const sessionId = s.id;
    let links: Promise<{ url: string; preview?: string }>;
    try {
      const { previewUrl } = await this.opts.backend.compose(goId, t, s);
      // compose only succeeds on a Go session.
      // Resolved alongside printing so the QR screen usually opens without waiting.
      links = this.opts.backend.galleryLinks(goId!, previewUrl);
    } catch (e) {
      await this.dispatch({ type: 'render_failed', sessionId, ...failure(e) });
      return;
    }
    if ((await this.dispatch({ type: 'composed', sessionId })).outcome === 'rejected') return;
    // Digital only: Go prints print_count 0 as 1 copy, so never call it.
    if (s.quantity > 0) {
      try {
        await this.opts.backend.print(goId!);
        if ((await this.dispatch({ type: 'printed', sessionId })).outcome === 'rejected') return;
        await sleep(PRINTED_HOLD_MS);
      } catch (e) {
        console.warn('[print] failed:', (e as Error).message);
        if ((await this.dispatch({ type: 'print_failed', sessionId, ...failure(e) })).outcome === 'rejected') return;
        // The QR waits until the customer has seen the print failure.
        await sleep(PRINT_FAILED_HOLD_MS);
      }
    }
    await this.galleryReady(sessionId, links);
  }

  /** Robot on after the Langkah moved; if it stays unavailable, ROBOT_UNAVAILABLE takes the customer back. */
  private async enableRobot(only: number[]) {
    const sessionId = this.snapshot!.id;
    try {
      await this.opts.backend.enableRobot(only);
    } catch (e) {
      console.warn('[robot] unavailable:', (e as Error).message);
      await this.dispatch({ type: 'robot_unavailable', sessionId, userMessage: (e as { userMessage?: string }).userMessage ?? ROBOT_UNAVAILABLE_MESSAGE });
    }
  }

  /** Siap: the seconds the countdown clip lasts (else the admin's), shown on the snapshot; then the robot starts. */
  private async readyCountdown() {
    const id = this.snapshot!.id;
    const still = () => this.snapshot?.id === id && this.snapshot.status === 'READY';
    const clip = await this.opts.countdownClipSeconds();
    if (!still()) return;
    const total = clip > 0 ? Math.ceil(clip) : this.snapshot!.plan.readySeconds;
    const second = 1000 * (this.opts.timeScale?.() ?? 1);
    for (let left = total; left > 0; left--) {
      this.patch({ capture: { ...this.snapshot!.capture, readyLeft: left, readyTotal: total } });
      await sleep(second);
      if (!still()) return;
    }
    // The first pose still without a photo (a restart mid-shoot carries on from there).
    const s = this.snapshot!;
    await this.dispatch({ type: 'move', angle: Math.min(s.photos.length, s.plan.angles - 1) });
  }

  /** What the robot reports while it shoots comes back as events of this session. One watch at a time. */
  private watchRobot() {
    const s = this.snapshot!;
    const sessionId = s.id;
    const retakeAngle = s.status === 'RETAKE' ? s.capture.retakeAngle : null;
    this.stopWatching();
    this.unwatch = this.opts.robot.watch({ retakeAngle }, (o) => this.dispatch({ ...o, sessionId }));
  }

  /** Lewati sudut: robot off, the shot in flight collected, then Review. */
  private async skipAngles() {
    const sessionId = this.snapshot!.id;
    // Nothing more is shot: the robot finishing on its own must not skip a second time.
    this.stopWatching();
    await this.opts.backend.disableRobot();
    await sleep(SHOT_IN_FLIGHT_MS);
    if (this.snapshot?.id !== sessionId) return;
    await this.opts.backend.collectPhotos();
    await this.dispatch({ type: 'angles_skipped', sessionId });
  }

  /** QR target of a strip Go already has (a restart after it was sent): no compose, no print. */
  private async galleryLinks(goId: string | null) {
    const s = this.snapshot;
    if (!s || !goId) return;
    await this.galleryReady(s.id, this.opts.backend.galleryLinks(goId));
  }

  private async galleryReady(sessionId: string, links: Promise<{ url: string; preview?: string }>) {
    const { url, preview } = await links;
    await this.dispatch({ type: 'gallery_ready', sessionId, url, preview, expiresAt: new Date(Date.now() + GALLERY_LINK_TTL_MS).toISOString() });
  }

  /**
   * Save the Registrasi typed before the package, once this session is paid. A refusal the
   * pelanggan cannot fix any more (invalid data, session ended, data deleted) drops it; a
   * network or server failure keeps it for the next heartbeat. Never throws: a paid session
   * goes on with or without it.
   */
  async flushRegistration(): Promise<void> {
    const reg = this.pendingRegistration;
    // One save at a time: the begin after payment and a heartbeat can both get here.
    if (!reg || this.flushing || !this.goId || !this.snapshot || !this.snapshot.paidAt || isEnded(this.snapshot.status)) return;
    this.flushing = true;
    try {
      // Short timeout: the paid customer waits on this before frame selection; the heartbeat retries.
      const registration = await this.opts.backend.saveRegistration(this.goId, reg, 5000);
      if (this.pendingRegistration === reg) this.pendingRegistration = null;
      this.patch({ registration });
    } catch (e) {
      const status = (e as { status?: unknown }).status;
      if (typeof status === 'number' && status >= 400 && status < 500 && status !== 409) {
        console.warn('[booth] registration dropped:', (e as Error).message);
        if (this.pendingRegistration === reg) this.pendingRegistration = null;
        this.patch({});
      }
    } finally {
      this.flushing = false;
    }
  }
}
