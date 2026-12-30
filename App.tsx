import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView,
  StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { DEFAULT_SETTINGS, Features, Idea, Photo, Settings, SpecialDay } from './src/types';
import { loadEvents, loadIdeas, loadSettings, saveEvents, saveIdeas, saveSettings } from './src/storage';
import {
  MONTHS, daysInMonth, diffDays, eventsInYear, formatLong, nextOccurrence, occursOn, parseKey,
  startOfToday, toKey, yearsSince,
} from './src/dates';
import { rescheduleAll } from './src/notifications';
import { fetchOriginal, mergeById, mergeEvents, syncWithGitHub } from './src/sync';
import { discardPhotos, pickPhotos } from './src/photos';
import { biometricsAvailable, hashPin, lockGuard, newSalt } from './src/lock';
import { styles } from './src/styles';
import * as Clipboard from 'expo-clipboard';
import { firstEmoji } from './src/emoji';
import PhotoCard, { photosForPeriod } from './src/components/PhotoCard';
import RecapModal from './src/components/RecapModal';
import { RecapInput, buildRecap } from './src/recap/build';
import DateField from './src/components/DateField';
import IdeasScreen from './src/components/IdeasScreen';
import LockScreen from './src/components/LockScreen';
import { PinSetupModal } from './src/components/PinPad';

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
  photosNotes: ['Photos & notes', 'Attach photos and a love note to a day'],
  memories: ['On this day', 'Memories from this date in past years, on Home'],
  ideas: ['Our list', 'Shared bucket list and to-do list'],
  recap: ['Recap image / video', 'Make a shareable picture (and later a video) of a month or year'],
};

type Tab = 'home' | 'calendar' | 'ideas' | 'settings';

const notify = (msg: string) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert(msg));

export default function App() {
  const [events, setEvents] = useState<SpecialDay[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [locked, setLocked] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [editing, setEditing] = useState<SpecialDay | null>(null);
  const [syncStatus, setSyncStatus] = useState('');
  const latest = useRef({ events, ideas, settings });
  latest.current = { events, ideas, settings };
  const syncing = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncNow = useCallback(async () => {
    const { events: ev, ideas: id, settings: st } = latest.current;
    if (!st.github.repo.trim() || !st.github.token.trim()) return;
    if (syncing.current) { again.current = true; return; }
    syncing.current = true;
    setSyncStatus('Syncing…');
    try {
      const res = await syncWithGitHub(ev, id, { ...st, github: { repo: st.github.repo.trim(), token: st.github.token.trim() } });
      setEvents((cur) => mergeEvents(cur, res.events));
      setIdeas((cur) => mergeById(cur, res.ideas));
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
      const [e, i, s] = await Promise.all([loadEvents(), loadIdeas(), loadSettings()]);
      setEvents(e);
      setIdeas(i);
      setSettings(s);
      setLocked(s.lock.enabled);
      setReady(true);
    })();
  }, []);

  // pull the other phone's changes when the app starts, and whenever it comes back to the foreground
  useEffect(() => {
    if (!ready) return;
    syncNow();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') syncNow();
      // re-lock whenever the app goes to the background (but not while picking a photo / Face ID)
      if (st === 'background' && latest.current.settings.lock.enabled && !lockGuard.suspended) setLocked(true);
    });
    return () => sub.remove();
  }, [ready, syncNow]);

  const visible = useMemo(() => events.filter((e) => !e.deleted), [events]);

  // persist + (re)schedule reminders whenever anything changes
  useEffect(() => {
    if (!ready) return;
    saveEvents(events);
    saveIdeas(ideas);
    saveSettings(settings);
    rescheduleAll(visible, settings).catch(() => {});
  }, [events, ideas, settings, ready, visible]);

  const accent = settings.accent;

  const upsert = useCallback((ev: SpecialDay) => {
    const me = latest.current.settings.yourName.trim();
    const stamped = { ...ev, updatedAt: Date.now(), ...(me ? { updatedBy: me } : {}) };
    setEvents((cur) => (cur.some((x) => x.id === ev.id) ? cur.map((x) => (x.id === ev.id ? stamped : x)) : [...cur, stamped]));
    setEditing(null);
    syncSoon();
  }, [syncSoon]);

  const remove = useCallback((id: string) => {
    setEvents((cur) =>
      cur.map((x) => (x.id === id ? { ...x, deleted: true, photos: [], updatedAt: Date.now() } : x)),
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
    photos: [],
    updatedAt: Date.now(),
    createdAt: Date.now(),
    ...(settings.yourName.trim() ? { createdBy: settings.yourName.trim() } : {}),
  });

  const activeTab = tab === 'ideas' && !settings.features.ideas ? 'home' : tab;
  const tabs = (['home', 'calendar', 'ideas', 'settings'] as Tab[]).filter((t) => t !== 'ideas' || settings.features.ideas);

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#FFF7F8' }} />;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        {activeTab === 'home' && (
          <Home events={visible} settings={settings} onOpen={setEditing} onAdd={() => setEditing(newEvent(toKey(startOfToday())))} />
        )}
        {activeTab === 'calendar' && (
          <CalendarScreen events={visible} settings={settings} onOpen={setEditing} onAdd={(d) => setEditing(newEvent(d))} />
        )}
        {activeTab === 'ideas' && (
          <IdeasScreen ideas={ideas} settings={settings} onChange={(next) => { setIdeas(next); syncSoon(); }} />
        )}
        {tab === 'settings' && (
          <SettingsScreen
            settings={settings}
            onChange={setSettings}
            status={syncStatus}
            onSync={syncNow}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        {tabs.map((t) => (
          <Pressable key={t} style={styles.tabBtn} onPress={() => setTab(t)}>
            <Text style={{ fontSize: 22 }}>{t === 'home' ? '💞' : t === 'calendar' ? '🗓️' : t === 'ideas' ? '📝' : '⚙️'}</Text>
            <Text style={[styles.tabLabel, activeTab === t && { color: accent, fontWeight: '700' }]}>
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

      {locked && settings.lock.enabled && <LockScreen settings={settings} onUnlock={() => setLocked(false)} />}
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
  const memories = useMemo(
    () =>
      !f.memories
        ? []
        : events
            .filter((ev) => {
              const d = parseKey(ev.date);
              return d.getMonth() === today.getMonth() && d.getDate() === today.getDate() && d.getFullYear() < today.getFullYear();
            })
            .sort((a, b) => a.date.localeCompare(b.date)),
    [events, f.memories],
  );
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

      {memories.length > 0 && (
        <>
          <Text style={styles.section}>On this day 💭</Text>
          {memories.map((ev) => {
            const yrs = today.getFullYear() - parseKey(ev.date).getFullYear();
            const photo = f.photosNotes ? ev.photos.find((p) => p.uri)?.uri : undefined;
            return (
              <Pressable key={ev.id} style={styles.memCard} onPress={() => onOpen(ev)}>
                {!!photo && <Image source={{ uri: photo }} style={styles.memPhoto} />}
                <View style={styles.memBody}>
                  <Text style={{ color: settings.accent, fontWeight: '700' }}>
                    {yrs} year{yrs > 1 ? 's' : ''} ago today
                  </Text>
                  <Text style={styles.cardTitle}>{ev.emoji} {ev.title}</Text>
                  {f.photosNotes && !!ev.note && <Text style={styles.note}>“{ev.note}”</Text>}
                </View>
              </Pressable>
            );
          })}
        </>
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
      {settings.features.photosNotes && ev.photos.find((p) => p.uri) ? (
        <Image source={{ uri: ev.photos.find((p) => p.uri)!.uri }} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, { backgroundColor: '#FFE8EC', alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 26 }}>{ev.emoji}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle}>{ev.title}</Text>
        <Text style={styles.muted}>
          {formatLong(next)}{yrs > 0 ? ` · ${yrs} yr${yrs > 1 ? 's' : ''}` : ''}
          {settings.features.photosNotes && ev.photos.length > 1 ? ` · 📷 ${ev.photos.length}` : ''}
        </Text>
        {settings.features.photosNotes && !!ev.note && <Text numberOfLines={1} style={styles.note}>“{ev.note}”</Text>}
        {!!ev.createdBy && <Text style={styles.by}>Added by {ev.createdBy}</Text>}
      </View>
      <Text style={{ color: settings.accent, fontWeight: '700' }}>{n === 0 ? 'Today' : n > 0 ? `${n}d` : ''}</Text>
    </Pressable>
  );
}

/* -------------------------------- CALENDAR -------------------------------- */

function CalendarScreen({ events, settings, onOpen, onAdd }: {
  events: SpecialDay[]; settings: Settings; onOpen: (e: SpecialDay) => void; onAdd: (date: string) => void;
}) {
  const today = startOfToday();
  const accent = settings.accent;
  const yearly = settings.features.repeatYearly;
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState(toKey(today));
  const [recap, setRecap] = useState<RecapInput | null>(null);

  const shift = (d: number) =>
    setCursor((c) => {
      if (mode === 'year') return { ...c, y: c.y + d };
      const t = new Date(c.y, c.m + d, 1);
      return { y: t.getFullYear(), m: t.getMonth() };
    });
  const goToday = () => { setCursor({ y: today.getFullYear(), m: today.getMonth() }); setSelected(toKey(today)); };
  const jump = (k: string) => { const d = parseKey(k); setSelected(k); setCursor({ y: d.getFullYear(), m: d.getMonth() }); };

  const onDay = (d: Date) => events.filter((e) => occursOn(e, d, yearly));
  const yearItems = useMemo(() => eventsInYear(events, cursor.y, yearly), [events, cursor.y, yearly]);
  const marked = useMemo(() => new Set(yearItems.map((x) => toKey(x.date))), [yearItems]);

  const first = new Date(cursor.y, cursor.m, 1).getDay();
  const total = daysInMonth(cursor.y, cursor.m);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const selDay = parseKey(selected);
  const selEvents = onDay(selDay);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <View style={[styles.rowBetween, { marginTop: 0 }]}>
        <View style={[styles.segment, { flex: 1, marginBottom: 0, marginRight: 12 }]}>
          {(['month', 'year'] as const).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} style={[styles.segBtn, mode === m && { backgroundColor: '#fff' }]}>
              <Text style={{ fontWeight: mode === m ? '700' : '500', color: mode === m ? accent : '#8A8A8A' }}>
                {m === 'month' ? 'Month' : 'Year'}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={goToday} style={[styles.todayPill, { borderColor: accent }]}>
          <Text style={{ color: accent, fontWeight: '700' }}>Today</Text>
        </Pressable>
      </View>

      <View style={styles.rowBetween}>
        <Pressable onPress={() => shift(-1)} hitSlop={12}><Text style={styles.chev}>‹</Text></Pressable>
        {mode === 'month' ? (
          <DateField accent={accent} value={selected} onChange={jump} label={`${MONTHS[cursor.m]} ${cursor.y} ▾`} />
        ) : (
          <Text style={styles.monthTitle}>{cursor.y}</Text>
        )}
        <Pressable onPress={() => shift(1)} hitSlop={12}><Text style={styles.chev}>›</Text></Pressable>
      </View>

      {mode === 'month' ? (
        <>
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
                    isToday && { borderWidth: 1.5, borderColor: accent },
                    isSel && { backgroundColor: accent },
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
            <Pressable onPress={() => onAdd(selected)} style={[styles.addBtn, { backgroundColor: accent }]}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>+ Mark</Text>
            </Pressable>
          </View>
          {selEvents.length === 0 && <Text style={styles.muted}>No special day here yet.</Text>}
          {selEvents.map((ev) => (
            <EventRow key={ev.id} ev={ev} next={selDay} settings={settings} onPress={() => onOpen(ev)} />
          ))}
          {settings.features.photosNotes && (
            <PhotoCard
              title={`${MONTHS[cursor.m]} in photos`}
              items={photosForPeriod(events, `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`)}
              accent={accent}
              onOpen={onOpen}
              onRecap={settings.features.recap ? () => setRecap(buildRecap('month', events, settings, cursor.y, cursor.m)) : undefined}
            />
          )}
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
            {MONTHS.map((name, m) => {
              const f0 = new Date(cursor.y, m, 1).getDay();
              const mc: (number | null)[] = [...Array(f0).fill(null), ...Array.from({ length: daysInMonth(cursor.y, m) }, (_, i) => i + 1)];
              const isCurrent = cursor.y === today.getFullYear() && m === today.getMonth();
              return (
                <Pressable key={m} style={{ width: '33.333%', padding: 4 }} onPress={() => { setCursor({ y: cursor.y, m }); setMode('month'); }}>
                  <View style={[styles.miniMonth, isCurrent && { borderColor: accent }]}>
                    <Text style={[styles.miniTitle, { color: isCurrent ? accent : '#2B2B2B' }]}>{name.slice(0, 3)}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                      {mc.map((d, i) => {
                        const key = d ? toKey(new Date(cursor.y, m, d)) : '';
                        const hit = !!d && marked.has(key);
                        const isToday = key === toKey(today);
                        return (
                          <View key={i} style={styles.miniCell}>
                            {d ? (
                              <View style={[styles.miniDay, hit && { backgroundColor: accent }, isToday && !hit && { borderWidth: 1, borderColor: accent }]}>
                                <Text style={[styles.miniDayText, hit && { color: '#fff', fontWeight: '800' }]}>{d}</Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {settings.features.photosNotes && (
            <PhotoCard
              title={`Our ${cursor.y} in photos`}
              items={photosForPeriod(events, `${cursor.y}-`)}
              accent={accent}
              onOpen={onOpen}
              onRecap={settings.features.recap ? () => setRecap(buildRecap('year', events, settings, cursor.y, 0)) : undefined}
            />
          )}

          <View style={styles.rowBetween}>
            <Text style={styles.section}>Special days in {cursor.y}</Text>
            <Text style={styles.muted}>{yearItems.length}</Text>
          </View>
          {yearItems.length === 0 && <Text style={styles.muted}>Nothing marked this year yet.</Text>}
          {yearItems.map(({ ev, date }) => (
            <EventRow key={ev.id} ev={ev} next={date} settings={settings} onPress={() => onOpen(ev)} />
          ))}
        </>
      )}
      <RecapModal input={recap} accent={accent} onClose={() => setRecap(null)} />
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
  const [added, setAdded] = useState<Photo[]>([]); // photos added during this edit (cleaned up if discarded)
  const [adding, setAdding] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  const useEmoji = (text: string) => {
    const e = firstEmoji(text);
    if (!e) return false;
    setD((cur) => ({ ...cur, emoji: e }));
    setCustomOpen(false);
    return true;
  };
  const pasteEmoji = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!useEmoji(text)) notify('No emoji found on the clipboard. Copy an emoji first, then tap Paste.');
    } catch {
      notify('Could not read the clipboard. Type or paste into the box instead.');
    }
  };
  const [viewer, setViewer] = useState<{ index: number; uri?: string; loading: boolean; error?: string } | null>(null);

  const addPhotos = async () => {
    setAdding(true);
    try {
      const picked = await pickPhotos();
      if (picked.length) {
        setAdded((a) => [...a, ...picked]);
        setD((cur) => ({ ...cur, photos: [...cur.photos, ...picked] }));
      }
    } catch (e: any) {
      notify(`Could not add photos: ${e?.message ?? e}`);
    } finally {
      setAdding(false);
    }
  };

  const removePhoto = (id: string) => setD((cur) => ({ ...cur, photos: cur.photos.filter((p) => p.id !== id) }));

  const openOriginal = async (index: number) => {
    const photo = d.photos[index];
    if (!photo) return;
    setViewer({ index, loading: true });
    try {
      const uri = await fetchOriginal(settings, photo);
      setViewer({ index, uri, loading: false });
    } catch (e: any) {
      setViewer({ index, loading: false, error: e?.message ?? 'Could not load the original' });
    }
  };

  const close = () => { discardPhotos(added, ev.photos); onClose(); };

  const save = () => {
    if (!d.title.trim()) return notify('Give this day a name 💕');
    discardPhotos(added, d.photos);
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
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#FFF7F8' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View style={styles.rowBetween}>
            <Pressable onPress={close}><Text style={styles.muted}>Cancel</Text></Pressable>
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
          {isNew && !settings.yourName.trim() && (
            <Text style={[styles.muted, { marginTop: 6 }]}>Tip: add your name in Settings so your days show who added them.</Text>
          )}

          <Text style={styles.label}>Icon</Text>
          <View style={styles.emojiWrap}>
            {(EMOJIS.includes(d.emoji) ? EMOJIS : [d.emoji, ...EMOJIS]).map((e) => (
              <Pressable
                key={e}
                onPress={() => setD({ ...d, emoji: e })}
                style={[styles.emojiBtn, d.emoji === e && { backgroundColor: settings.accent + '33', borderColor: settings.accent }]}
              >
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setCustomOpen((o) => !o)}
              style={[styles.emojiBtn, { borderStyle: 'dashed', borderColor: settings.accent }]}
            >
              <Text style={{ fontSize: 22, color: settings.accent }}>＋</Text>
            </Pressable>
          </View>
          {customOpen && (
            <View style={styles.emojiPanel}>
              <Text style={styles.muted}>Use any emoji: copy one, then paste it here, or type it with your emoji keyboard.</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TextInput
                  style={[styles.input, { flex: 1, fontSize: 22, paddingVertical: 8 }]}
                  placeholder="😀"
                  autoFocus
                  onChangeText={(t) => { if (t) useEmoji(t); }}
                />
                <Pressable onPress={pasteEmoji} style={[styles.addBtn, { backgroundColor: settings.accent, justifyContent: 'center' }]}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>📋 Paste</Text>
                </Pressable>
              </View>
            </View>
          )}

          <Text style={styles.label}>Date</Text>
          <DateField value={d.date} accent={settings.accent} onChange={(k) => setD({ ...d, date: k })} />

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

              <Text style={styles.label}>Photos {d.photos.length > 0 ? `(${d.photos.length})` : ''}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
                {d.photos.map((p, i) => (
                  <View key={p.id}>
                    <Pressable onPress={() => openOriginal(i)}>
                      {p.uri ? (
                        <Image source={{ uri: p.uri }} style={styles.photoTile} />
                      ) : (
                        <View style={[styles.photoTile, { backgroundColor: '#FFE8EC', alignItems: 'center', justifyContent: 'center' }]}>
                          <Text style={styles.muted}>Loading…</Text>
                        </View>
                      )}
                    </Pressable>
                    <Pressable onPress={() => removePhoto(p.id)} style={styles.photoX} hitSlop={8}>
                      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>✕</Text>
                    </Pressable>
                  </View>
                ))}
                <Pressable onPress={addPhotos} disabled={adding} style={styles.addTile}>
                  <Text style={{ fontSize: 26 }}>{adding ? '⏳' : '📷'}</Text>
                  <Text style={{ color: settings.accent, fontWeight: '600', fontSize: 12 }}>{adding ? 'Adding…' : 'Add photos'}</Text>
                </Pressable>
              </ScrollView>
              {d.photos.length > 0 && <Text style={[styles.muted, { marginTop: 8 }]}>Tap a photo to see the original.</Text>}
            </>
          )}

          {!isNew && !!(d.createdBy || d.updatedBy) && (
            <Text style={[styles.muted, { marginTop: 24, textAlign: 'center' }]}>
              {d.createdBy ? `Added by ${d.createdBy}${d.createdAt ? ` on ${formatLong(new Date(d.createdAt))}` : ''}` : ''}
              {d.updatedBy && d.updatedBy !== d.createdBy ? `${d.createdBy ? ' · ' : ''}Last edited by ${d.updatedBy}` : ''}
            </Text>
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
          <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
            {viewer.loading && <Text style={{ color: '#fff', textAlign: 'center' }}>Loading original…</Text>}
            {!!viewer.error && <Text style={{ color: '#fff', textAlign: 'center', padding: 20 }}>{viewer.error}</Text>}
            {!!viewer.uri && <Image source={{ uri: viewer.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />}
            <Pressable onPress={() => setViewer(null)} style={{ position: 'absolute', top: 54, right: 20, padding: 10 }}>
              <Text style={{ color: '#fff', fontSize: 22 }}>✕</Text>
            </Pressable>
            {d.photos.length > 1 && (
              <>
                <Text style={{ color: '#ccc', position: 'absolute', top: 62, left: 0, right: 0, textAlign: 'center' }}>
                  {viewer.index + 1} / {d.photos.length}
                </Text>
                <Pressable onPress={() => openOriginal((viewer.index + d.photos.length - 1) % d.photos.length)} style={{ position: 'absolute', left: 0, top: '45%', padding: 20 }}>
                  <Text style={{ color: '#fff', fontSize: 40 }}>‹</Text>
                </Pressable>
                <Pressable onPress={() => openOriginal((viewer.index + 1) % d.photos.length)} style={{ position: 'absolute', right: 0, top: '45%', padding: 20 }}>
                  <Text style={{ color: '#fff', fontSize: 40 }}>›</Text>
                </Pressable>
              </>
            )}
          </View>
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

function SettingsScreen({ settings, onChange, status, onSync }: {
  settings: Settings; onChange: (s: Settings) => void; status: string; onSync: () => void;
}) {
  const [pinSetup, setPinSetup] = useState(false);
  const [bioOk, setBioOk] = useState(false);
  useEffect(() => { biometricsAvailable().then(setBioOk); }, []);

  const setPin = async (pin: string) => {
    const salt = newSalt();
    const hash = await hashPin(pin, salt);
    onChange({ ...settings, lock: { enabled: true, salt, hash, biometrics: settings.lock.biometrics || bioOk } });
    setPinSetup(false);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Make it yours</Text>
      <Text style={styles.muted}>
        Everything on this screen is saved on this device only, so you and your love can each set the app up your own way.
      </Text>

      <Text style={styles.label}>Names</Text>
      <Text style={[styles.muted, { marginBottom: 8 }]}>Your name is shown as who added each day and list item.</Text>
      <TextInput style={styles.input} placeholder="Your name" value={settings.yourName} onChangeText={(t) => onChange({ ...settings, yourName: t })} />
      <TextInput style={[styles.input, { marginTop: 8 }]} placeholder="Their name" value={settings.partnerName} onChangeText={(t) => onChange({ ...settings, partnerName: t })} />

      <Text style={styles.label}>Together since</Text>
      <DateField
        value={settings.togetherSince || toKey(startOfToday())}
        accent={settings.accent}
        onChange={(k) => onChange({ ...settings, togetherSince: k })}
      />
      {settings.togetherSince ? (
        <Pressable onPress={() => onChange({ ...settings, togetherSince: '' })}>
          <Text style={[styles.muted, { marginTop: 8 }]}>Clear</Text>
        </Pressable>
      ) : (
        <Text style={[styles.muted, { marginTop: 8 }]}>Pick the date to show "days together" on Home.</Text>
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

      <Text style={styles.label}>Privacy lock</Text>
      <ToggleRow
        label="Lock the app"
        sub={`Ask for a PIN${bioOk ? ' or Face ID / fingerprint' : ''} when opening. Applies to this device only.`}
        value={settings.lock.enabled}
        accent={settings.accent}
        onChange={(v) => (v ? setPinSetup(true) : onChange({ ...settings, lock: { enabled: false, salt: '', hash: '', biometrics: false } }))}
      />
      {settings.lock.enabled && bioOk && (
        <ToggleRow
          label="Use Face ID / fingerprint"
          value={settings.lock.biometrics}
          accent={settings.accent}
          onChange={(v) => onChange({ ...settings, lock: { ...settings.lock, biometrics: v } })}
        />
      )}
      {settings.lock.enabled && (
        <Pressable onPress={() => setPinSetup(true)}>
          <Text style={[styles.muted, { marginTop: 10, color: settings.accent }]}>Change PIN</Text>
        </Pressable>
      )}
      {pinSetup && <PinSetupModal accent={settings.accent} onDone={setPin} onCancel={() => setPinSetup(false)} />}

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
