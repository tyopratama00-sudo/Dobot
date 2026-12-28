import { expect, test } from 'vitest';
import { isFreeMode, modeChanged, qtyAfterModeSwitch } from './payment-mode';

test('uses explicit admin mode instead of inferring free mode from zero price', () => {
  expect(isFreeMode({ freeMode: false, pricing: { firstPrint: 0 } })).toBe(false);
  expect(isFreeMode({ freeMode: true, pricing: { firstPrint: 30000 } })).toBe(true);
  expect(isFreeMode({ pricing: { firstPrint: 0 } })).toBe(false);
});

test('mode changes on free mode or digital-only, and a missing flag means off', () => {
  expect(modeChanged({ freeMode: false }, { freeMode: true })).toBe(true);
  expect(modeChanged({ freeMode: true }, { freeMode: true, freeDigitalOnly: true })).toBe(true);
  expect(modeChanged({ freeMode: false, freeDigitalOnly: false }, {})).toBe(false);
});

test('print quantity follows the new mode', () => {
  expect(qtyAfterModeSwitch({ freeMode: false }, { freeMode: true }, 5)).toBe(1);
  expect(qtyAfterModeSwitch({ freeMode: false }, { freeMode: true, freeDigitalOnly: true }, 5)).toBe(0);
  expect(qtyAfterModeSwitch({ freeMode: true, freeDigitalOnly: true }, { freeMode: false }, 0)).toBe(1);
  expect(qtyAfterModeSwitch({ freeMode: false }, { freeMode: false }, 3)).toBe(3);
});

test('turning registration on or off counts as a change the booth must pick up', () => {
  expect(modeChanged({ freeMode: true, registrationScreen: false }, { freeMode: true, registrationScreen: true })).toBe(true);
  expect(modeChanged({ freeMode: true, registrationScreen: true }, { freeMode: true, registrationScreen: true })).toBe(false);
  expect(modeChanged({ freeMode: false }, { freeMode: false, registrationScreen: false })).toBe(false);
});
