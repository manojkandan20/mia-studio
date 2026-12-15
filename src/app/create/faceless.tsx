import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Button, Card, Choice, Field, Icon, Notice, Progress, Screen, T } from '@/components/ui';
import { keepFile } from '@/lib/desktop';
import { useT } from '@/lib/i18n';
import { createFacelessDraft } from '@/lib/pipeline';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';
import { FACELESS_LENGTHS, LANGUAGES, type Aspect, type FacelessRequest } from '@/lib/types';

export default function CreateFaceless() {
  const t = useTheme();
  const tr = useT();
  const { settings: s } = useSettings();
  const params = useLocalSearchParams<{ topic?: string }>();
  const [source, setSource] = useState<'topic' | 'script'>('topic');
  const [topic, setTopic] = useState(params.topic ?? '');
  const [script, setScript] = useState('');
  const [minutes, setMinutes] = useState<number>(1);
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [language, setLanguage] = useState(s.language);
  const [tone, setTone] = useState<FacelessRequest['tone']>('fun');
  const [visuals, setVisuals] = useState<FacelessRequest['visuals']>('ai');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 30, quality: 0.9 });
    if (r.canceled) return;
    const kept = await Promise.all(r.assets.map((a, i) => keepFile(a.uri, `photo${i + 1}`)));
    setPhotos((p) => [...p, ...kept].slice(0, 30));
  };

  const go = async () => {
    const text = source === 'script' ? script.trim() : topic.trim();
    if (!text) { setError(source === 'script' ? tr('Paste or write your script first.') : tr('Write a topic first.')); return; }
    if (visuals === 'photos' && !photos.length) { setError(tr('Add at least one photo, or choose another picture option.')); return; }
    setError(null); setBusy(tr('Writing the script…'));
    try {
      const p = await createFacelessDraft({
        topic: source === 'script' ? (topic.trim() || script.split('\n')[0].slice(0, 60)) : topic.trim(),
        ownScript: source === 'script' ? script : '', minutes, aspect, language, tone, visuals, photos,
      }, s, (st) => setBusy(st.label));
      router.replace(`/project/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (busy) {
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: sp.xxl }}>
          <Icon name="text-box-outline" size={64} color={t.purple} />
          <T kind="title" center style={{ marginTop: sp.l }}>{busy}</T>
        </View>
        <Progress value={0.5} label={busy} />
      </Screen>
    );
  }

  const lenLabel = (m: number) => (m < 1 ? tr('{n} sec', { n: m * 60 }) : tr('{n} min', { n: m }));

  return (
    <Screen>
      <Card tone="purple">
        <T kind="heading" color={t.onPurpleContainer}>{tr('Faceless video')}</T>
        <T kind="small" color={t.onPurpleContainer}>{tr('A voice reads the script over pictures with big word-by-word captions. Great for facts, stories, tips and motivation.')}</T>
      </Card>

      <Choice label={tr('Start from')} value={source} onChange={setSource}
        options={[{ label: tr('A topic'), value: 'topic', icon: 'lightbulb-on-outline' }, { label: tr('My own script'), value: 'script', icon: 'script-text-outline' }]} />

      {source === 'topic' ? (
        <Field label={tr('Topic')} value={topic} onChangeText={setTopic} placeholder={tr('e.g. 5 surprising facts about the moon')}
          hint={tr('Be specific. "Why cats sleep so much" works better than "cats".')} />
      ) : (
        <>
          <Field label={tr('Title (optional)')} value={topic} onChangeText={setTopic} />
          <Field label={tr('Your script')} value={script} onChangeText={setScript} multiline
            hint={tr('Each line or sentence becomes one picture with captions.')} />
        </>
      )}

      {source === 'topic' && (
        <>
          <Choice label={tr('How long?')} value={minutes} onChange={setMinutes}
            options={FACELESS_LENGTHS.map((m) => ({ label: lenLabel(m), value: m as number }))} />
          <Choice label={tr('Tone')} value={tone} onChange={setTone}
            options={[
              { label: tr('Fun'), value: 'fun' }, { label: tr('Calm'), value: 'calm' },
              { label: tr('Dramatic'), value: 'dramatic' }, { label: tr('Informative'), value: 'informative' },
            ]} />
        </>
      )}

      <Choice label={tr('Screen shape')} value={aspect} onChange={setAspect}
        options={[
          { label: tr('Tall (Shorts, Reels)'), value: '9:16' as Aspect, icon: 'cellphone' },
          { label: tr('Wide (YouTube)'), value: '16:9' as Aspect, icon: 'television' },
          { label: tr('Square'), value: '1:1' as Aspect, icon: 'square-outline' },
        ]} />

      <Choice label={tr('Voice and caption language')} value={language} onChange={setLanguage}
        options={LANGUAGES.map((l) => ({ label: l.native, value: l.code }))} />

      <Choice label={tr('Pictures')} value={visuals} onChange={setVisuals}
        options={[
          { label: tr('AI pictures'), value: 'ai', icon: 'creation' },
          { label: tr('My photos'), value: 'photos', icon: 'image-multiple' },
          { label: tr('Colour backgrounds'), value: 'colors', icon: 'palette' },
        ]} />
      {visuals === 'ai' && <Notice tone="primary" icon="gift-outline">{tr('2 videos with AI pictures are free every day. After that, watch a short ad to unlock more.')}</Notice>}
      {visuals === 'photos' && (
        <View style={{ marginBottom: sp.l }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sp.s, marginBottom: sp.s }}>
            {photos.map((u, i) => <Image key={u + i} source={{ uri: u }} style={{ width: 64, height: 64, borderRadius: 10 }} accessibilityLabel={tr('Photo {n}', { n: i + 1 })} />)}
          </View>
          <Button kind="secondary" icon="image-plus" title={photos.length ? tr('Add more photos ({n} added)', { n: photos.length }) : tr('Choose photos')} onPress={pick} />
          {photos.length > 0 && <Button kind="quiet" title={tr('Clear photos')} onPress={() => setPhotos([])} />}
        </View>
      )}

      {error && <Notice icon="alert-circle-outline">{error}</Notice>}
      <Button title={source === 'script' ? tr('Prepare my script') : tr('Write the script')} icon="pencil" onPress={go}
        hint={tr('You can read and change every line before the video is made.')} />
    </Screen>
  );
}
