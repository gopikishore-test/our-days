import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { newId } from '../photos';
import { styles } from '../styles';
import { Idea, Settings } from '../types';

type Props = { ideas: Idea[]; settings: Settings; onChange: (next: Idea[]) => void };

export default function IdeasScreen({ ideas, settings, onChange }: Props) {
  const accent = settings.accent;
  const [kind, setKind] = useState<'bucket' | 'date'>('bucket');
  const [text, setText] = useState('');
  const [pick, setPick] = useState<Idea | null>(null);

  const list = useMemo(
    () =>
      ideas
        .filter((i) => !i.deleted && i.kind === kind)
        .sort((a, b) => Number(a.done) - Number(b.done) || a.updatedAt - b.updatedAt),
    [ideas, kind],
  );
  const doneCount = list.filter((i) => i.done).length;

  const patch = (id: string, p: Partial<Idea>) =>
    onChange(ideas.map((i) => (i.id === id ? { ...i, ...p, updatedAt: Date.now() } : i)));

  const add = () => {
    const t = text.trim();
    if (!t) return;
    const by = settings.yourName.trim();
    onChange([...ideas, { id: newId(), text: t, kind, done: false, updatedAt: Date.now(), ...(by ? { by } : {}) }]);
    setText('');
  };

  const surprise = () => {
    const open = list.filter((i) => !i.done);
    setPick(open.length ? open[Math.floor(Math.random() * open.length)] : null);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Our list ✨</Text>

      <View style={styles.segment}>
        {([['bucket', '🌍 Bucket list'], ['date', '✅ Todo list']] as const).map(([k, label]) => (
          <Pressable key={k} onPress={() => { setKind(k); setPick(null); }} style={[styles.segBtn, kind === k && { backgroundColor: '#fff' }]}>
            <Text style={{ fontWeight: kind === k ? '700' : '500', color: kind === k ? accent : '#8A8A8A' }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder={kind === 'bucket' ? 'See the northern lights…' : 'Book the anniversary dinner…'}
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          returnKeyType="done"
        />
        <Pressable onPress={add} style={[styles.addBtn, { backgroundColor: accent, justifyContent: 'center' }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Add</Text>
        </Pressable>
      </View>

      {kind === 'date' && (
        <Pressable onPress={surprise} style={[styles.photoBtn, { marginTop: 12 }]}>
          <Text style={{ color: accent, fontWeight: '700' }}>🎲 Pick one for us</Text>
        </Pressable>
      )}
      {pick && (
        <View style={[styles.card, { borderWidth: 2, borderColor: accent }]}>
          <Text style={{ fontSize: 28 }}>🎉</Text>
          <Text style={[styles.cardTitle, { flex: 1 }]}>{pick.text}</Text>
        </View>
      )}
      {kind === 'date' && !pick && list.length > 0 && doneCount === list.length && (
        <Text style={[styles.muted, { marginTop: 10 }]}>Everything's done! Add something new 💕</Text>
      )}

      <Text style={[styles.muted, { marginTop: 16 }]}>
        {list.length === 0 ? 'Nothing here yet. Add your first one above.' : `${doneCount} of ${list.length} done`}
      </Text>

      {list.map((i) => (
        <View key={i.id} style={styles.card}>
          <Pressable onPress={() => patch(i.id, { done: !i.done })} hitSlop={8}>
            <View style={[styles.check, { borderColor: accent }, i.done && { backgroundColor: accent }]}>
              {i.done && <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text>}
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, i.done && { textDecorationLine: 'line-through', color: '#B5B5B5' }]}>{i.text}</Text>
            {!!i.by && <Text style={styles.by}>Added by {i.by}</Text>}
          </View>
          <Pressable onPress={() => patch(i.id, { deleted: true })} hitSlop={8}>
            <Text style={{ color: '#B5B5B5', fontSize: 18 }}>✕</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}
