import AsyncStorage from '@react-native-async-storage/async-storage';
import { deletePhoto, getPhoto, putPhoto } from './photoStore';
import { DEFAULT_SETTINGS, Settings, SpecialDay } from './types';

const EVENTS = 'ourdays.events.v1';
const SETTINGS = 'ourdays.settings.v1';

// Photos live in a separate store (IndexedDB on web, files on phones), not in the events JSON.
const savedPhotos = new Map<string, string>(); // id -> data URL already written

export async function loadEvents(): Promise<SpecialDay[]> {
  try {
    const raw = await AsyncStorage.getItem(EVENTS);
    const list: SpecialDay[] = raw ? JSON.parse(raw).map((e: any) => ({ ...e, updatedAt: e.updatedAt ?? 0 })) : [];
    return await Promise.all(
      list.map(async (e) => {
        if (e.deleted) return e;
        const photoUri = e.photoUri ?? (await getPhoto(e.id)); // e.photoUri only exists in data saved by older versions
        if (photoUri) savedPhotos.set(e.id, e.photoUri ? '' : photoUri); // '' forces migration on next save
        return photoUri ? { ...e, photoUri } : e;
      }),
    );
  } catch {
    return [];
  }
}

export async function saveEvents(events: SpecialDay[]) {
  for (const e of events) {
    const had = savedPhotos.get(e.id);
    if (e.photoUri && !e.deleted) {
      if (had !== e.photoUri) {
        await putPhoto(e.id, e.photoUri);
        savedPhotos.set(e.id, e.photoUri);
      }
    } else if (had !== undefined) {
      await deletePhoto(e.id);
      await deletePhoto(`${e.id}_orig`);
      savedPhotos.delete(e.id);
    }
  }
  const slim = events.map(({ photoUri, ...rest }) => rest);
  await AsyncStorage.setItem(EVENTS, JSON.stringify(slim));
}

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...s, features: { ...DEFAULT_SETTINGS.features, ...(s.features || {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const saveSettings = (s: Settings) => AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
