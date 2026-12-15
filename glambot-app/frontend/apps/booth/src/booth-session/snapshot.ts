import type { GalleryDTO, PaymentDTO, PhotoDTO, PrintDTO, RegistrationDTO, SessionPlan, SlotDTO } from '@photobooth/shared';

import type { BoothStep } from './steps';

/** The booth's visit: its Langkah and everything the screens show. Saved in `pb.glambot`. */
export interface SessionSnapshot {
  id: string;
  code: string;
  status: BoothStep;
  quantity: number;
  amount: number;
  templateId: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
  plan: SessionPlan;
  payment: PaymentDTO | null;
  photos: PhotoDTO[];
  slots: SlotDTO[];
  retakenAngles: number[];
  /** Capture cursor (0-based angle / shot) while in the capture phase. */
  capture: { angle: number | null; shot: number | null; retakeAngle: number | null };
  print: PrintDTO | null;
  gallery: GalleryDTO | null;
  /**
   * Registrasi typed before the package. Kept on the booth until the session is paid, then saved
   * on the paid backend session; absent/null = none (switch off).
   */
  registration?: RegistrationDTO | null;
  /**
   * Customer message of an effect that failed after the Langkah moved (e.g. the robot stayed
   * unavailable on a retake). Dropped by the next Langkah change; absent/null = none.
   */
  notice?: string | null;
  version: number;
  updatedAt: string;
}

/** Response of session creation: includes the per-session secret used for subsequent calls. */
export interface SessionCreated {
  session: SessionSnapshot;
  token: string;
}
