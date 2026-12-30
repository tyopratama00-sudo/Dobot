import {
  DEFAULT_ANGLES,
  DEFAULT_SETTINGS,
  DEFAULT_TEMPLATES,
  type BoothConfig,
  type HealthReport,
  type PhotoDTO,
  type PhotoTemplate,
  type RegistrationDTO,
  type SessionCommand,
} from '@photobooth/shared';
import { composeFrame } from '../compose';
import { CALL_STAFF, customerFacingStatus, customerMessage, printProblem, SAVE_PROBLEM } from '../customer-error';
import { preload } from '../capture-view';
import { dobotWatcher } from '../robot/dobot';
import { clipSeconds, voice, voiceOnScreen } from '../voice';
import { isFreeMode } from '../payment-mode';
// ponytail: stickers live only in the booth store (not the session snapshot), so a booth reload drops them; add to SlotDTO/session if needed.
import { get } from '../store';
import { BoothSession, readSaved, type BackendPort, type KeyValueStorage, type VoicePort } from '../booth-session/session';
import type { SessionCreated, SessionSnapshot } from '../booth-session/snapshot';
import { isEnded, isUnpaid, withEdits, type BoothStep } from '../booth-session/steps';

/**
 * Booth ↔ glambot adapter. The booth UI keeps talking in SessionSnapshots and
 * commands; this module runs that state machine locally in the browser and maps
 * it onto the glambot Go backend (:8080, proxied by Vite) and the dobot Flask
 * service (:5001). Go stays the source of truth for payment, photos, frames,
 * compose and print.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly userMessage?: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  readonly code = 'BACKEND_UNAVAILABLE';
  readonly userMessage = 'Sistem sedang menyambung ulang…';
}

type ConnListener = (online: boolean) => void;
const connListeners = new Set<ConnListener>();
let failures = 0;
function reportNetwork(ok: boolean) {
  const before = failures;
  failures = ok ? 0 : failures + 1;
  if (ok && before >= 2) connListeners.forEach((l) => l(true));
  if (!ok && failures === 2) connListeners.forEach((l) => l(false));
}
export function onConnectivity(l: ConnListener): () => void {
  connListeners.add(l);
  return () => connListeners.delete(l);
}

const configOutdatedListeners = new Set<() => void>();
/** The Langkah table found the prices on screen out of date (a free page asked to pay). */
export function onConfigOutdated(l: () => void): () => void {
  configOutdatedListeners.add(l);
  return () => configOutdatedListeners.delete(l);
}

export const newRequestId = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const env = import.meta.env as Record<string, string | undefined>;
export const ROBOT_URL = env.VITE_ROBOT_URL?.trim() || '/dobot';
const DOWNLOAD_URL = () => env.VITE_DOWNLOAD_PUBLIC_URL?.trim() || `${location.protocol}//${location.hostname}:8080`;
/**
 * QR target + QR-screen preview. QR prefers a ready public Drive folder;
 * otherwise it points to the session GIF. Preview prefers the live strip GIF.
 */
async function galleryLinks(goId: string, strip?: string): Promise<{ url: string; preview?: string }> {
  const base = `/api/photo/session/${goId}`;
  const poll = async <T>(path: string, done: (v: T) => boolean, ms: number, every: number) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await go<T>('GET', path).catch(() => null);
      if ((v && done(v)) || Date.now() + every > end) return v;
      await sleep(every);
    }
  };
  const drive = poll<{ enabled: boolean; ready: boolean; url: string }>(`${base}/drive`, (d) => !d.enabled || d.ready, 45000, 2000);
  const preview = (async () => {
    const live = await poll<{ available: boolean }>(`${base}/gif-live/available`, (a) => a.available, 15000, 1200);
    const src = live?.available ? `${base}/gif-live?inline=1` : strip || `${base}/gif?inline=1`;
    // The first hit may 404/500 while the backend still renders the GIF: retry.
    for (let i = 0; i < 4; i++) {
      const ok = await new Promise<boolean>((res) => {
        const img = new Image();
        img.onload = () => res(true);
        img.onerror = () => res(false);
        setTimeout(() => res(false), 20000);
        img.src = src;
      });
      if (ok) return src;
      await sleep(1500);
    }
    return undefined;
  })();
  const [d, p] = await Promise.all([drive, preview]);
  return { url: d?.enabled && d.ready && d.url ? d.url : `${DOWNLOAD_URL()}${base}/gif`, preview: p };
}

/* ------------------------------------------------------------------ Go HTTP */

async function go<T>(method: string, path: string, body?: unknown, form?: FormData, timeoutMs = 20000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (e) {
    reportNetwork(false);
    throw new NetworkError((e as Error).message);
  }
  const j = (await res.json().catch(() => null)) as { success?: boolean; data?: unknown; error?: string } | null;
  if (!j && res.status >= 500) {
    // Vite proxy answers 5xx without JSON when Go is down.
    reportNetwork(false);
    throw new NetworkError(`HTTP ${res.status}`);
  }
  reportNetwork(true);
  if (!res.ok || j?.success === false) {
    const msg = j?.error || res.statusText || `HTTP ${res.status}`;
    // Only validation-style messages reach the customer; the raw text stays in .message for logs.
    throw new ApiError(res.status, `HTTP_${res.status}`, msg, customerFacingStatus(res.status) ? msg : undefined, res.status >= 500);
  }
  return (j && typeof j === 'object' && 'data' in j ? j.data : j) as T;
}

interface GoPackage { id: number; code: string; price: number; duration_secs: number; is_popular: boolean; print_unit_price: number }
interface GoSession { id: string; final_price: number; status: string; expires_at: string }
interface GoTx { midtrans_order_id: string; status: string; qris_raw_string?: string; qris_url?: string; paid_at?: string }
interface GoPhoto { id: string; url?: string; file_path: string; created_at: string }
/** GET /api/config (backend/handlers/config.go timerConfig). */
interface AppConfig {
  freeMode?: boolean;
  voucherChipEnabled?: boolean;
  voucherChipCode?: string;
  freeDigitalOnly?: boolean;
  /** Already false when the booth email is not configured. */
  registrationEnabled?: boolean;
  /** Keyboard di Layar; missing (older backend) = on. */
  onScreenKeyboard?: boolean;
  /** Tampilan layar; missing (older backend) = landscape. */
  displayOrientation?: string;
  timeouts?: Partial<BoothConfig['timeouts']>;
  session?: { readySeconds?: number; retakeLimit?: number; maxQuantity?: number };
  display?: { brandLabel?: string; welcomeChip?: string };
}
interface GoFrame {
  id: string;
  name: string;
  file_path: string;
  thumb_url: string;
  canvas_width: number;
  canvas_height: number;
  slots: { x: number; y: number; width: number; height: number; shape: string }[] | null;
}
/** The page timer ran out; the Langkah table says what that means. */
export type TimeoutCommand = { type: 'timeout' };
export interface RobotDetection {
  present?: boolean;
  fsm_state?: 'IDLE' | 'MOVING' | 'TRACKING' | 'CAPTURING' | 'DONE';
  /** Robot stopped on its own (emergency stop, failed move, failed enable): nothing more will be shot. */
  session_stopped?: boolean;
  sequence?: { index: number; total: number; seconds_left: number; complete: boolean };
}
export interface RobotConfig { current_preset: number; auto_capture_active: boolean; auto_capture_remaining_ms: number }
interface VoucherResult { valid: boolean; message: string; discount_amount: number; final_price: number }

function frameToTemplate(f: GoFrame): PhotoTemplate {
  const width = f.canvas_width || 464;
  const height = f.canvas_height || 696;
  const slots = Array.isArray(f.slots) ? f.slots : [];
  return {
    id: f.id,
    name: f.name,
    photoCount: slots.length,
    columns: 1,
    rows: slots.length,
    aspectRatio: width / height,
    background: '#FFFFFF',
    slotStyle: 'square',
    label: '',
    labelColor: '#2B2A4C',
    enabled: true,
    // Keep /storage same-origin (via proxy) so the compose canvas is not tainted.
    overlay: { image: (f.thumb_url || f.file_path).replace(/^https?:\/\/[^/]+(?=\/storage\/)/, ''), width, height, slots },
  };
}

/* ------------------------------------------------------------------ local session */

/** Read lazily: tests stub localStorage after this module loads. */
const browserStorage: KeyValueStorage = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
};

/** The booth speaker: a cue that cuts stops the clip playing; else it waits for it (voice.ts). */
const speaker: VoicePort = { play: (cues, { cut }) => (cut ? voice(cues) : voiceOnScreen(cues)) };

/** The Go side of the Langkah table's effects (`collectPhotos` is the Api's own `refreshPhotos`). */
const goBackend: Omit<BackendPort, 'collectPhotos'> = {
  expireSession: (goId) => void go('PATCH', `/api/session/${goId}/status`, { status: 'expired' }).catch(() => undefined),
  startShooting: (goId) =>
    void go('PATCH', `/api/session/${goId}/status`, { status: 'shooting' })
      .catch(() => undefined)
      .then(() => go('POST', '/api/robot/enable'))
      .catch(() => undefined),
  /** Dobot answers 409 while the previous disable is still homing; retry until it is off. */
  async enableRobot(only) {
    for (let i = 0; ; i++) {
      try {
        await go('POST', '/api/robot/enable', { only });
        return;
      } catch (e) {
        if (i >= 12) throw new ApiError(503, 'ROBOT_UNAVAILABLE', (e as Error).message, 'Robot belum siap. Coba lagi sebentar.');
        await sleep(1500);
      }
    }
  },
  disableRobot: async () => void (await go('POST', '/api/robot/disable').catch(() => undefined)),
  /**
   * PUT /api/session/{goId}/registration. The backend validates and normalises both fields;
   * its 400/410 message is the user message. Without `whatsapp` the backend keeps the stored
   * number; '' clears it.
   */
  async saveRegistration(goId, body, timeoutMs) {
    const r = await go<{ name: string; email: string; whatsapp?: string }>('PUT', `/api/session/${goId}/registration`, body, undefined, timeoutMs);
    const registration: RegistrationDTO = { name: r?.name ?? body.name, email: r?.email ?? body.email };
    if (typeof r?.whatsapp === 'string') registration.whatsapp = r.whatsapp;
    return registration;
  },
  configOutdated: () => configOutdatedListeners.forEach((l) => l()),
  paymentStatus: (orderId) => go<{ status: string; paid: boolean }>('GET', `/api/payment/status/${encodeURIComponent(orderId)}`),
  async compose(goId, t, s) {
    try {
      if (!goId) throw new Error('Sesi glambot tidak ditemukan');
      const slots = [...s.slots].sort((a, b) => a.slotIndex - b.slotIndex);
      const photos = slots.map((x) => s.photos.find((p) => p.id === x.photoId));
      const edits = Object.fromEntries(slots.map((x) => [x.slotIndex, x.edit]));
      const blob = await composeFrame(t, photos, edits, get().stickers);
      const form = new FormData();
      form.append('image', blob, 'strip.jpg');
      form.append('sessionId', goId);
      form.append('frameId', t.id);
      form.append('photoIds', JSON.stringify(slots.map((x) => x.photoId)));
      form.append('filter', slots[0]?.edit.filter ?? 'original');
      form.append('slotTransforms', JSON.stringify(slots.map((x) => ({ scale: x.edit.zoom, angle: x.edit.rotation, offsetX: x.edit.x, offsetY: x.edit.y }))));
      const composed = await go<{ preview_url?: string }>('POST', '/api/photo/compose', undefined, form, 60000);
      return { previewUrl: composed?.preview_url };
    } catch (e) {
      throw Object.assign(new Error((e as Error).message), { userMessage: SAVE_PROBLEM.message });
    }
  },
  async print(goId) {
    try {
      await go('POST', '/api/photo/print', { session_id: goId }, undefined, 60000);
    } catch (e) {
      // Raw printer error stays in print.error for staff; the customer gets plain words.
      const msg = (e as Error).message;
      throw Object.assign(new Error(msg), { userMessage: printProblem(msg).message });
    }
  },
  galleryLinks,
};

class Api {
  token: string | null = null;
  sessionId: string | null = null;
  private readonly session: BoothSession;
  private get snap(): SessionSnapshot | null {
    return this.session.snapshot;
  }
  /** Current glambot (Go) session id. A new one is created per payment attempt. */
  get goId(): string | null {
    return this.session.goId;
  }
  set goId(v: string | null) {
    this.session.goId = v;
  }
  private get orderId(): string | null {
    return this.session.orderId;
  }
  private set orderId(v: string | null) {
    this.session.orderId = v;
  }
  private pkg: GoPackage | null = null;
  private templates: PhotoTemplate[] = [];
  private packageDurationSecs = 600;
  /** Admin-set per-session values (GET /api/config), copied into each new session plan. */
  private plan = { readySeconds: DEFAULT_SETTINGS.session.readySeconds, retakeLimit: 2 };
  /** Admin "Registrasi pelanggan" (GET /api/config): a new session opens on REGISTRATION instead of SELECT_PRINT. */
  private registrationScreen = false;
  constructor() {
    // Where a saved Langkah resumes is the table's saatRestart (BoothSession).
    const collectPhotos = async () => void (await this.refreshPhotos().catch(() => null));
    const timeScale = () => get().config?.timingScale ?? 1;
    const robot = dobotWatcher({
      detection: () => this.robotDetection(),
      config: () => this.robotConfig(),
      refreshPhotos: async (angle) => (await this.refreshPhotos(angle).catch(() => null))?.photos.length ?? this.snap?.photos.length ?? 0,
      photoCount: () => this.snap?.photos.length ?? 0,
      setPlanAngles: (total) => this.setPlanAngles(total),
      planAngles: () => this.snap?.plan.angles ?? 1,
      photoShown: async () => {
        const last = this.snap?.photos.at(-1);
        if (last) await preload(last.previewUrl, 3000);
      },
      failureMessage: (e) => customerMessage(e, `Robot atau kamera sedang terkendala. ${CALL_STAFF}`),
      timeScale,
    });
    this.session = new BoothSession({
      backend: { ...goBackend, collectPhotos },
      robot,
      voice: speaker,
      free: () => isFreeMode(get().config),
      storage: browserStorage,
      templates: () => this.templates,
      packageSeconds: () => this.packageDurationSecs,
      countdownClipSeconds: () => clipSeconds('countdown').catch(() => 0),
      timeScale,
      initial: readSaved(browserStorage),
    });
    if (this.session.snapshot) {
      this.sessionId = this.session.snapshot.id;
      this.token = 'local';
    }
  }

  /** The booth's one session (Langkah table, payment requests, admin mode switch). */
  get booth(): BoothSession {
    return this.session;
  }

  private emit(patch: Partial<SessionSnapshot>) {
    return this.session.patch(patch);
  }
  private get st(): BoothStep {
    return this.snap?.status ?? 'IDLE';
  }

  /* ---- boot */

  async config(): Promise<BoothConfig> {
    const appConfig = await go<AppConfig>('GET', '/api/config').catch((): AppConfig => ({ voucherChipEnabled: true, voucherChipCode: 'FREE FOTO', freeDigitalOnly: false }));
    const [pkgs, frames, paymentConfig] = await Promise.all([
      go<GoPackage[]>('GET', '/api/package'),
      go<GoFrame[]>('GET', '/api/frames'),
      go<{ test_payment_enabled: boolean }>('GET', '/api/payment/config'),
    ]);
    // Free Mode rewrites every price at once: a switch between these reads would pair one mode with the other's prices.
    const after = await this.mode().catch(() => appConfig);
    if ((after.freeMode === true) !== (appConfig.freeMode === true)) return this.config();
    // Free mode zeroes every price, so a 0 print price must still pick the print package.
    const priced = pkgs.filter((p) => p.print_unit_price > 0 || p.price + p.print_unit_price === 0);
    this.pkg = priced.find((p) => p.is_popular) ?? pkgs.find((p) => p.code === 'vip') ?? priced[0] ?? pkgs[0] ?? null;
    if (!this.pkg) throw new Error('Belum ada paket aktif di admin');
    this.packageDurationSecs = this.pkg.duration_secs || 600;
    const fromAdmin = (frames ?? []).map(frameToTemplate).filter((t) => t.photoCount > 0);
    this.templates = fromAdmin.length ? fromAdmin : DEFAULT_TEMPLATES;
    const d = DEFAULT_SETTINGS;
    const { digicamUrl: _a, gphoto2Bin: _b, captureCommand: _c, previewUrl: _d, ...camera } = d.camera;
    const s = appConfig.session ?? {};
    this.plan = { readySeconds: s.readySeconds ?? d.session.readySeconds, retakeLimit: s.retakeLimit ?? 2 };
    this.registrationScreen = appConfig.registrationEnabled === true;
    return {
      pricing: { ...d.pricing, firstPrint: this.pkg.price + this.pkg.print_unit_price, additionalPrint: this.pkg.print_unit_price, maxQuantity: s.maxQuantity ?? d.pricing.maxQuantity },
      session: { ...d.session, shotsPerAngle: 1, ...this.plan },
      timeouts: { ...d.timeouts, ...appConfig.timeouts },
      // Go sends live view frames unmirrored; the booth mirrors only the preview (CSS), photos stay natural.
      camera: { ...camera, mirrorPreview: true, liveViewUrl: '/api/robot/liveview' },
      templates: this.templates,
      angles: DEFAULT_ANGLES.map((a) => ({ id: a.id, name: a.name })),
      branding: { label: appConfig.display?.brandLabel || d.branding.label, welcomeChip: appConfig.display?.welcomeChip || d.branding.welcomeChip },
      timingScale: 1,
      devTools: false,
      mockPayment: paymentConfig.test_payment_enabled,
      freeMode: appConfig.freeMode === true,
      voucherChip: appConfig.voucherChipEnabled !== false,
      voucherChipCode: appConfig.voucherChipCode || 'FREE FOTO',
      freeDigitalOnly: appConfig.freeDigitalOnly === true,
      registrationScreen: this.registrationScreen,
      onScreenKeyboard: appConfig.onScreenKeyboard !== false,
      orientation: appConfig.displayOrientation === 'portrait' ? 'portrait' : 'landscape',
      environment: 'production',
    };
  }

  /** Just the admin switches the booth must follow live: cheap enough to poll, unlike config(). */
  async mode(): Promise<{ freeMode: boolean; freeDigitalOnly: boolean; registrationScreen: boolean; onScreenKeyboard: boolean }> {
    const c = await go<AppConfig>('GET', '/api/config');
    return { freeMode: c.freeMode === true, freeDigitalOnly: c.freeDigitalOnly === true, registrationScreen: c.registrationEnabled === true, onScreenKeyboard: c.onScreenKeyboard !== false };
  }

  async health() {
    let ok = false;
    try {
      ok = (await fetch('/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok;
    } catch {
      /* down */
    }
    const server = { status: ok ? 'ok' : 'down', critical: true, message: ok ? 'Backend glambot aktif' : 'Backend glambot tidak terjangkau' };
    // Robot ready = its self-test passed (connect → enable → initial position → disable).
    // While it is testing or failed the booth shows maintenance; admin sees the reason.
    let robotStatus = 'down';
    if (ok) {
      try {
        const r = await go<{ ready: boolean; status: string }>('GET', '/api/robot/selftest', undefined, undefined, 6000);
        robotStatus = r.ready === true ? 'ok' : r.status || 'failed';
      } catch {
        /* unknown → not ready */
      }
    }
    const robotOk = robotStatus === 'ok';
    const robot = { status: robotStatus, critical: true, message: robotOk ? 'Robot siap' : 'Robot belum siap' };
    return { ok, acceptingSessions: ok && robotOk, checkedAt: new Date().toISOString(), components: { server, robot } } as Pick<HealthReport, 'ok' | 'acceptingSessions' | 'checkedAt'> & {
      components: Record<string, { status: string; critical: boolean; message: string }>;
    };
  }
  async active(): Promise<{ session: SessionSnapshot | null; token: string | null }> {
    return { session: this.snap, token: this.snap ? (this.token ?? 'local') : null };
  }
  /**
   * flow.ts calls this every 10 s. While a paid Go session is on screen, tell the backend
   * (POST /api/session/{goId}/heartbeat): the Email Foto dispatcher waits for the strip of a
   * session the booth still shows, instead of treating it as stopped mid-way.
   */
  async heartbeat(_body: unknown): Promise<{ ok: boolean }> {
    if (this.goId && this.snap && !isEnded(this.snap.status)) await go('POST', `/api/session/${this.goId}/heartbeat`, undefined, undefined, 5000).catch(() => undefined);
    // A Registrasi that could not be saved right after payment (backend unreachable) is retried here.
    await this.session.flushRegistration();
    return { ok: true };
  }

  /* ---- session */

  async createSession(): Promise<SessionCreated> {
    this.clear();
    const now = new Date().toISOString();
    this.sessionId = `b-${newRequestId()}`;
    this.token = 'local';
    const snap: SessionSnapshot = {
      id: this.sessionId,
      code: '',
      status: this.registrationScreen ? 'REGISTRATION' : 'SELECT_PRINT',
      quantity: 1,
      amount: 0,
      templateId: null,
      createdAt: now,
      paidAt: null,
      expiresAt: null,
      plan: { angles: 10, shotsPerAngle: 1, countdownSeconds: 3, ...this.plan },
      payment: null,
      photos: [],
      slots: [],
      retakenAngles: [],
      capture: { angle: null, shot: null, retakeAngle: null },
      print: null,
      gallery: null,
      version: 0,
      updatedAt: now,
    };
    return { session: this.session.start(snap), token: this.token };
  }

  async getSession(id = this.sessionId): Promise<SessionSnapshot> {
    if (!this.snap || this.snap.id !== id) throw new ApiError(404, 'NOT_FOUND', 'Session not found');
    return this.snap;
  }

  /**
   * Qty change / retry = new Go session (price is fixed at creation); the old one is expired.
   * `freeMode`: asked from the free page, which cannot show a QR.
   */
  async payment(quantity: number, freeMode = false): Promise<SessionSnapshot> {
    return this.session.paymentRequest(() => this.qrPayment(quantity, freeMode));
  }

  private async qrPayment(quantity: number, freeMode: boolean): Promise<SessionSnapshot> {
    if (!this.snap || !this.pkg) throw new ApiError(404, 'NOT_FOUND', 'Session not found');
    if (!isUnpaid(this.st)) throw new ApiError(409, 'INVALID_TRANSITION', `payment not allowed in ${this.st}`);
    const sessionId = this.snap.id;
    const attempt = this.session.beginPaymentAttempt();
    this.expireGo();
    // Backend currently serves the create handler on /session/create; /session
    // returns 404 in the running API despite its route existing in source.
    const s = await go<GoSession>('POST', '/api/session/create', { packageId: this.pkg.id, printCount: quantity });
    const r = await go<{ transaction: GoTx; session: GoSession }>('POST', '/api/payment/create', { session_id: s.id }, undefined, 30000).catch((e) => {
      goBackend.expireSession(s.id);
      throw e;
    });
    return this.paymentCreated(sessionId, attempt, s.id, quantity, r, freeMode);
  }

  /**
   * Hand Go's answer to the table. A request the visit no longer waits for (left, replaced by a
   * newer one, another session) is rejected there, and its Go session expired here.
   */
  private async paymentCreated(
    sessionId: string,
    attempt: number,
    goId: string,
    quantity: number,
    r: { transaction: GoTx; session: GoSession },
    freeMode = false,
  ): Promise<SessionSnapshot> {
    if (!r.transaction?.midtrans_order_id || (!r.transaction.qris_raw_string && !r.transaction.qris_url && r.transaction.status !== 'paid')) {
      goBackend.expireSession(goId);
      throw new ApiError(502, 'INVALID_PAYMENT_RESPONSE', 'Backend tidak mengembalikan ID transaksi atau QRIS yang valid.');
    }
    const { outcome, snapshot } = await this.session.dispatch({
      type: 'payment_created',
      sessionId,
      attempt,
      goId,
      orderId: r.transaction.midtrans_order_id,
      paid: r.transaction.status === 'paid' || r.session.status === 'paid',
      quantity,
      amount: r.session.final_price,
      qrString: r.transaction.qris_raw_string || r.transaction.qris_url || '',
      expiresAt: r.session.expires_at,
      at: new Date().toISOString(),
      freeMode,
    });
    if (outcome !== 'changed') goBackend.expireSession(goId);
    return snapshot ?? this.snap!;
  }

  async applyFreeVoucher(code: string, quantity: number): Promise<SessionSnapshot> {
    return this.session.paymentRequest(() => this.voucher(code, quantity));
  }

  private async voucher(code: string, quantity: number): Promise<SessionSnapshot> {
    if (!this.snap || !this.pkg || !isUnpaid(this.st)) throw new ApiError(409, 'INVALID_TRANSITION', 'Voucher hanya bisa dipakai sebelum pembayaran');
    const sessionId = this.snap.id;
    const goId = await go<GoSession>('POST', '/api/session/create', { packageId: this.pkg.id, printCount: quantity }).then((s) => s.id);
    if (!goId) throw new ApiError(409, 'INVALID_TRANSITION', 'Sesi pembayaran belum siap');
    const result = await go<VoucherResult>('POST', '/api/voucher/apply', { session_id: goId, voucher_code: code });
    if (!result.valid) {
      goBackend.expireSession(goId);
      throw new ApiError(400, 'INVALID_VOUCHER', result.message);
    }
    const attempt = this.session.beginPaymentAttempt();
    // The QR on screen (if any) stays payable until the voucher's order replaces it.
    const r = await go<{ transaction: GoTx; session: GoSession }>('POST', '/api/payment/create', { session_id: goId }, undefined, 30000);
    return this.paymentCreated(sessionId, attempt, goId, quantity, r);
  }

  private expireGo() {
    if (this.goId) goBackend.expireSession(this.goId);
    this.goId = null;
    this.orderId = null;
  }

  async mockPay(orderId: string): Promise<{ ok: boolean }> {
    if (!this.goId || !this.orderId || orderId !== this.orderId) throw new ApiError(404, 'NOT_FOUND', 'Transaksi testing tidak ditemukan');
    await go('POST', '/api/payment/test', { session_id: this.goId });
    await this.session.checkPayment();
    return { ok: true };
  }
  /** Change the email later in the session (QR screen); see goBackend.saveRegistration. */
  async saveRegistration(name: string, email: string, whatsapp?: string, timeoutMs?: number): Promise<RegistrationDTO> {
    if (!this.goId) throw new ApiError(404, 'NOT_FOUND', 'Sesi glambot tidak ditemukan', 'Sesi tidak ditemukan.');
    const registration = await goBackend.saveRegistration(this.goId, whatsapp === undefined ? { name, email } : { name, email, whatsapp }, timeoutMs);
    if (this.snap) this.emit({ registration });
    return registration;
  }

  async uploadPhoto(..._args: unknown[]): Promise<SessionSnapshot> {
    throw new ApiError(400, 'UNSUPPORTED', 'Foto diambil oleh robot');
  }

  /* ---- robot (observed by the robot port, robot/dobot.ts) */

  async robotDetection(): Promise<RobotDetection | null> {
    try {
      const r = await fetch(`${ROBOT_URL}/detection`, { cache: 'no-store', signal: AbortSignal.timeout(2000) });
      return r.ok ? ((await r.json()) as RobotDetection) : null;
    } catch {
      return null;
    }
  }
  /** End the dobot prep window now (no-op outside TRACKING), so the countdown follows the pose audio. */
  async robotPrepDone(): Promise<void> {
    await fetch(`${ROBOT_URL}/sequence/skip`, { method: 'POST', signal: AbortSignal.timeout(2000) }).catch(() => undefined);
  }
  async robotConfig(): Promise<RobotConfig | null> {
    return go<RobotConfig>('GET', '/api/robot/config', undefined, undefined, 3000).catch(() => null);
  }
  setPlanAngles(angles: number) {
    if (this.snap && this.snap.plan.angles !== angles) this.emit({ plan: { ...this.snap.plan, angles } });
  }
  /**
   * Pull the Go session photos. A new photo goes to `angle` (the pose the robot
   * is shooting), else the retake angle, else the first angle still empty.
   * A retake photo becomes the angle's pick; the old one stays, unselected.
   */
  async refreshPhotos(angle?: number): Promise<SessionSnapshot | null> {
    if (!this.goId || !this.snap) return this.snap;
    const list = await go<GoPhoto[]>('GET', `/api/photo/session/${this.goId}`, undefined, undefined, 5000).catch(() => null);
    if (!list || !this.snap) return this.snap;
    const s = this.snap;
    const known = new Set(s.photos.map((p) => p.id));
    const fresh = list.filter((p) => !known.has(p.id));
    if (!fresh.length) return s;
    const retakeAngle = s.status === 'RETAKE' ? s.capture.retakeAngle : null;
    let photos = [...s.photos];
    for (const p of fresh) {
      const used = new Set(photos.map((x) => x.angle));
      const a = retakeAngle ?? (angle !== undefined && !used.has(angle) ? angle : [...Array(s.plan.angles).keys()].find((i) => !used.has(i)) ?? photos.length);
      const retaken = retakeAngle !== null;
      if (retaken) photos = photos.map((x) => (x.angle === a ? { ...x, selected: false, superseded: true } : x));
      const url = p.url || `/storage/${p.file_path}`;
      const shot = photos.filter((x) => x.angle === a).length;
      photos.push({ id: p.id, angle: a, shot, selected: true, retaken, superseded: false, width: null, height: null, thumbUrl: url, previewUrl: url, createdAt: p.created_at });
    }
    return this.emit({ photos });
  }

  /* ---- commands */

  async command(cmd: SessionCommand | TimeoutCommand, _opts: { requestId?: string; timeoutMs?: number; retries?: number } = {}): Promise<SessionSnapshot> {
    if (!this.snap) throw new ApiError(404, 'NOT_FOUND', 'Session not found');
    const st = this.st;
    const s = this.snap;
    switch (cmd.type) {
      case 'countdown':
      case 'capture':
      case 'capture_failed':
      case 'next_shot':
      case 'angle_done':
      case 'resume':
      case 'prerender':
        return s;
      case 'select_angle':
        return this.emit({ photos: s.photos.map((p) => (p.angle === cmd.angle ? { ...p, selected: cmd.photoIds.includes(p.id) } : p)) });
      case 'set_template':
        return this.emit({ templateId: cmd.templateId });
      case 'edits':
        return this.emit({ slots: withEdits(s.slots, cmd.slots) });
      default:
        // Every Langkah change goes through the table; a rejected event leaves the snapshot as it is.
        return (await this.session.dispatch(cmd)).snapshot ?? s;
    }
  }

  /** In-process "server push" (replaces the SSE stream). */
  subscribe(onSnapshot: (s: SessionSnapshot) => void): () => void {
    return this.session.subscribe(onSnapshot);
  }

  clear() {
    if (this.snap && isUnpaid(this.snap.status)) this.expireGo();
    this.token = null;
    this.sessionId = null;
    this.session.clear();
  }
}

export const api = new Api();
