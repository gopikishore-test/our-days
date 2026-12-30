import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { styles } from '../styles';
import { PhotoItem } from '../recap/build';
import { SpecialDay } from '../types';

export { photosForPeriod } from '../recap/build';
export type { PhotoItem } from '../recap/build';

const MAX = 5;

/** A collage card: one big photo plus up to four smaller ones. */
export default function PhotoCard({ title, items, accent, onOpen, onRecap }: {
  title: string; items: PhotoItem[]; accent: string; onOpen: (e: SpecialDay) => void; onRecap?: () => void;
}) {
  if (items.length === 0) return null;
  const shown = items.slice(0, MAX);
  const more = items.length - shown.length;
  const days = new Set(items.map((i) => i.ev.id)).size;
  const [big, ...rest] = shown;

  const tile = (it: PhotoItem, key: string, extra?: number) => (
    <Pressable key={key} style={{ flex: 1 }} onPress={() => onOpen(it.ev)}>
      <Image source={{ uri: it.uri }} style={{ flex: 1, borderRadius: 12, backgroundColor: '#FFE8EC' }} resizeMode="cover" />
      {!!extra && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>+{extra}</Text>
        </View>
      )}
    </Pressable>
  );

  return (
    <View style={styles.photoCard}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
        <Text style={styles.section}>📸 {title}</Text>
        <Text style={{ color: accent, fontWeight: '700', fontSize: 12 }}>
          {items.length} photo{items.length > 1 ? 's' : ''} · {days} day{days > 1 ? 's' : ''}
        </Text>
      </View>

      {rest.length === 0 ? (
        <View style={{ height: 220 }}>{tile(big, big.uri.slice(-20))}</View>
      ) : (
        <View style={{ flexDirection: 'row', height: 230, gap: 6 }}>
          <View style={{ flex: 3 }}>{tile(big, 'big')}</View>
          <View style={{ flex: 2, gap: 6 }}>
            {[rest.slice(0, 2), rest.slice(2, 4)].filter((r) => r.length).map((row, ri) => (
              <View key={ri} style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
                {row.map((it, ci) => tile(it, `${ri}-${ci}`, ri === 1 && ci === row.length - 1 && more > 0 ? more : undefined))}
              </View>
            ))}
          </View>
        </View>
      )}
      {onRecap && (
        <Pressable onPress={onRecap} style={{ marginTop: 12, alignItems: 'center', paddingVertical: 11, borderRadius: 14, backgroundColor: accent }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>✨ Make a recap image</Text>
        </Pressable>
      )}
    </View>
  );
}
