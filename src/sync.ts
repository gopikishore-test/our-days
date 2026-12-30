import { getPhoto, putPhoto } from './photoStore';
import { Settings, SpecialDay } from './types';

const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' };
const EXT_MIME: Record<string, string> = { png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif' };
const mimeOf = (dataUrl: string) => /^data:([^;]+);/.exec(dataUrl)?.[1] ?? 'image/jpeg';

const bytesToB64 = (buf: ArrayBuffer) => {
  const b = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
};

type Shared = { yourName: string; partnerName: string; togetherSince: string; sharedUpdatedAt: number };
type Remote = { version: 1; events: SpecialDay[]; shared: Shared };

const toB64 = (s: string) =>
  btoa(encodeURIComponent(s).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
const fromB64 = (b: string) =>
  decodeURIComponent(
    atob(b.replace(/\n/g, ''))
      .split('')
      .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join(''),
  );

/** Union by id; the newer edit wins (remote wins ties). Keeps the local photo if it's the same one. */
export function mergeEvents(local: SpecialDay[], remote: SpecialDay[]): SpecialDay[] {
  const out = new Map<string, SpecialDay>();
  local.forEach((e) => out.set(e.id, e));
  for (const r of remote) {
    const l = out.get(r.id);
    if (!l || r.updatedAt >= l.updatedAt) {
      out.set(r.id, l && r.photoRef && l.photoRef === r.photoRef ? { ...r, photoUri: l.photoUri } : r);
    }
  }
  return [...out.values()];
}

async function gh(settings: Settings, path: string, init: RequestInit = {}) {
  const { repo, token } = settings.github;
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });
  if (res.status === 401) throw new Error('GitHub rejected the token (401)');
  if (res.status === 403) throw new Error('Token not allowed or rate limited (403)');
  return res;
}

async function getFile(settings: Settings, path: string): Promise<{ content: string; sha: string } | null> {
  const res = await gh(settings, path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  const j = await res.json();
  return { content: j.content, sha: j.sha };
}

const strip = (e: SpecialDay): SpecialDay => {
  const { photoUri, ...rest } = e;
  return rest as SpecialDay;
};

export async function syncWithGitHub(
  localEvents: SpecialDay[],
  settings: Settings,
): Promise<{ events: SpecialDay[]; shared: Shared }> {
  const localShared: Shared = {
    yourName: settings.yourName,
    partnerName: settings.partnerName,
    togetherSince: settings.togetherSince,
    sharedUpdatedAt: settings.sharedUpdatedAt,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await getFile(settings, 'data.json');
    const remote: Remote | null = file ? JSON.parse(fromB64(file.content)) : null;

    let merged = mergeEvents(localEvents, remote?.events ?? []).map((e) => ({ ...e }));
    const shared = remote && remote.shared.sharedUpdatedAt > localShared.sharedUpdatedAt ? remote.shared : localShared;

    // pull photos we don't have yet
    for (const e of merged) {
      const previewRef = e.thumbRef ?? e.photoRef; // older uploads only have one file
      if (previewRef && !e.photoUri && !e.deleted) {
        const f = await getFile(settings, previewRef);
        if (f) e.photoUri = `data:image/jpeg;base64,${f.content.replace(/\n/g, '')}`;
      }
    }
    // push photos that only exist locally
    for (const e of merged) {
      if (e.photoUri && !e.photoRef && !e.deleted) {
        const base = `photos/${e.id}-${e.updatedAt}`;
        const put = async (path: string, b64: string) => {
          const res = await gh(settings, path, { method: 'PUT', body: JSON.stringify({ message: `photo: ${e.title}`, content: b64 }) });
          if (!res.ok && res.status !== 422) throw new Error(`Photo upload failed (${res.status})`);
        };
        const thumbPath = `${base}-thumb.jpg`;
        await put(thumbPath, e.photoUri.split(',')[1]);
        const orig = await getPhoto(`${e.id}_orig`); // full-resolution file, exactly as picked
        if (orig) {
          const origPath = `${base}.${MIME_EXT[mimeOf(orig)] ?? 'jpg'}`;
          await put(origPath, orig.split(',')[1]);
          e.photoRef = origPath;
        } else {
          e.photoRef = thumbPath;
        }
        e.thumbRef = thumbPath;
      }
    }

    const body: Remote = { version: 1, events: merged.map(strip), shared };
    const same = remote && JSON.stringify(remote.events) === JSON.stringify(body.events) &&
      JSON.stringify(remote.shared) === JSON.stringify(body.shared);
    if (same) return { events: merged, shared };

    const put = await gh(settings, 'data.json', {
      method: 'PUT',
      body: JSON.stringify({ message: 'sync', content: toB64(JSON.stringify(body, null, 1)), ...(file ? { sha: file.sha } : {}) }),
    });
    if (put.ok) return { events: merged, shared };
    if (put.status === 404) throw new Error('Repo not found, or the token has no access to it');
    if (put.status !== 409 && put.status !== 422) throw new Error(`GitHub error ${put.status}`);
    // else: the other phone saved first, so pull again and retry
    localEvents = merged;
  }
  throw new Error('Could not sync after 3 tries');
}

/** Full-resolution photo: from this device if we have it, otherwise from the private repo (then cached). */
export async function fetchOriginal(settings: Settings, e: SpecialDay): Promise<string | undefined> {
  const local = await getPhoto(`${e.id}_orig`);
  if (local) return local;
  if (!e.photoRef) return e.photoUri;
  const res = await gh(settings, e.photoRef, { headers: { Accept: 'application/vnd.github.raw+json' } });
  if (!res.ok) throw new Error(`Could not download the original (${res.status})`);
  const ext = e.photoRef.split('.').pop() ?? 'jpg';
  const url = `data:${EXT_MIME[ext] ?? 'image/jpeg'};base64,${bytesToB64(await res.arrayBuffer())}`;
  await putPhoto(`${e.id}_orig`, url);
  return url;
}
