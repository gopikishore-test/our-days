import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { lockGuard } from './lock';
import { deletePhoto, putPhoto } from './photoStore';
import { Photo, SpecialDay } from './types';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Accepts events saved by older versions (single photoUri/photoRef) and returns the multi-photo shape. */
export function normalizeEvent(e: any): SpecialDay {
  const { photoUri, photoRef, thumbRef, ...rest } = e;
  let photos: Photo[] = Array.isArray(e.photos) ? e.photos : [];
  if (!photos.length && (photoUri || photoRef || thumbRef)) {
    // legacy photo keeps the event id as its id, so the locally stored files still match
    photos = [{ id: e.id, uri: photoUri, ref: photoRef, thumbRef }];
  }
  return { ...rest, photos, updatedAt: e.updatedAt ?? 0 };
}

/** Let the user choose several photos. Originals are stored untouched; we return small previews. */
export async function pickPhotos(): Promise<Photo[]> {
  lockGuard.suspended = true; // leaving the app to pick a photo shouldn't trigger the lock
  try {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      base64: true,
      allowsMultipleSelection: true,
      selectionLimit: 10,
      orderedSelection: true,
    });
    if (res.canceled) return [];
    const out: Photo[] = [];
    for (const a of res.assets) {
      const small = await ImageManipulator.manipulateAsync(a.uri, [{ resize: { width: 1000 } }], {
        compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true,
      });
      const id = newId();
      if (a.base64) await putPhoto(`${id}_orig`, `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`);
      out.push({ id, uri: `data:image/jpeg;base64,${small.base64}` });
    }
    return out;
  } finally {
    setTimeout(() => { lockGuard.suspended = false; }, 1500);
  }
}

/** Remove locally-stored originals for photos that were added in an editing session but not kept. */
export async function discardPhotos(added: Photo[], keep: Photo[]) {
  const kept = new Set(keep.map((p) => p.id));
  for (const p of added) if (!kept.has(p.id)) await deletePhoto(`${p.id}_orig`);
}
