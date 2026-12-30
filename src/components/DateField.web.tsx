import React, { createElement } from 'react';
import { Text, View } from 'react-native';
import { formatLong, parseKey } from '../dates';
import { styles } from '../styles';

type Props = { value: string; onChange: (key: string) => void; accent: string; iconOnly?: boolean };

/**
 * Web: a styled button with the browser's own calendar popup (an invisible <input type="date"> sits on top,
 * so tapping anywhere opens the native calendar on iPhone, Android and desktop).
 */
export default function DateField({ value, onChange, iconOnly }: Props) {
  const input = createElement('input' as any, {
    type: 'date',
    value,
    onChange: (e: any) => { if (e.target.value) onChange(e.target.value); },
    onClick: (e: any) => { try { e.currentTarget.showPicker?.(); } catch {} },
    style: {
      position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
      opacity: 0, cursor: 'pointer', border: 0, padding: 0, margin: 0, fontSize: 16,
    },
  });
  return (
    <View style={[iconOnly ? { padding: 6 } : styles.dateBtn, { position: 'relative' }]}>
      <Text style={{ fontSize: iconOnly ? 24 : 20 }}>📅</Text>
      {!iconOnly && <Text style={styles.dateText}>{formatLong(parseKey(value))}</Text>}
      {input}
    </View>
  );
}
