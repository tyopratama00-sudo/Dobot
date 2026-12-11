import { isTerminal, type PhotoTemplate, type RegistrationDTO, type SessionSnapshot } from '@photobooth/shared';

import { decide, type CustomerEvent, type Decision, type Effect, type PendingRegistration } from './steps';

/** Go backend, as far as the Langkah table needs it. */
export interface BackendPort {
  /** Fire and forget. */
  expireSession(goId: string): void;
  /** Fire and forget: Go session → shooting, then robot on. */
  startShooting(goId: string): void;
  /** Rejects with an error carrying `userMessage` when the robot stays unavailable. */
  enableRobot(only: number[]): Promise<void>;
  /** Rejects with an error carrying the HTTP `status` when the backend refuses it. */
  saveRegistration(goId: string, body: RegistrationDTO, timeoutMs?: number): Promise<RegistrationDTO>;
}

/** Work that still lives in the Api adapter (payment polling, render), not yet events. */
export interface LocalPort {
  stopPayment(): void;
  render(template: PhotoTemplate): void;
}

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

export function readSaved(storage: KeyValueStorage): Saved | null {
  try {
    const saved = JSON.parse(storage.getItem(STORE_KEY) || 'null') as Saved | null;
    return saved?.snap ? saved : null;
  } catch {
    return null;
  }
}

interface Options {
  backend: BackendPort;
  local: LocalPort;
  storage: KeyValueStorage;
  templates: () => PhotoTemplate[];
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
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<(s: SessionSnapshot) => void>();

  constructor(private readonly opts: Options) {
    if (opts.initial) {
      this.snapshot = opts.initial.snap;
      this.goId = opts.initial.goId;
      this.orderId = opts.initial.orderId;
      this.pendingRegistration = opts.initial.pendingRegistration ?? null;
    }
  }

  /** A new visit replaces whatever was held. */
  start(snap: SessionSnapshot): SessionSnapshot {
    this.snapshot = snap;
    return this.patch({});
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

  clear() {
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

  /** One event at a time, so a double tap sees the Langkah the first tap left. */
  dispatch(e: CustomerEvent): Promise<{ outcome: Outcome; snapshot: SessionSnapshot | null }> {
    const run = this.queue.then(() => this.run(e));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async run(e: CustomerEvent): Promise<{ outcome: Outcome; snapshot: SessionSnapshot | null }> {
    const ctx = { templates: this.opts.templates() };
    const start = this.snapshot;
    if (!start) return this.reject(e);
    let d = decide(start, e, ctx);
    if (d.kind === 'changed' && d.transition.before?.length) {
      for (const fx of d.transition.before) await this.effect(fx);
      // The visit may have ended or moved on while the effect ran.
      if (!this.snapshot || this.snapshot.id !== start.id) return this.reject(e);
      if (this.snapshot !== start) d = decide(this.snapshot, e, ctx);
    }
    if (d.kind === 'already') return { outcome: 'already', snapshot: this.snapshot };
    if (d.kind === 'rejected') return this.reject(e);
    const t = d.transition;
    const goId = this.goId;
    if (t.registration !== undefined) this.pendingRegistration = t.registration;
    if (t.forgetGo) {
      this.goId = null;
      this.orderId = null;
    }
    const snapshot = this.patch({ ...t.patch, status: t.to });
    for (const fx of t.after ?? []) void this.effect(fx, goId);
    return { outcome: 'changed', snapshot };
  }

  private reject(e: CustomerEvent) {
    console.info(`[booth] ${e.type} ignored in ${this.snapshot?.status ?? 'no session'}`);
    return { outcome: 'rejected' as const, snapshot: this.snapshot };
  }

  /** `goId`: the Go session the visit had when the event arrived. */
  private async effect(fx: Effect, goId = this.goId): Promise<void> {
    const { backend, local } = this.opts;
    switch (fx.type) {
      case 'flushRegistration':
        return this.flushRegistration();
      case 'enableRobot':
        return backend.enableRobot(fx.only);
      case 'startShooting':
        if (goId) backend.startShooting(goId);
        return;
      case 'stopPayment':
        return local.stopPayment();
      case 'expireSession':
        if (goId) backend.expireSession(goId);
        return;
      case 'render':
        return local.render(fx.template);
    }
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
    if (!reg || this.flushing || !this.goId || !this.snapshot || !this.snapshot.paidAt || isTerminal(this.snapshot.status)) return;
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
