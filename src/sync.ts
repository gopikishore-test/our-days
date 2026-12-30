import { getPhoto, putPhoto } from './photoStore';
import { normalizeEvent } from './photos';
import { Features, Idea, Photo, Settings, SpecialDay } from './types';

const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' };
const EXT_MIME: Record<string, string> = { png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif' };
const mimeOf = (dataUrl: string) => /^data:([^;]+);/.exec(dataUrl)?.[1] ?? 'image/jpeg';

const bytesToB64 = (buf: ArrayBuffer) => {
  const b = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
};

type Shared = {
  yourName: string; partnerName: string; togetherSince: string;
  accent: string; features: Features; // appearance + feature switches are the same on every device
  sharedUpdatedAt: number;
};
type Remote = { version: 1; events: SpecialDay[]; ideas?: Idea[]; shared: Shared };

const toB64 = (s: string) =>
  btoa(encodeURIComponent(s).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
const fromB64 = (b: string) =>
  decodeURIComponent(
    atob(b.replace(/\n/g, ''))
      .split('')
      .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join(''),
  );

/** JSON with sorted keys, so two equal objects always compare equal as strings. */
const stable = (v: any): string =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.keys(x).sort().reduce((o: any, k) => { o[k] = x[k]; return o; }, {})
      : x,
  );

/** Union by id; the newer edit wins (remote wins ties). */
export function mergeById<T extends { id: string; updatedAt: number }>(local: T[], remote: T[]): T[] {
  const out = new Map<string, T>();
  local.forEach((x) => out.set(x.id, x));
  for (const r of remote) {
    const l = out.get(r.id);
    if (!l || r.updatedAt >= l.updatedAt) out.set(r.id, r);
  }
  return [...out.values()];
}

/** Like mergeById, but when the remote copy wins we keep this device's previews for photos it already has. */
export function mergeEvents(local: SpecialDay[], remote: SpecialDay[]): SpecialDay[] {
  const out = new Map<string, SpecialDay>();
  local.forEach((e) => out.set(e.id, e));
  for (const r0 of remote) {
    const r = normalizeEvent(r0);
    const l = out.get(r.id);
    if (!l || r.updatedAt >= l.updatedAt) {
      const have = new Map((l?.photos ?? []).map((p) => [p.id, p]));
      out.set(r.id, { ...r, photos: r.photos.map((p) => ({ ...p, uri: p.uri ?? have.get(p.id)?.uri })) });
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

const stripPhotos = (e: SpecialDay): SpecialDay => ({
  ...e,
  photos: e.photos.map(({ uri, ...p }) => p),
});
const byId = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));

export async function syncWithGitHub(
  localEvents: SpecialDay[],
  localIdeas: Idea[],
  settings: Settings,
): Promise<{ events: SpecialDay[]; ideas: Idea[]; shared: Shared }> {
  const localShared: Shared = {
    yourName: settings.yourName,
    partnerName: settings.partnerName,
    togetherSince: settings.togetherSince,
    accent: settings.accent,
    features: settings.features,
    sharedUpdatedAt: settings.sharedUpdatedAt,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await getFile(settings, 'data.json');
    const remote: Remote | null = file ? JSON.parse(fromB64(file.content)) : null;
    const remoteEvents = (remote?.events ?? []).map(normalizeEvent);

    const events = mergeEvents(localEvents, remoteEvents).map((e) => ({ ...e, photos: e.photos.map((p) => ({ ...p })) }));
    const ideas = mergeById(localIdeas, remote?.ideas ?? []);
    // older data files have no accent/features: fill the gaps from this device
    const rs: Shared | null = remote?.shared
      ? { ...localShared, ...remote.shared, features: { ...localShared.features, ...(remote.shared.features ?? {}) } }
      : null;
    const shared = rs && rs.sharedUpdatedAt > localShared.sharedUpdatedAt ? rs : localShared;

    for (const e of events) {
      if (e.deleted) continue;
      for (const p of e.photos) {
        // pull previews we don't have yet
        const previewRef = p.thumbRef ?? p.ref; // older uploads only have one file
        if (!p.uri && previewRef) {
          const f = await getFile(settings, previewRef);
          if (f) p.uri = `data:image/jpeg;base64,${f.content.replace(/\n/g, '')}`;
        }
        // push photos that only exist on this device
        if (p.uri && !p.ref) {
          const base = `photos/${p.id}`;
          const put = async (path: string, b64: string) => {
            const res = await gh(settings, path, { method: 'PUT', body: JSON.stringify({ message: `photo: ${e.title}`, content: b64 }) });
            if (!res.ok && res.status !== 422) throw new Error(`Photo upload failed (${res.status})`);
          };
          const thumbPath = `${base}-thumb.jpg`;
          await put(thumbPath, p.uri.split(',')[1]);
          const orig = await getPhoto(`${p.id}_orig`); // full-resolution file, exactly as picked
          if (orig) {
            const origPath = `${base}.${MIME_EXT[mimeOf(orig)] ?? 'jpg'}`;
            await put(origPath, orig.split(',')[1]);
            p.ref = origPath;
          } else {
            p.ref = thumbPath;
          }
          p.thumbRef = thumbPath;
        }
      }
    }

    const body: Remote = { version: 1, events: byId(events.map(stripPhotos)), ideas: byId(ideas), shared };
    const same = remote &&
      stable(byId(remoteEvents.map(stripPhotos))) === stable(body.events) &&
      stable(byId(remote.ideas ?? [])) === stable(body.ideas) &&
      stable(remote.shared) === stable(body.shared);
    if (same) return { events, ideas, shared };

    const put = await gh(settings, 'data.json', {
      method: 'PUT',
      body: JSON.stringify({ message: 'sync', content: toB64(JSON.stringify(body, null, 1)), ...(file ? { sha: file.sha } : {}) }),
    });
    if (put.ok) return { events, ideas, shared };
    if (put.status === 404) throw new Error('Repo not found, or the token has no access to it');
    if (put.status !== 409 && put.status !== 422) throw new Error(`GitHub error ${put.status}`);
    // else: the other phone saved first, so pull again and retry
    localEvents = events;
    localIdeas = ideas;
  }
  throw new Error('Could not sync after 3 tries');
}

/** Full-resolution photo: from this device if we have it, otherwise from the private repo (then cached). */
export async function fetchOriginal(settings: Settings, p: Photo): Promise<string | undefined> {
  const local = await getPhoto(`${p.id}_orig`);
  if (local) return local;
  if (!p.ref) return p.uri;
  const res = await gh(settings, p.ref, { headers: { Accept: 'application/vnd.github.raw+json' } });
  if (!res.ok) throw new Error(`Could not download the original (${res.status})`);
  const ext = p.ref.split('.').pop() ?? 'jpg';
  const url = `data:${EXT_MIME[ext] ?? 'image/jpeg'};base64,${bytesToB64(await res.arrayBuffer())}`;
  await putPhoto(`${p.id}_orig`, url);
  return url;
}
