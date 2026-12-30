import AsyncStorage from '@react-native-async-storage/async-storage';
import { deletePhoto, getPhoto, putPhoto } from './photoStore';
import { normalizeEvent } from './photos';
import { DEFAULT_SETTINGS, Idea, Settings, SpecialDay } from './types';

const EVENTS = 'ourdays.events.v1';
const IDEAS = 'ourdays.ideas.v1';
const SETTINGS = 'ourdays.settings.v1';

// Photo previews live in a separate store (IndexedDB on web, files on phones), not in the JSON.
const savedPhotos = new Map<string, string>(); // photo id -> data URL already written

export async function loadEvents(): Promise<SpecialDay[]> {
  try {
    const raw = await AsyncStorage.getItem(EVENTS);
    const list: SpecialDay[] = raw ? JSON.parse(raw).map(normalizeEvent) : [];
    return await Promise.all(
      list.map(async (e) => {
        if (e.deleted) return e;
        const photos = await Promise.all(
          e.photos.map(async (p) => {
            const uri = p.uri ?? (await getPhoto(p.id));
            if (uri) savedPhotos.set(p.id, p.uri ? '' : uri); // '' = came from the old inline format, rewrite once
            return uri ? { ...p, uri } : p;
          }),
        );
        return { ...e, photos };
      }),
    );
  } catch {
    return [];
  }
}

export async function saveEvents(events: SpecialDay[]) {
  const live = new Set<string>();
  for (const e of events) {
    if (e.deleted) continue;
    for (const p of e.photos) {
      if (!p.uri) continue;
      live.add(p.id);
      if (savedPhotos.get(p.id) !== p.uri) {
        await putPhoto(p.id, p.uri);
        savedPhotos.set(p.id, p.uri);
      }
    }
  }
  for (const id of [...savedPhotos.keys()]) {
    if (!live.has(id)) {
      await deletePhoto(id);
      await deletePhoto(`${id}_orig`);
      savedPhotos.delete(id);
    }
  }
  const slim = events.map((e) => ({ ...e, photos: e.photos.map(({ uri, ...p }) => p) }));
  await AsyncStorage.setItem(EVENTS, JSON.stringify(slim));
}

export async function loadIdeas(): Promise<Idea[]> {
  try {
    const raw = await AsyncStorage.getItem(IDEAS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export const saveIdeas = (i: Idea[]) => AsyncStorage.setItem(IDEAS, JSON.stringify(i));

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      features: { ...DEFAULT_SETTINGS.features, ...(s.features || {}) },
      github: { ...DEFAULT_SETTINGS.github, ...(s.github || {}) },
      lock: { ...DEFAULT_SETTINGS.lock, ...(s.lock || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const saveSettings = (s: Settings) => AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
