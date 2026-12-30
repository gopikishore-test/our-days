// Native fallback: recap images are drawn with a browser canvas, so they are only available in the web app for now.
import { RecapInput } from './build';

export const recapSupported = false;
export type RecapResult = { url: string; blob: Blob };

export async function renderRecap(_input: RecapInput): Promise<RecapResult | null> {
  return null;
}
export async function shareRecap(_blob: Blob, _name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  return 'cancelled';
}
export function downloadRecap(_blob: Blob, _name: string) {}
