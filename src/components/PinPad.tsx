import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { styles } from '../styles';

type Props = {
  title: string;
  subtitle?: string;
  error?: string;
  accent: string;
  onComplete: (pin: string) => void;
  onBiometric?: () => void;
  onCancel?: () => void;
  resetKey?: number; // change to clear the dots (e.g. after a wrong PIN)
};

const KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['bio', '0', 'del']];

export default function PinPad({ title, subtitle, error, accent, onComplete, onBiometric, onCancel, resetKey }: Props) {
  const [pin, setPin] = useState('');
  useEffect(() => setPin(''), [resetKey]);

  const press = (k: string) => {
    if (k === 'del') return setPin((p) => p.slice(0, -1));
    if (k === 'bio') return onBiometric?.();
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) setTimeout(() => { onComplete(next); setPin(''); }, 120);
  };

  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 40 }}>💕</Text>
      <Text style={[styles.title, { marginTop: 8, marginBottom: 4 }]}>{title}</Text>
      {!!subtitle && <Text style={styles.muted}>{subtitle}</Text>}
      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dot, { borderColor: accent }, i < pin.length && { backgroundColor: accent }]} />
        ))}
      </View>
      <Text style={{ color: '#D92D20', height: 20, marginBottom: 10 }}>{error ?? ''}</Text>
      {KEYS.map((row, r) => (
        <View key={r} style={styles.padRow}>
          {row.map((k) =>
            k === 'bio' && !onBiometric ? (
              <View key={k} style={{ width: 74 }} />
            ) : (
              <Pressable key={k} onPress={() => press(k)} style={k === 'bio' || k === 'del' ? { width: 74, height: 74, alignItems: 'center', justifyContent: 'center' } : styles.padKey}>
                <Text style={k === 'bio' || k === 'del' ? { fontSize: 26 } : styles.padText}>
                  {k === 'del' ? '⌫' : k === 'bio' ? '🔓' : k}
                </Text>
              </Pressable>
            ),
          )}
        </View>
      ))}
      {onCancel && (
        <Pressable onPress={onCancel} style={{ marginTop: 10 }}>
          <Text style={styles.muted}>Cancel</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Ask for a new PIN twice. Calls onDone(pin) when both entries match. */
export function PinSetupModal({ accent, onDone, onCancel }: { accent: string; onDone: (pin: string) => void; onCancel: () => void }) {
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reset, setReset] = useState(0);

  return (
    <Modal animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: '#FFF7F8', alignItems: 'center', justifyContent: 'center' }}>
        <PinPad
          title={first === null ? 'Choose a 4-digit PIN' : 'Enter it again'}
          error={error}
          accent={accent}
          resetKey={reset}
          onCancel={onCancel}
          onComplete={(pin) => {
            if (first === null) { setFirst(pin); setError(''); setReset((r) => r + 1); return; }
            if (pin === first) return onDone(pin);
            setFirst(null); setError("PINs didn't match, try again"); setReset((r) => r + 1);
          }}
        />
      </View>
    </Modal>
  );
}
