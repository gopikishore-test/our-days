import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';

/** Set true while we deliberately leave the app (e.g. photo picker, Face ID prompt) so it doesn't re-lock. */
export const lockGuard = { suspended: false };

export const newSalt = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export const hashPin = (pin: string, salt: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);

export async function biometricsAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const LA = require('expo-local-authentication');
    return (await LA.hasHardwareAsync()) && (await LA.isEnrolledAsync());
  } catch {
    return false;
  }
}

export async function biometricUnlock(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  lockGuard.suspended = true;
  try {
    const LA = require('expo-local-authentication');
    const r = await LA.authenticateAsync({ promptMessage: 'Unlock Our Days', cancelLabel: 'Use PIN' });
    return !!r.success;
  } catch {
    return false;
  } finally {
    setTimeout(() => { lockGuard.suspended = false; }, 1000);
  }
}
