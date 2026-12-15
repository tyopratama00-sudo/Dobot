export function isFreeMode(config: { freeMode?: boolean; pricing: { firstPrint: number } } | null | undefined) {
  return config?.freeMode === true;
}

type Mode = { freeMode?: boolean; freeDigitalOnly?: boolean; registrationScreen?: boolean };

export function modeChanged(current: Mode | null | undefined, next: Mode) {
  return (
    (current?.freeMode === true) !== (next.freeMode === true) ||
    (current?.freeDigitalOnly === true) !== (next.freeDigitalOnly === true) ||
    (current?.registrationScreen === true) !== (next.registrationScreen === true)
  );
}

export function qtyAfterModeSwitch(current: Mode | null | undefined, next: Mode, qty: number) {
  if (next.freeMode === true) return next.freeDigitalOnly === true ? 0 : 1;
  return current?.freeMode === true ? 1 : qty;
}
