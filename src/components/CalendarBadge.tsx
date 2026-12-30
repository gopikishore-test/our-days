import React from 'react';
import { Text, View } from 'react-native';
import { MONTHS } from '../dates';

/** A little calendar page showing the chosen month and day (so the icon matches the selected date). */
export default function CalendarBadge({ date, accent }: { date: Date; accent: string }) {
  return (
    <View style={{ width: 40, height: 44, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: '#F1DDE1', backgroundColor: '#fff' }}>
      <View style={{ backgroundColor: accent, alignItems: 'center', paddingVertical: 1 }}>
        <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 }}>
          {MONTHS[date.getMonth()].slice(0, 3).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: '#2B2B2B' }}>{date.getDate()}</Text>
      </View>
    </View>
  );
}
