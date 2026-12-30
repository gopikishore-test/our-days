import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { biometricUnlock, hashPin } from '../lock';
import { Settings } from '../types';
import { styles } from '../styles';
import PinPad from './PinPad';

/** Full-screen cover shown until the right PIN (or Face ID / fingerprint) is given. */
export default function LockScreen({ settings, onUnlock }: { settings: Settings; onUnlock: () => void }) {
  const { salt, hash, biometrics } = settings.lock;
  const [error, setError] = useState('');
  const [reset, setReset] = useState(0);
  const fails = useRef(0);
  const blockedUntil = useRef(0);

  const tryBiometric = async () => {
    if (await biometricUnlock()) onUnlock();
  };

  useEffect(() => {
    if (biometrics) tryBiometric();
  }, []);

  const check = async (pin: string) => {
    const wait = blockedUntil.current - Date.now();
    if (wait > 0) {
      setError(`Too many tries. Wait ${Math.ceil(wait / 1000)}s`);
      return setReset((r) => r + 1);
    }
    if ((await hashPin(pin, salt)) === hash) {
      fails.current = 0;
      return onUnlock();
    }
    fails.current += 1;
    if (fails.current >= 5) {
      blockedUntil.current = Date.now() + 30000;
      fails.current = 0;
      setError('Too many tries. Wait 30s');
    } else {
      setError('Wrong PIN');
    }
    setReset((r) => r + 1);
  };

  return (
    <View style={styles.lock}>
      <PinPad
        title="Our Days"
        subtitle="Enter your PIN"
        error={error}
        accent={settings.accent}
        resetKey={reset}
        onComplete={check}
        onBiometric={biometrics ? tryBiometric : undefined}
      />
    </View>
  );
}
