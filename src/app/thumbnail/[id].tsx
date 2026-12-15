import * as ImagePicker from 'expo-image-picker';
import * as Media from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import PuppetRenderer from '@modules/puppet-renderer';
import { Button, Choice, Field, Notice, Screen, Section, T, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { isDesktop, keepFile, revealFile } from '@/lib/desktop';
import { deleteFile, enginePath, fromEngine, getProject, newFilePath, saveProject } from '@/lib/projects';
import { sp, useTheme } from '@/lib/theme';
import type { Project } from '@/lib/types';

const ACCENTS = ['#FFD60A', '#FF4D4D', '#38E54D', '#3DB2FF', '#FF7AE6', '#FFFFFF'];

export default function ThumbnailScreen() {
  const t = useTheme();
  const tr = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Project | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [image, setImage] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [layout, setLayout] = useState<'bottom' | 'top' | 'left'>('bottom');
  const [badge, setBadge] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const x = await getProject(id);
      if (!x?.file) return;
      setP(x); setText(x.title.toUpperCase().slice(0, 40));
      const dur = await PuppetRenderer.duration(x.file).catch(() => 10);
      const out: string[] = [];
      for (const f of [0.12, 0.3, 0.5, 0.7, 0.88]) {
        try {
          const path = enginePath(newFilePath('media', `frame_${x.id}_${Math.round(f * 100)}.jpg`));
          out.push(fromEngine(await PuppetRenderer.frameAt(x.file, dur * f, path)) + `?v=${Date.now()}`);
          setFrames([...out]);
        } catch {}
      }
      if (out[0]) setImage(out[0]);
    })();
  }, [id]);

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    const uri = await keepFile(r.assets[0].uri, 'photo');
    setImage(uri); setFrames((f) => [uri, ...f]);
  };

  const make = async () => {
    if (!p || !image) return;
    setBusy(true); setNote(null);
    try {
      const out = enginePath(newFilePath('media', `thumb_${p.id}_${Date.now()}.jpg`));
      const path = await PuppetRenderer.makeThumbnail(JSON.stringify({
        image: image.split('?')[0], output: out, width: 1280, height: 720, text, accent, layout, badge: badge ? tr('NEW') : '',
      }));
      const uri = fromEngine(path);
      if (p.thumbnail) await deleteFile(p.thumbnail);
      const d = { ...p, thumbnail: uri };
      await saveProject(d); setP(d); setResult(uri);
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!result) return;
    if (isDesktop) { await revealFile(result); setNote(tr('Saved in your Videos folder (Mia Studio > thumbnails). In YouTube Studio, choose "Upload thumbnail".')); return; }
    const perm = await Media.requestPermissionsAsync(true);
    if (!perm.granted) { setNote(tr('Allow access to photos and videos to save to the gallery.')); return; }
    await Media.Asset.create(result);
    setNote(tr('Saved to your gallery. In YouTube Studio, choose "Upload thumbnail".'));
  };

  if (!p) return <Screen><T>{tr('Loading…')}</T></Screen>;

  return (
    <Screen>
      {result ? (
        <Image source={{ uri: result }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12 }} accessibilityLabel={tr('Your thumbnail: {text}', { text })} />
      ) : image ? (
        <Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: t.surface2 }} accessibilityLabel={tr('Chosen picture')} />
      ) : (
        <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: t.surface2 }} />
      )}
      {note && <View style={{ marginTop: sp.s }}><Notice tone="teal">{note}</Notice></View>}

      <Section title={tr('Picture')}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sp.s }}>
          {frames.map((f, i) => (
            <Pressable key={f} onPress={() => { setImage(f); setResult(null); }} accessibilityRole="radio" accessibilityState={{ checked: image === f }}
              accessibilityLabel={tr('Picture {n}', { n: i + 1 })}
              style={{ borderWidth: 3, borderColor: image === f ? t.primary : 'transparent', borderRadius: 12 }}>
              <Image source={{ uri: f }} style={{ width: 128, height: 72, borderRadius: 9 }} />
            </Pressable>
          ))}
        </ScrollView>
        <Button kind="secondary" icon="image-plus" title={tr('Use a photo instead')} onPress={pickPhoto} />
      </Section>

      <Field label={tr('Big words (3 to 5 is best)')} value={text} onChangeText={(v) => { setText(v); setResult(null); }} maxLength={50} />
      <Choice label={tr('Where the words go')} value={layout} onChange={(v) => { setLayout(v); setResult(null); }}
        options={[{ label: tr('Bottom'), value: 'bottom' }, { label: tr('Top'), value: 'top' }, { label: tr('Left side'), value: 'left' }]} />
      <Choice label={tr('Highlight colour')} value={accent} onChange={(v) => { setAccent(v); setResult(null); }}
        options={ACCENTS.map((c, i) => ({ label: [tr('Yellow'), tr('Red'), tr('Green'), tr('Blue'), tr('Pink'), tr('White')][i], value: c }))} />
      <Toggle label={tr('Add a "NEW" badge')} value={badge} onChange={(v) => { setBadge(v); setResult(null); }} />

      <Button title={tr('Make thumbnail')} icon="image-edit-outline" busy={busy} disabled={!image} onPress={make} />
      {result && (
        <>
          <Button kind="secondary" icon={isDesktop ? 'folder-open-outline' : 'download'} title={isDesktop ? tr('Show in folder') : tr('Save to gallery')} onPress={save} />
          {!isDesktop && <Button kind="secondary" icon="share-variant" title={tr('Share')} onPress={() => Sharing.shareAsync(result, { mimeType: 'image/jpeg' })} />}
        </>
      )}
    </Screen>
  );
}
