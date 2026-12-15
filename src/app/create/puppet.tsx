import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Button, Card, Chip, Choice, Field, Icon, Notice, Progress, Screen, Section, T, Toggle } from '@/components/ui';
import { keepFile } from '@/lib/desktop';
import { useT } from '@/lib/i18n';
import { createPuppetDraft } from '@/lib/pipeline';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';
import { LANGUAGES, PUPPET_LENGTHS, type Aspect } from '@/lib/types';

const STARTERS = [
  'Mia and Arjun find a lost puppy and help it get home',
  'A greedy monkey learns to share bananas',
  'The tortoise and the rabbit race again',
  'Arjun is scared of the dark, and an owl helps him',
  'Mia learns why we should not waste water',
  'Counting animals on Grandpa\'s farm',
];

export default function CreatePuppet() {
  const t = useTheme();
  const tr = useT();
  const { settings: s } = useSettings();
  const params = useLocalSearchParams<{ idea?: string }>();
  const [idea, setIdea] = useState(params.idea ?? '');
  const [minutes, setMinutes] = useState<number>(3);
  const [aspect, setAspect] = useState<Aspect>('16:9');
  const [language, setLanguage] = useState(s.language);
  const [useHosts, setUseHosts] = useState(true);
  const [own, setOwn] = useState<{ name: string; image: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pickLength = (m: number) => {
    setMinutes(m);
    if (m > 3 && aspect === '9:16') setAspect('16:9');
  };

  const addCharacter = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (r.canceled || !r.assets[0]) return;
    const image = await keepFile(r.assets[0].uri, 'puppet');
    setOwn((o) => [...o, { name: `${tr('Friend')} ${o.length + 1}`, image }]);
  };

  const go = async () => {
    if (!idea.trim()) { setError(tr('Write what the story is about first.')); return; }
    setError(null); setBusy(tr('Writing the story…'));
    try {
      const p = await createPuppetDraft({ idea: idea.trim(), minutes, aspect, language, useHosts, customCharacters: own }, s, (st) => setBusy(st.label));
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
          <Icon name="drama-masks" size={64} color={t.primary} />
          <T kind="title" center style={{ marginTop: sp.l }}>{busy}</T>
          <T kind="body" center color={t.sub}>
            {minutes >= 10 ? tr('Long shows are written in parts. This can take a minute or two.') : tr('This usually takes under a minute.')}
          </T>
        </View>
        <Progress value={0.5} label={busy} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card tone="primary">
        <T kind="heading" color={t.onPrimaryContainer}>{tr('Mia & Arjun puppet show')}</T>
        <T kind="small" color={t.onPrimaryContainer}>
          {tr('Mia and Arjun open the curtain, tell your story to the children with the other puppets, and say goodbye with the lesson.')}
        </T>
      </Card>

      <Field label={tr('What is the story about?')} value={idea} onChangeText={setIdea} multiline
        placeholder={tr('e.g. A little elephant who is afraid of water learns to swim')}
        hint={tr('Name the animals, the place and the lesson. The story will follow your idea.')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sp.s, marginBottom: sp.l }}>
        {STARTERS.map((x) => <Chip key={x} label={tr(x)} icon="lightbulb-on-outline" onPress={() => setIdea(tr(x))} />)}
      </View>

      <Choice label={tr('How long?')} value={minutes} onChange={pickLength}
        options={PUPPET_LENGTHS.map((m) => ({ label: tr('{n} min', { n: m }), value: m as number }))} />
      {minutes >= 15 && (
        <Notice>{tr('Long shows take a while to make (about {n} minutes on most phones). Keep the phone charging; you can use other apps meanwhile.', { n: Math.round(minutes * 1.5) })}</Notice>
      )}

      <Choice label={tr('Screen shape')} value={aspect} onChange={setAspect}
        options={[
          { label: tr('Wide (YouTube)'), value: '16:9' as Aspect, icon: 'television' },
          ...(minutes <= 3 ? [{ label: tr('Tall (Shorts, Reels)'), value: '9:16' as Aspect, icon: 'cellphone' as const }] : []),
          { label: tr('Square'), value: '1:1' as Aspect, icon: 'square-outline' },
        ]} />

      <Choice label={tr('Voice and caption language')} value={language} onChange={setLanguage}
        options={LANGUAGES.map((l) => ({ label: l.native, value: l.code }))} />

      <Toggle label={tr('Mia & Arjun present the show')} value={useHosts} onChange={setUseHosts}
        hint={tr('They stand beside the stage and talk to the children.')} />

      <Section title={tr('Your own puppets (optional)')}>
        <T kind="small" style={{ marginBottom: sp.s }}>{tr('Add a picture of a toy or a drawing. The background is removed and it joins the show.')}</T>
        {own.map((c, i) => (
          <Card key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: sp.m }}>
            <Image source={{ uri: c.image }} style={{ width: 56, height: 56, borderRadius: 12 }} accessibilityIgnoresInvertColors />
            <View style={{ flex: 1 }}>
              <Field label={tr('Name')} value={c.name} onChangeText={(v) => setOwn((o) => o.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
            </View>
            <Pressable onPress={() => setOwn((o) => o.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={tr('Remove {name}', { name: c.name })}
              style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" color={t.danger} />
            </Pressable>
          </Card>
        ))}
        {own.length < 3 && <Button kind="secondary" icon="image-plus" title={tr('Add a puppet from photos')} onPress={addCharacter} />}
      </Section>

      {error && <Notice tone="warn" icon="alert-circle-outline">{error}</Notice>}
      <Button title={tr('Write the story')} icon="pencil" onPress={go} hint={tr('You can read and change the story before the video is made.')} />
    </Screen>
  );
}
