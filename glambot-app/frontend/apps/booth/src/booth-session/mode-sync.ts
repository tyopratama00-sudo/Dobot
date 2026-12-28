import type { BoothConfig } from '@photobooth/shared';

import { modeChanged, qtyAfterModeSwitch } from '../payment-mode';
import type { BoothSession } from './session';

/** The admin settings the booth follows live (GET /api/config). */
export interface ModeSource {
  /** Just the switches: cheap enough to poll. */
  mode(): Promise<{ freeMode: boolean; freeDigitalOnly: boolean; registrationScreen: boolean; onScreenKeyboard: boolean }>;
  /** The full config; falls back to paid defaults when /api/config fails. */
  config(): Promise<BoothConfig>;
}

/** The booth screen state a switch changes. */
export interface ModeView {
  config(): BoothConfig | null;
  qty(): number;
  /** A customer button is being handled. */
  busy(): boolean;
  show(p: { config: BoothConfig; qty?: number; payError?: null }): void;
}

/**
 * Admin switched the payment mode (gratis, berbayar, registrasi): the booth picks it up as soon as
 * the customer is where the Langkah table allows it (`switchMode`), no payment request is on its
 * way and no button is being handled. Keyboard di Layar only changes how text is typed, so it
 * applies on any screen.
 */
export class ModeSync {
  private syncing = false;

  constructor(
    private readonly session: BoothSession,
    private readonly source: ModeSource,
    private readonly view: ModeView,
  ) {}

  /** One check; a failure waits for the next tick. */
  async tick(): Promise<void> {
    if (this.syncing || this.view.busy() || this.session.paymentInFlight) return;
    this.syncing = true;
    try {
      const mode = await this.source.mode();
      const shown = this.view.config();
      if (shown && (shown.onScreenKeyboard !== false) !== mode.onScreenKeyboard) this.view.show({ config: { ...shown, onScreenKeyboard: mode.onScreenKeyboard } });
      if (!this.mayPickUp() || !modeChanged(this.view.config(), mode)) return;
      const config = await this.source.config();
      // A config that fell back to the paid defaults does not match the check: never switch on that.
      if (modeChanged(config, mode) || !(await this.letThrough())) return;
      const before = this.view.config();
      this.view.show({ config: { ...config, timingScale: before?.timingScale ?? config.timingScale }, qty: qtyAfterModeSwitch(before, config, this.view.qty()), payError: null });
    } catch {
      /* backend unreachable: the next tick tries again */
    } finally {
      this.syncing = false;
    }
  }

  private mayPickUp(): boolean {
    return !this.view.busy() && this.session.maySwitchMode();
  }

  /** Asked again after the config loaded: the customer may have moved on meanwhile. */
  private async letThrough(): Promise<boolean> {
    if (!this.mayPickUp()) return false;
    return !this.session.snapshot || (await this.session.dispatch({ type: 'switch_mode' })).outcome === 'changed';
  }
}
