import React, { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { formatLong, parseKey, toKey } from '../dates';
import { styles } from '../styles';
import CalendarBadge from './CalendarBadge';

type Props = {
  value: string; // YYYY-MM-DD
  onChange: (key: string) => void;
  accent: string;
  label?: string; // if set, shows just this text (e.g. "March 2026 ▾") instead of the badge + date
};

/** Opens the system calendar to pick a date. */
export default function DateField({ value, onChange, accent, label }: Props) {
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
      setOpen(true);
    }
  };

  return (
    <View>
      <Pressable onPress={press} style={label ? undefined : styles.dateBtn} hitSlop={8}>
        {label ? (
          <Text style={styles.monthTitle}>{label}</Text>
        ) : (
          <>
            <CalendarBadge date={date} accent={accent} />
            <Text style={styles.dateText}>{formatLong(date)}</Text>
          </>
        )}
      </Pressable>

      {Platform.OS === 'ios' && (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 }} onPress={() => setOpen(false)}>
            <Pressable style={{ backgroundColor: '#fff', borderRadius: 20, padding: 8 }} onPress={() => {}}>
              <DateTimePicker
                value={date}
                mode="date"
                display="inline"
                accentColor={accent}
                onChange={(_, d) => { if (d) { onChange(toKey(d)); setOpen(false); } }}
              />
              <Pressable onPress={() => setOpen(false)} style={{ alignItems: 'center', padding: 10 }}>
                <Text style={{ color: accent, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}
