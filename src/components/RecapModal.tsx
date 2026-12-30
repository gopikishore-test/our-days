import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { RecapInput } from '../recap/build';
import { RecapResult, downloadRecap, recapSupported, renderRecap, shareRecap } from '../recap/renderRecap';

/** Shows the generated recap card (Story size) with Share / Download buttons. */
export default function RecapModal({ input, accent, onClose }: { input: RecapInput | null; accent: string; onClose: () => void }) {
  const [res, setRes] = useState<RecapResult | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (!input || !recapSupported) return;
    let alive = true;
    let url: string | undefined;
    setRes(null); setState('loading'); setMsg('');
    renderRecap(input)
      .then((r) => {
        if (!alive) { if (r) URL.revokeObjectURL(r.url); return; }
        if (r) { url = r.url; setRes(r); setState('idle'); } else setState('error');
      })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [input]);

  if (!input) return null;
  const previewH = Math.min(height * 0.62, ((width - 48) * 16) / 9);
  const previewW = (previewH * 9) / 16;

  const share = async () => {
    if (!res) return;
    const r = await shareRecap(res.blob, input.filename);
    setMsg(r === 'shared' ? 'Shared 💕' : r === 'downloaded' ? 'Saved to your downloads 💾' : '');
  };

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#2B1B22', alignItems: 'center', paddingTop: 54, paddingHorizontal: 24 }}>
        <View style={{ flexDirection: 'row', width: '100%', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>{input.periodLabel} recap</Text>
          <Pressable onPress={onClose} hitSlop={12}><Text style={{ color: '#fff', fontSize: 24 }}>✕</Text></Pressable>
        </View>

        {!recapSupported ? (
          <Text style={{ color: '#ddd', textAlign: 'center', marginTop: 60, lineHeight: 22 }}>
            Recap images are made in the web version of Our Days for now.{'\n'}Open the site in your phone's browser to create and save one.
          </Text>
        ) : (
          <>
            <View style={{ width: previewW, height: previewH, borderRadius: 14, overflow: 'hidden', backgroundColor: '#3A2830', alignItems: 'center', justifyContent: 'center' }}>
              {res ? (
                <Image source={{ uri: res.url }} style={{ width: previewW, height: previewH }} resizeMode="contain" />
              ) : (
                <Text style={{ color: '#ddd', paddingHorizontal: 16, textAlign: 'center' }}>
                  {state === 'error' ? 'Could not make the recap. Make sure the photos have loaded, then try again.' : 'Making your recap…'}
                </Text>
              )}
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <Pressable disabled={!res} onPress={share} style={{ backgroundColor: accent, opacity: res ? 1 : 0.4, paddingHorizontal: 20, paddingVertical: 13, borderRadius: 24 }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>📤 Share / Save</Text>
              </Pressable>
              <Pressable disabled={!res} onPress={() => res && (downloadRecap(res.blob, input.filename), setMsg('Saved to your downloads 💾'))}
                style={{ borderColor: '#fff', borderWidth: 1.5, opacity: res ? 1 : 0.4, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 24 }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>⬇️ Download</Text>
              </Pressable>
            </View>
            {!!msg && <Text style={{ color: '#ddd', marginTop: 12 }}>{msg}</Text>}
            <Text style={{ color: '#9c8b92', marginTop: 10, fontSize: 12, textAlign: 'center' }}>
              On iPhone, tap Share / Save, then "Save Image" to put it in Photos.
            </Text>
          </>
        )}
      </View>
    </Modal>
  );
}
