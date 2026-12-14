import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { File } from 'expo-file-system';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import PuppetRenderer from '../../modules/puppet-renderer';
import { Button, C, Card, Field, Hint, Label, Segmented, Toggle, s } from '@/components/ui';
import { generateVideos, type Step } from '@/lib/pipeline';
import { workDir } from '@/lib/projects';
import { loadSettings, type Settings } from '@/lib/settings';
import type { Format } from '@/lib/types';

const IDEAS = [
  'A shy little elephant learns to make friends at school',
  'Mia and Arjun find a lost puppy in the rain',
  'Five animal friends build a treehouse together',
  'A brave rabbit goes on a trip to the moon',
];

function KeepAwake() { useKeepAwake(); return null; }

export default function Create() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [idea, setIdea] = useState('');
  const [count, setCount] = useState(1);
  const [minutes, setMinutes] = useState(1);
  const [format, setFormat] = useState<Format>('short');
  const [mainCast, setMainCast] = useState(true);
  const [custom, setCustom] = useState<{ name: string; image: string }[]>([]);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState('');
  const running = useRef(false);

  useEffect(() => { loadSettings().then(setSettings); }, []);

  const [newName, setNewName] = useState('');
  const pickCharacter = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    const uri = r.assets[0].uri;
    setCustom((c) => [...c, { name: newName.trim() || `Friend ${c.length + 1}`, image: uri }]);
    setNewName('');
  };

  const start = async () => {
    if (!settings || running.current) return;
    if (idea.trim().length < 4) { setError('Please type an idea or title first.'); return; }
    if (format === 'short' && minutes > 3) { setError('YouTube Shorts can be at most 3 minutes. Choose "Long video" or fewer minutes.'); return; }
    setError(''); running.current = true;
    try {
      // the user's own pictures: cut out the background so they can be animated
      const prepared: { name: string; image: string }[] = [];
      for (const c of custom) {
        setStep({ video: 1, of: count, label: `Cutting out ${c.name}…`, progress: 0 });
        const out = new File(workDir(), `custom_${Date.now()}.png`);
        prepared.push({ name: c.name, image: 'file://' + (await PuppetRenderer.removeBackground(c.image, out.uri)) });
      }
      const made = await generateVideos(
        { idea: idea.trim(), count, minutes, format, useMainCast: mainCast, customCharacters: prepared, language: settings.language },
        settings,
        setStep,
      );
      setStep(null);
      router.replace(made.length === 1 ? { pathname: '/video/[id]', params: { id: made[0].id } } : '/');
    } catch (e) {
      setError((e as Error).message);
      setStep(null);
    } finally {
      running.current = false;
    }
  };

  if (step) {
    return (
      <View style={[s.screen, s.pad, { justifyContent: 'center' }]}>
        <KeepAwake />
        <Card>
          <Text style={s.h2}>Making video {step.video} of {step.of}</Text>
          <Text style={s.body}>{step.label}</Text>
          <View style={{ height: 14, backgroundColor: '#F3E9DA', borderRadius: 7, marginTop: 14, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(step.progress * 100)}%`, height: '100%', backgroundColor: C.primary }} />
          </View>
          <Hint>{Math.round(step.progress * 100)}% · Keep the app open. A 1-minute video takes a few minutes on most phones.</Hint>
          <View style={{ height: 10 }} />
          <Button title="Cancel" kind="secondary" onPress={() => PuppetRenderer.cancel()} />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Field label="Your idea or title" placeholder="e.g. A little lion who is scared of the dark" value={idea} onChangeText={setIdea} multiline />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 12 }}>
        {IDEAS.map((i) => (
          <Pressable key={i} onPress={() => setIdea(i)} style={{ backgroundColor: '#fff', borderColor: C.line, borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, margin: 3 }}>
            <Text style={{ color: C.sub, fontSize: 12.5 }}>{i}</Text>
          </Pressable>
        ))}
      </View>

      <Label>Type of video</Label>
      <Segmented<Format> options={[{ label: '📱 Short (9:16)', value: 'short' }, { label: '🖥️ Long (16:9)', value: 'long' }]} value={format} onChange={setFormat} />

      <Label>Length of each video</Label>
      <Segmented<number> options={[{ label: '1 min', value: 1 }, { label: '2 min', value: 2 }, { label: '3 min', value: 3 }, { label: '5 min', value: 5 }]} value={minutes} onChange={setMinutes} />

      <Label>How many different videos</Label>
      <Segmented<number> options={[1, 2, 3, 5].map((n) => ({ label: String(n), value: n }))} value={count} onChange={setCount} />
      <Hint>Each video gets its own story, so your channel stays varied.</Hint>
      <View style={{ height: 12 }} />

      <Card>
        <Toggle label="Use Mia & Arjun" value={mainCast} onChange={setMainCast} hint="Your channel's main characters appear in every story." />
        <Label>Your own characters (optional)</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {custom.map((c, i) => (
            <Pressable key={i} onLongPress={() => setCustom((x) => x.filter((_, k) => k !== i))} style={{ alignItems: 'center', margin: 4 }}>
              <Image source={{ uri: c.image }} style={{ width: 64, height: 64, borderRadius: 12 }} />
              <Text style={s.hint}>{c.name}</Text>
            </Pressable>
          ))}
        </View>
        <Field label="Name for the next picture" value={newName} onChangeText={setNewName} placeholder="e.g. Tiger Tom" />
        <Button title="Add a character picture" kind="secondary" icon="🖼️" onPress={pickCharacter} />
        <Hint>Use a picture of one character on a plain background. Long-press to remove. New animals and friends are drawn automatically from the story.</Hint>
      </Card>

      {!settings?.geminiKey && <Hint>No Gemini key: stories will come from the simple offline writer (about 1 minute each). Add a free key in Settings for full stories.</Hint>}
      {error ? <Text style={{ color: C.red, fontWeight: '700', marginVertical: 8 }}>{error}</Text> : null}
      <Button title={count > 1 ? `Make ${count} videos` : 'Make my video'} icon="🎬" onPress={start} disabled={!settings} />
    </ScrollView>
  );
}
