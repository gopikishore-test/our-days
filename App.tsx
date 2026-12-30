import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView,
  StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { DEFAULT_SETTINGS, Features, Settings, SpecialDay } from './src/types';
import { loadEvents, loadSettings, saveEvents, saveSettings } from './src/storage';
import {
  MONTHS, daysInMonth, diffDays, formatLong, nextOccurrence, occursOn, parseKey,
  startOfToday, toKey, yearsSince,
} from './src/dates';
import { rescheduleAll } from './src/notifications';
import { fetchOriginal, mergeEvents, syncWithGitHub } from './src/sync';
import { deletePhoto, putPhoto } from './src/photoStore';

const EMOJIS = ['❤️', '💍', '🎂', '🌹', '✈️', '🥂', '🏡', '🎶', '📸', '🌙', '🎉', '💌'];
const ACCENTS = ['#E85D75', '#9B5DE5', '#F4845F', '#3FA7A0', '#4C6EF5', '#D6336C'];
const FEATURE_LABELS: Record<keyof Features, [string, string]> = {
  countdown: ['Countdown', 'Big countdown to your next special day on Home'],
  daysTogether: ['Days together', 'Show how long you have been together'],
  repeatYearly: ['Yearly repeat', 'Anniversaries & birthdays come back every year'],
  reminders: [
    'Reminders',
    Platform.OS === 'web' ? 'Not available in the browser version (needs the phone app)' : 'Notifications before and on the day',
  ],
  photosNotes: ['Photos & notes', 'Attach a memory or love note to a day'],
};

type Tab = 'home' | 'calendar' | 'settings';

const notify = (msg: string) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert(msg));

export default function App() {
  const [events, setEvents] = useState<SpecialDay[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [editing, setEditing] = useState<SpecialDay | null>(null);
  const [syncStatus, setSyncStatus] = useState('');
  const latest = useRef({ events, settings });
  latest.current = { events, settings };
  const syncing = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncNow = useCallback(async () => {
    const { events: ev, settings: st } = latest.current;
    if (!st.github.repo.trim() || !st.github.token.trim()) return;
    if (syncing.current) { again.current = true; return; }
    syncing.current = true;
    setSyncStatus('Syncing…');
    try {
      const res = await syncWithGitHub(ev, { ...st, github: { repo: st.github.repo.trim(), token: st.github.token.trim() } });
      setEvents((cur) => mergeEvents(cur, res.events));
      if (res.shared.sharedUpdatedAt > latest.current.settings.sharedUpdatedAt) {
        setSettings((s) => ({ ...s, ...res.shared }));
      }
      setSyncStatus(`Synced ${new Date().toLocaleTimeString()}`);
    } catch (e: any) {
      setSyncStatus(`Sync failed: ${e?.message ?? e}`);
    } finally {
      syncing.current = false;
      if (again.current) { again.current = false; syncNow(); }
    }
  }, []);

  const syncSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(syncNow, 1500);
  }, [syncNow]);

  useEffect(() => {
    (async () => {
      const [e, s] = await Promise.all([loadEvents(), loadSettings()]);
      setEvents(e);
      setSettings(s);
      setReady(true);
    })();
  }, []);

  // pull the other phone's changes when the app starts, and whenever it comes back to the foreground
  useEffect(() => {
    if (!ready) return;
    syncNow();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && syncNow());
    return () => sub.remove();
  }, [ready, syncNow]);

  const visible = useMemo(() => events.filter((e) => !e.deleted), [events]);

  // persist + (re)schedule reminders whenever anything changes
  useEffect(() => {
    if (!ready) return;
    saveEvents(events);
    saveSettings(settings);
    rescheduleAll(visible, settings).catch(() => {});
  }, [events, settings, ready, visible]);

  const accent = settings.accent;

  const upsert = useCallback((ev: SpecialDay) => {
    const stamped = { ...ev, updatedAt: Date.now() };
    setEvents((cur) => (cur.some((x) => x.id === ev.id) ? cur.map((x) => (x.id === ev.id ? stamped : x)) : [...cur, stamped]));
    setEditing(null);
    syncSoon();
  }, [syncSoon]);

  const remove = useCallback((id: string) => {
    setEvents((cur) =>
      cur.map((x) => (x.id === id ? { ...x, deleted: true, photoUri: undefined, updatedAt: Date.now() } : x)),
    );
    setEditing(null);
    syncSoon();
  }, [syncSoon]);

  const newEvent = (date: string): SpecialDay => ({
    id: String(Date.now()),
    title: '',
    date,
    emoji: '❤️',
    note: '',
    repeatYearly: true,
    remind: true,
    remindDaysBefore: 1,
    updatedAt: Date.now(),
  });

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#FFF7F8' }} />;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        {tab === 'home' && (
          <Home events={visible} settings={settings} onOpen={setEditing} onAdd={() => setEditing(newEvent(toKey(startOfToday())))} />
        )}
        {tab === 'calendar' && (
          <CalendarScreen events={visible} settings={settings} onOpen={setEditing} onAdd={(d) => setEditing(newEvent(d))} />
        )}
        {tab === 'settings' && (
          <SettingsScreen
            settings={settings}
            onChange={setSettings}
            onSharedChange={(s) => { setSettings({ ...s, sharedUpdatedAt: Date.now() }); syncSoon(); }}
            status={syncStatus}
            onSync={syncNow}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        {(['home', 'calendar', 'settings'] as Tab[]).map((t) => (
          <Pressable key={t} style={styles.tabBtn} onPress={() => setTab(t)}>
            <Text style={{ fontSize: 22 }}>{t === 'home' ? '💞' : t === 'calendar' ? '🗓️' : '⚙️'}</Text>
            <Text style={[styles.tabLabel, tab === t && { color: accent, fontWeight: '700' }]}>
              {t[0].toUpperCase() + t.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {editing && (
        <EditorModal
          ev={editing}
          isNew={!visible.some((e) => e.id === editing.id)}
          settings={settings}
          onSave={upsert}
          onDelete={remove}
          onClose={() => setEditing(null)}
        />
      )}
    </SafeAreaView>
  );
}

/* ---------------------------------- HOME ---------------------------------- */

function Home({ events, settings, onOpen, onAdd }: {
  events: SpecialDay[]; settings: Settings; onOpen: (e: SpecialDay) => void; onAdd: () => void;
}) {
  const f = settings.features;
  const today = startOfToday();
  const upcoming = useMemo(
    () =>
      events
        .map((ev) => ({ ev, next: nextOccurrence(ev, f.repeatYearly) }))
        .filter((x): x is { ev: SpecialDay; next: Date } => !!x.next)
        .sort((a, b) => a.next.getTime() - b.next.getTime()),
    [events, f.repeatYearly],
  );
  const hero = upcoming[0];
  const together = settings.togetherSince ? diffDays(parseKey(settings.togetherSince), today) : null;
  const names = [settings.yourName, settings.partnerName].filter(Boolean).join(' & ');

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Text style={styles.title}>{names || 'Our Days'} 💕</Text>

      {f.daysTogether && together !== null && together >= 0 && (
        <View style={styles.togetherPill}>
          <Text style={{ color: settings.accent, fontWeight: '700' }}>{together.toLocaleString()} days together</Text>
        </View>
      )}

      {f.countdown && (
        <LinearGradient colors={[settings.accent, '#FFB88C']} style={styles.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          {hero ? (
            <Pressable onPress={() => onOpen(hero.ev)} style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 44 }}>{hero.ev.emoji}</Text>
              <Text style={styles.heroTitle}>{hero.ev.title}</Text>
              {(() => {
                const n = diffDays(today, hero.next);
                return n === 0 ? (
                  <Text style={styles.heroBig}>Today! 🎉</Text>
                ) : (
                  <>
                    <Text style={styles.heroBig}>{n}</Text>
                    <Text style={styles.heroSub}>{n === 1 ? 'day to go' : 'days to go'}</Text>
                  </>
                );
              })()}
              <Text style={styles.heroDate}>{formatLong(hero.next)}</Text>
            </Pressable>
          ) : (
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 44 }}>💌</Text>
              <Text style={styles.heroTitle}>No special days yet</Text>
              <Text style={styles.heroDate}>Add your first one below</Text>
            </View>
          )}
        </LinearGradient>
      )}

      <View style={styles.rowBetween}>
        <Text style={styles.section}>Coming up</Text>
        <Pressable onPress={onAdd} style={[styles.addBtn, { backgroundColor: settings.accent }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>+ Add</Text>
        </Pressable>
      </View>

      {upcoming.length === 0 && <Text style={styles.muted}>Nothing planned. Mark a date that matters ✨</Text>}
      {upcoming.map(({ ev, next }) => (
        <EventRow key={ev.id} ev={ev} next={next} settings={settings} onPress={() => onOpen(ev)} />
      ))}
    </ScrollView>
  );
}

function EventRow({ ev, next, settings, onPress }: { ev: SpecialDay; next: Date; settings: Settings; onPress: () => void }) {
  const n = diffDays(startOfToday(), next);
  const yrs = ev.repeatYearly && settings.features.repeatYearly ? yearsSince(ev, next) : 0;
  return (
    <Pressable style={styles.card} onPress={onPress}>
      {settings.features.photosNotes && ev.photoUri ? (
        <Image source={{ uri: ev.photoUri }} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, { backgroundColor: '#FFE8EC', alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 26 }}>{ev.emoji}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle}>{ev.title}</Text>
        <Text style={styles.muted}>
          {formatLong(next)}{yrs > 0 ? ` · ${yrs} yr${yrs > 1 ? 's' : ''}` : ''}
        </Text>
        {settings.features.photosNotes && !!ev.note && <Text numberOfLines={1} style={styles.note}>“{ev.note}”</Text>}
      </View>
      <Text style={{ color: settings.accent, fontWeight: '700' }}>{n === 0 ? 'Today' : `${n}d`}</Text>
    </Pressable>
  );
}

/* -------------------------------- CALENDAR -------------------------------- */

function CalendarScreen({ events, settings, onOpen, onAdd }: {
  events: SpecialDay[]; settings: Settings; onOpen: (e: SpecialDay) => void; onAdd: (date: string) => void;
}) {
  const today = startOfToday();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState(toKey(today));
  const yearly = settings.features.repeatYearly;

  const shift = (d: number) =>
    setCursor((c) => {
      const t = new Date(c.y, c.m + d, 1);
      return { y: t.getFullYear(), m: t.getMonth() };
    });

  const first = new Date(cursor.y, cursor.m, 1).getDay();
  const total = daysInMonth(cursor.y, cursor.m);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  const onDay = (d: Date) => events.filter((e) => occursOn(e, d, yearly));
  const selDay = parseKey(selected);
  const selEvents = onDay(selDay);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <View style={styles.rowBetween}>
        <Pressable onPress={() => shift(-1)} hitSlop={12}><Text style={styles.chev}>‹</Text></Pressable>
        <Text style={styles.monthTitle}>{MONTHS[cursor.m]} {cursor.y}</Text>
        <Pressable onPress={() => shift(1)} hitSlop={12}><Text style={styles.chev}>›</Text></Pressable>
      </View>

      <View style={styles.weekRow}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text key={i} style={styles.weekDay}>{d}</Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={styles.cell} />;
          const date = new Date(cursor.y, cursor.m, d);
          const key = toKey(date);
          const evs = onDay(date);
          const isSel = key === selected;
          const isToday = key === toKey(today);
          return (
            <Pressable key={i} style={styles.cell} onPress={() => setSelected(key)}>
              <View style={[
                styles.dayCircle,
                isToday && { borderWidth: 1.5, borderColor: settings.accent },
                isSel && { backgroundColor: settings.accent },
              ]}>
                <Text style={[styles.dayText, isSel && { color: '#fff', fontWeight: '700' }]}>{d}</Text>
              </View>
              <Text style={{ fontSize: 9, height: 12 }}>{evs.length ? evs[0].emoji : ''}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.section}>{formatLong(selDay)}</Text>
        <Pressable onPress={() => onAdd(selected)} style={[styles.addBtn, { backgroundColor: settings.accent }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>+ Mark</Text>
        </Pressable>
      </View>
      {selEvents.length === 0 && <Text style={styles.muted}>No special day here yet.</Text>}
      {selEvents.map((ev) => (
        <EventRow key={ev.id} ev={ev} next={selDay} settings={settings} onPress={() => onOpen(ev)} />
      ))}
    </ScrollView>
  );
}

/* --------------------------------- EDITOR --------------------------------- */

function EditorModal({ ev, isNew, settings, onSave, onDelete, onClose }: {
  ev: SpecialDay; isNew: boolean; settings: Settings;
  onSave: (e: SpecialDay) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const f = settings.features;
  const [d, setD] = useState<SpecialDay>(ev);
  const dt = parseKey(d.date);

  const setDate = (y: number, m: number, day: number) => {
    const safe = Math.min(day, daysInMonth(y, m));
    setD({ ...d, date: toKey(new Date(y, m, safe)) });
  };

  const [viewer, setViewer] = useState<{ uri?: string; loading: boolean; error?: string } | null>(null);

  const pickPhoto = async () => {
    // quality 1 + base64 = the file as it was taken, not recompressed
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, base64: true });
    if (res.canceled) return;
    const asset = res.assets[0];
    // small preview for fast lists; the original is kept separately and uploaded untouched
    const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: { width: 1000 } }], {
      compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true,
    });
    if (asset.base64) await putPhoto(`${d.id}_orig`, `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`);
    else await deletePhoto(`${d.id}_orig`);
    setD({ ...d, photoUri: `data:image/jpeg;base64,${small.base64}`, photoRef: undefined, thumbRef: undefined });
  };

  const openOriginal = async () => {
    setViewer({ loading: true });
    try {
      const uri = await fetchOriginal(settings, d);
      setViewer({ uri, loading: false });
    } catch (e: any) {
      setViewer({ loading: false, error: e?.message ?? 'Could not load the original' });
    }
  };

  const save = () => {
    if (!d.title.trim()) return notify('Give this day a name 💕');
    onSave({ ...d, title: d.title.trim() });
  };

  const confirmDelete = () => {
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete "${d.title}"?`)) onDelete(d.id);
      return;
    }
    Alert.alert('Delete this day?', d.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete(d.id) },
    ]);
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#FFF7F8' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View style={styles.rowBetween}>
            <Pressable onPress={onClose}><Text style={styles.muted}>Cancel</Text></Pressable>
            <Text style={styles.cardTitle}>{isNew ? 'New special day' : 'Edit'}</Text>
            <Pressable onPress={save}><Text style={{ color: settings.accent, fontWeight: '700' }}>Save</Text></Pressable>
          </View>

          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            placeholder="First date, anniversary, her birthday…"
            value={d.title}
            onChangeText={(t) => setD({ ...d, title: t })}
          />

          <Text style={styles.label}>Icon</Text>
          <View style={styles.emojiWrap}>
            {EMOJIS.map((e) => (
              <Pressable
                key={e}
                onPress={() => setD({ ...d, emoji: e })}
                style={[styles.emojiBtn, d.emoji === e && { backgroundColor: settings.accent + '33', borderColor: settings.accent }]}
              >
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Date</Text>
          <View style={styles.rowBetween}>
            <Stepper label={String(dt.getDate())} onMinus={() => setDate(dt.getFullYear(), dt.getMonth(), dt.getDate() === 1 ? daysInMonth(dt.getFullYear(), dt.getMonth()) : dt.getDate() - 1)} onPlus={() => setDate(dt.getFullYear(), dt.getMonth(), dt.getDate() >= daysInMonth(dt.getFullYear(), dt.getMonth()) ? 1 : dt.getDate() + 1)} />
            <Stepper label={MONTHS[dt.getMonth()].slice(0, 3)} onMinus={() => setDate(dt.getFullYear(), (dt.getMonth() + 11) % 12, dt.getDate())} onPlus={() => setDate(dt.getFullYear(), (dt.getMonth() + 1) % 12, dt.getDate())} />
            <Stepper label={String(dt.getFullYear())} onMinus={() => setDate(dt.getFullYear() - 1, dt.getMonth(), dt.getDate())} onPlus={() => setDate(dt.getFullYear() + 1, dt.getMonth(), dt.getDate())} />
          </View>

          {f.repeatYearly && (
            <ToggleRow label="Repeats every year" value={d.repeatYearly} accent={settings.accent} onChange={(v) => setD({ ...d, repeatYearly: v })} />
          )}

          {f.reminders && (
            <>
              <ToggleRow label="Remind me" value={d.remind} accent={settings.accent} onChange={(v) => setD({ ...d, remind: v })} />
              {d.remind && (
                <View style={[styles.rowBetween, { marginTop: 4 }]}>
                  <Text style={styles.muted}>Also remind me earlier</Text>
                  <Stepper
                    label={d.remindDaysBefore === 0 ? 'Day of' : `${d.remindDaysBefore}d before`}
                    onMinus={() => setD({ ...d, remindDaysBefore: Math.max(0, d.remindDaysBefore - 1) })}
                    onPlus={() => setD({ ...d, remindDaysBefore: Math.min(30, d.remindDaysBefore + 1) })}
                  />
                </View>
              )}
            </>
          )}

          {f.photosNotes && (
            <>
              <Text style={styles.label}>Note</Text>
              <TextInput
                style={[styles.input, { height: 100, textAlignVertical: 'top' }]}
                multiline
                placeholder="Write a little memory or love note…"
                value={d.note}
                onChangeText={(t) => setD({ ...d, note: t })}
              />
              <Text style={styles.label}>Photo</Text>
              {d.photoUri ? (
                <View>
                  <Pressable onPress={openOriginal}>
                    <Image source={{ uri: d.photoUri }} style={styles.photo} />
                    <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>Tap to view the original</Text>
                  </Pressable>
                  <Pressable onPress={() => { deletePhoto(`${d.id}_orig`); setD({ ...d, photoUri: undefined, photoRef: undefined, thumbRef: undefined }); }}>
                    <Text style={[styles.muted, { textAlign: 'center', marginTop: 8 }]}>Remove photo</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={pickPhoto} style={styles.photoBtn}>
                  <Text style={{ color: settings.accent, fontWeight: '600' }}>📷 Add a photo</Text>
                </Pressable>
              )}
            </>
          )}

          {!isNew && (
            <Pressable onPress={confirmDelete} style={{ marginTop: 32, alignItems: 'center' }}>
              <Text style={{ color: '#D92D20', fontWeight: '600' }}>Delete this day</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {viewer && (
        <Modal animationType="fade" onRequestClose={() => setViewer(null)}>
          <Pressable style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }} onPress={() => setViewer(null)}>
            {viewer.loading && <Text style={{ color: '#fff', textAlign: 'center' }}>Loading original…</Text>}
            {!!viewer.error && <Text style={{ color: '#fff', textAlign: 'center', padding: 20 }}>{viewer.error}</Text>}
            {!!viewer.uri && <Image source={{ uri: viewer.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />}
            <Text style={{ color: '#aaa', textAlign: 'center', position: 'absolute', bottom: 40, width: '100%' }}>Tap to close</Text>
          </Pressable>
        </Modal>
      )}
    </Modal>
  );
}

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.stepper}>
      <Pressable onPress={onMinus} hitSlop={8}><Text style={styles.stepBtn}>−</Text></Pressable>
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable onPress={onPlus} hitSlop={8}><Text style={styles.stepBtn}>+</Text></Pressable>
    </View>
  );
}

function ToggleRow({ label, value, onChange, accent, sub }: { label: string; value: boolean; onChange: (v: boolean) => void; accent: string; sub?: string }) {
  return (
    <View style={[styles.rowBetween, { marginTop: 14 }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={styles.cardTitle}>{label}</Text>
        {!!sub && <Text style={styles.muted}>{sub}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: accent }} />
    </View>
  );
}

/* -------------------------------- SETTINGS -------------------------------- */

function SettingsScreen({ settings, onChange, onSharedChange, status, onSync }: {
  settings: Settings; onChange: (s: Settings) => void; onSharedChange: (s: Settings) => void; status: string; onSync: () => void;
}) {
  const st = parseKey(settings.togetherSince || toKey(startOfToday()));
  const setSince = (y: number, m: number, d: number) =>
    onSharedChange({ ...settings, togetherSince: toKey(new Date(y, m, Math.min(d, daysInMonth(y, m)))) });

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Make it yours</Text>

      <Text style={styles.label}>Names</Text>
      <TextInput style={styles.input} placeholder="Your name" value={settings.yourName} onChangeText={(t) => onSharedChange({ ...settings, yourName: t })} />
      <TextInput style={[styles.input, { marginTop: 8 }]} placeholder="Their name" value={settings.partnerName} onChangeText={(t) => onSharedChange({ ...settings, partnerName: t })} />

      <Text style={styles.label}>Together since</Text>
      {settings.togetherSince ? (
        <>
          <View style={styles.rowBetween}>
            <Stepper label={String(st.getDate())} onMinus={() => setSince(st.getFullYear(), st.getMonth(), st.getDate() === 1 ? 31 : st.getDate() - 1)} onPlus={() => setSince(st.getFullYear(), st.getMonth(), st.getDate() >= daysInMonth(st.getFullYear(), st.getMonth()) ? 1 : st.getDate() + 1)} />
            <Stepper label={MONTHS[st.getMonth()].slice(0, 3)} onMinus={() => setSince(st.getFullYear(), (st.getMonth() + 11) % 12, st.getDate())} onPlus={() => setSince(st.getFullYear(), (st.getMonth() + 1) % 12, st.getDate())} />
            <Stepper label={String(st.getFullYear())} onMinus={() => setSince(st.getFullYear() - 1, st.getMonth(), st.getDate())} onPlus={() => setSince(st.getFullYear() + 1, st.getMonth(), st.getDate())} />
          </View>
          <Pressable onPress={() => onSharedChange({ ...settings, togetherSince: '' })}>
            <Text style={[styles.muted, { marginTop: 8 }]}>Clear</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={() => onSharedChange({ ...settings, togetherSince: toKey(startOfToday()) })} style={styles.photoBtn}>
          <Text style={{ color: settings.accent, fontWeight: '600' }}>Set the date</Text>
        </Pressable>
      )}

      <Text style={styles.label}>Colour</Text>
      <View style={styles.emojiWrap}>
        {ACCENTS.map((c) => (
          <Pressable key={c} onPress={() => onChange({ ...settings, accent: c })}
            style={[styles.swatch, { backgroundColor: c }, settings.accent === c && { borderWidth: 3, borderColor: '#2B2B2B' }]} />
        ))}
      </View>

      <Text style={styles.label}>Features</Text>
      {(Object.keys(FEATURE_LABELS) as (keyof Features)[]).map((k) => (
        <ToggleRow
          key={k}
          label={FEATURE_LABELS[k][0]}
          sub={FEATURE_LABELS[k][1]}
          value={settings.features[k]}
          accent={settings.accent}
          onChange={(v) => onChange({ ...settings, features: { ...settings.features, [k]: v } })}
        />
      ))}
      <Text style={styles.label}>Sync with GitHub</Text>
      <Text style={styles.muted}>
        Use a private repo for your data. Create a fine-grained token limited to that repo with Contents: read and write.
        Enter the same details on both phones.
      </Text>
      <TextInput
        style={[styles.input, { marginTop: 10 }]}
        placeholder="owner/our-days-data"
        autoCapitalize="none"
        autoCorrect={false}
        value={settings.github.repo}
        onChangeText={(t) => onChange({ ...settings, github: { ...settings.github, repo: t } })}
      />
      <TextInput
        style={[styles.input, { marginTop: 8 }]}
        placeholder="Access token (github_pat_…)"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        value={settings.github.token}
        onChangeText={(t) => onChange({ ...settings, github: { ...settings.github, token: t } })}
      />
      <Pressable onPress={onSync} style={[styles.addBtn, { backgroundColor: settings.accent, alignSelf: 'flex-start', marginTop: 10 }]}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>Sync now</Text>
      </Pressable>
      {!!status && <Text style={[styles.muted, { marginTop: 8 }]}>{status}</Text>}

      <Text style={[styles.muted, { marginTop: 20 }]}>
        Turning a feature off only hides it. Your saved days, notes and photos are kept.
      </Text>
    </ScrollView>
  );
}

/* --------------------------------- STYLES --------------------------------- */

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFF7F8' },
  title: { fontSize: 28, fontWeight: '800', color: '#2B2B2B', marginBottom: 12 },
  section: { fontSize: 18, fontWeight: '700', color: '#2B2B2B' },
  muted: { color: '#8A8A8A', fontSize: 13 },
  note: { color: '#B0455A', fontStyle: 'italic', fontSize: 13, marginTop: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 10 },
  togetherPill: { alignSelf: 'flex-start', backgroundColor: '#FFE8EC', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, marginBottom: 16 },
  hero: { borderRadius: 28, padding: 28, marginBottom: 20, minHeight: 220, justifyContent: 'center' },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '700', marginTop: 6 },
  heroBig: { color: '#fff', fontSize: 72, fontWeight: '800', lineHeight: 80 },
  heroSub: { color: '#fff', fontSize: 16, opacity: 0.9 },
  heroDate: { color: '#fff', opacity: 0.85, marginTop: 8 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 12, marginTop: 10, shadowColor: '#E85D75', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#2B2B2B' },
  thumb: { width: 52, height: 52, borderRadius: 14 },
  tabBar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEDDE0', backgroundColor: '#fff', paddingBottom: 4 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabLabel: { fontSize: 11, color: '#8A8A8A', marginTop: 2 },
  chev: { fontSize: 34, color: '#2B2B2B', paddingHorizontal: 10 },
  monthTitle: { fontSize: 20, fontWeight: '700', color: '#2B2B2B' },
  weekRow: { flexDirection: 'row' },
  weekDay: { flex: 1, textAlign: 'center', color: '#8A8A8A', fontSize: 12, marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, color: '#2B2B2B' },
  label: { fontSize: 13, fontWeight: '700', color: '#8A8A8A', marginTop: 22, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: '#fff', borderRadius: 14, padding: 14, fontSize: 16, borderWidth: 1, borderColor: '#F1DDE1' },
  emojiWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  emojiBtn: { width: 46, height: 46, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  swatch: { width: 40, height: 40, borderRadius: 20 },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 6, borderWidth: 1, borderColor: '#F1DDE1' },
  stepBtn: { fontSize: 22, paddingHorizontal: 10, paddingVertical: 6, color: '#E85D75' },
  stepLabel: { minWidth: 56, textAlign: 'center', fontSize: 15, fontWeight: '600', color: '#2B2B2B' },
  photo: { width: '100%', height: 200, borderRadius: 18 },
  photoBtn: { backgroundColor: '#fff', borderRadius: 14, padding: 16, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#E85D75' },
});
