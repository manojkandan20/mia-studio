import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { KeepAwake } from '@/components/KeepAwake';
import { Button, Card, Choice, Field, Icon, Notice, Progress, Screen, Section, Stepper, T } from '@/components/ui';
import PuppetRenderer from '@modules/puppet-renderer';
import { canMakeVideos, isDesktop, keepFile } from '@/lib/desktop';
import { useT } from '@/lib/i18n';
import { cancelRender, createClipsDraft, makeVideo, type Step } from '@/lib/pipeline';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';
import { MOODS, type Aspect, type ClipItem } from '@/lib/types';

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}.${Math.floor((sec % 1) * 10)}`;

export default function CreateClips() {
  const t = useTheme();
  const tr = useT();
  const { settings: s } = useSettings();
  const [clips, setClips] = useState<(ClipItem & { thumb?: string })[]>([]);
  const [title, setTitle] = useState('');
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [fit, setFit] = useState<'cover' | 'fit'>('fit');
  const [music, setMusic] = useState<string>('none');
  const [musicVolume, setMusicVolume] = useState(0.5);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: 20, quality: 1 });
    if (r.canceled) return;
    if (isDesktop) {
      // copy each clip to the PC, then read its real length and a small preview picture
      setError(null);
      for (const [i, a] of r.assets.entries()) {
        try {
          const uri = await keepFile(a.uri, `clip${i + 1}`);
          const d = Math.max(0.5, (await PuppetRenderer.duration(uri).catch(() => 0)) || (a.duration ?? 10000) / 1000);
          const thumb = await PuppetRenderer.frameAt(uri, Math.min(1, d / 2), `/files/work/clipthumb_${Date.now()}_${i}.jpg`).catch(() => undefined);
          setClips((c) => [...c, { uri, duration: d, start: 0, end: d, text: '', volume: 1, thumb }]);
        } catch (e) { setError((e as Error).message); }
      }
      return;
    }
    const items = r.assets.map((a) => {
      const d = Math.max(0.5, (a.duration ?? 10000) / 1000);
      return { uri: a.uri, duration: d, start: 0, end: d, text: '', volume: 1, thumb: a.uri };
    });
    setClips((c) => [...c, ...items]);
  };

  const patch = (i: number, p: Partial<ClipItem>) => setClips((c) => c.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => setClips((c) => {
    const n = [...c]; const j = i + d;
    if (j < 0 || j >= n.length) return c;
    [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const total = clips.reduce((a, c) => a + (c.end - c.start), 0);

  const go = async () => {
    if (!canMakeVideos) { setError(tr('Videos are made in the Mia Studio Android app. In the browser you can write and edit the story.')); return; }
    if (!clips.length) { setError(tr('Add at least one video clip.')); return; }
    setError(null); setStep({ label: tr('Getting ready…'), progress: 0 });
    try {
      const p = await createClipsDraft(clips.map(({ thumb, ...c }) => c), { title: title.trim(), aspect, music, musicVolume, fit });
      await makeVideo(p.id, s, setStep);
      router.replace(`/video/${p.id}`);
    } catch (e) {
      const m = (e as Error).message;
      if (!/cancel/i.test(m)) setError(m);
    } finally {
      setStep(null);
    }
  };

  if (step) {
    return (
      <Screen>
        <KeepAwake />
        <View style={{ alignItems: 'center', marginTop: sp.xxl }}>
          <Icon name="movie-open-edit-outline" size={64} color={t.teal} />
          <T kind="title" center style={{ marginTop: sp.l }}>{tr(step.label)}</T>
          <T kind="display" center>{Math.round(step.progress * 100)}%</T>
        </View>
        <Progress value={step.progress} label={tr(step.label)} />
        <T kind="small" center>{tr('You can switch to other apps. The notification shows the progress.')}</T>
        <Button kind="secondary" icon="stop" title={tr('Stop')} onPress={cancelRender} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card tone="teal">
        <T kind="heading" color={t.onTealContainer}>{tr('Edit my clips')}</T>
        <T kind="small" color={t.onTealContainer}>{tr('Join your videos, cut the start and end, add captions and music, and fit them to Shorts, Reels or YouTube.')}</T>
      </Card>

      <Field label={tr('Title shown at the start (optional)')} value={title} onChangeText={setTitle} />

      <Section title={tr('Clips ({n}) · {time}', { n: clips.length, time: fmt(total) })}>
        {clips.map((c, i) => (
          <Card key={c.uri + i}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.m, marginBottom: sp.s }}>
              {c.thumb ? <Image source={{ uri: c.thumb }} style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: t.surface2 }} accessibilityIgnoresInvertColors /> : null}
              <T kind="label" style={{ flex: 1 }}>{tr('Clip {n}', { n: i + 1 })} · {fmt(c.end - c.start)}</T>
              <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityRole="button" accessibilityLabel={tr('Move clip {n} up', { n: i + 1 })} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: i === 0 ? 0.3 : 1 }}>
                <Icon name="arrow-up" />
              </Pressable>
              <Pressable onPress={() => move(i, 1)} disabled={i === clips.length - 1} accessibilityRole="button" accessibilityLabel={tr('Move clip {n} down', { n: i + 1 })} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: i === clips.length - 1 ? 0.3 : 1 }}>
                <Icon name="arrow-down" />
              </Pressable>
              <Pressable onPress={() => setClips((x) => x.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={tr('Remove clip {n}', { n: i + 1 })} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="delete-outline" color={t.danger} />
              </Pressable>
            </View>
            <Stepper label={tr('Start')} value={c.start} display={fmt(c.start)} step={0.5} min={0} max={Math.max(0, c.end - 0.5)} onChange={(v) => patch(i, { start: v })} />
            <Stepper label={tr('End')} value={c.end} display={fmt(c.end)} step={0.5} min={c.start + 0.5} max={c.duration} onChange={(v) => patch(i, { end: v })} />
            <Stepper label={tr('Clip sound')} value={c.volume} display={`${Math.round(c.volume * 100)}%`} step={0.25} min={0} max={1} onChange={(v) => patch(i, { volume: v })} />
            <Field label={tr('Caption for this clip (optional)')} value={c.text} onChangeText={(v) => patch(i, { text: v })} />
          </Card>
        ))}
        <Button kind="secondary" icon="video-plus" title={clips.length ? tr('Add more clips') : tr('Choose videos')} onPress={add} />
      </Section>

      <Choice label={tr('Screen shape')} value={aspect} onChange={setAspect}
        options={[
          { label: tr('Tall (Shorts, Reels)'), value: '9:16' as Aspect, icon: 'cellphone' },
          { label: tr('Wide (YouTube)'), value: '16:9' as Aspect, icon: 'television' },
          { label: tr('Square'), value: '1:1' as Aspect, icon: 'square-outline' },
        ]} />
      <Choice label={tr('If a clip has a different shape')} value={fit} onChange={setFit}
        options={[{ label: tr('Show all (blurred sides)'), value: 'fit' }, { label: tr('Fill the screen (crop)'), value: 'cover' }]} />
      <Choice label={tr('Background music')} value={music} onChange={setMusic}
        options={[{ label: tr('None'), value: 'none' }, ...MOODS.map((m) => ({ label: tr(m[0].toUpperCase() + m.slice(1)), value: m as string }))]} />
      {music !== 'none' && (
        <Stepper label={tr('Music volume')} value={musicVolume} display={`${Math.round(musicVolume * 100)}%`} step={0.1} min={0.1} max={1} onChange={setMusicVolume} />
      )}
      <Notice tone="teal" icon="music-note-outline">{tr('All music in Mia Studio is made by the app, so it is safe to use on YouTube without copyright claims.')}</Notice>

      {error && <Notice icon="alert-circle-outline">{error}</Notice>}
      <Button title={tr('Make video')} icon="movie-check-outline" onPress={go} disabled={!clips.length} />
    </Screen>
  );
}
