import React, { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { formatLong, parseKey, toKey } from '../dates';
import { styles } from '../styles';

type Props = { value: string; onChange: (key: string) => void; accent: string; iconOnly?: boolean };

/** Calendar-style date picker (native: system calendar on iOS/Android). */
export default function DateField({ value, onChange, accent, iconOnly }: Props) {
  const [open, setOpen] = useState(false);
  const date = parseKey(value);

  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'date',
        onChange: (e, d) => { if (e.type === 'set' && d) onChange(toKey(d)); },
      });
    } else {
      setOpen((o) => !o);
    }
  };

  return (
    <View>
      <Pressable onPress={press} style={iconOnly ? { padding: 6 } : styles.dateBtn} hitSlop={8}>
        <Text style={{ fontSize: iconOnly ? 24 : 20 }}>📅</Text>
        {!iconOnly && <Text style={styles.dateText}>{formatLong(date)}</Text>}
      </Pressable>
      {open && Platform.OS === 'ios' && (
        <View style={{ backgroundColor: '#fff', borderRadius: 16, marginTop: 8, padding: 4 }}>
          <DateTimePicker
            value={date}
            mode="date"
            display="inline"
            accentColor={accent}
            onChange={(_, d) => { if (d) onChange(toKey(d)); }}
          />
          <Pressable onPress={() => setOpen(false)} style={{ alignItems: 'center', padding: 10 }}>
            <Text style={{ color: accent, fontWeight: '700' }}>Done</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
