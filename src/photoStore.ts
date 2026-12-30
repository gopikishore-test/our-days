// Native (iOS/Android): one file per photo in the app's document directory.
import * as FS from 'expo-file-system/legacy';

const dir = () => `${FS.documentDirectory}photos/`;
const file = (id: string) => `${dir()}${id}.txt`;

export async function putPhoto(id: string, dataUrl: string) {
  await FS.makeDirectoryAsync(dir(), { intermediates: true }).catch(() => {});
  await FS.writeAsStringAsync(file(id), dataUrl);
}

export async function getPhoto(id: string): Promise<string | undefined> {
  try {
    const info = await FS.getInfoAsync(file(id));
    return info.exists ? await FS.readAsStringAsync(file(id)) : undefined;
  } catch {
    return undefined;
  }
}

export async function deletePhoto(id: string) {
  await FS.deleteAsync(file(id), { idempotent: true }).catch(() => {});
}
