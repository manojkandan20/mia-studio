import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeepAwake } from '@/components/KeepAwake';
import { Button, Card, Choice, Field, Icon, Notice, Progress, Screen, Section, T } from '@/components/ui';
import { freeAiLeft, showRewarded, consumeFreeAi } from '@/lib/ads';
import { ask } from '@/lib/dialog';
import { canMakeVideos } from '@/lib/desktop';
import { useT } from '@/lib/i18n';
import { cancelRender, makeVideo, type Step } from '@/lib/pipeline';
import { deleteProject, getProject, saveProject } from '@/lib/projects';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';
import { LANGUAGES, MOODS, type Project } from '@/lib/types';

/** True when making this video will call the AI picture service (the costly part we ask an ad for). */
function needsAiPictures(p: Project) {
  if (p.mode === 'faceless') return p.visuals === 'ai' && !!p.story?.scenes.some((sc) => sc.beats.some((b) => !b.image));
  if (p.mode === 'puppet') return !!p.story?.characters.some((c) => !c.image && c.id !== 'mia' && c.id !== 'arjun');
  return false;
}

export default function ProjectScreen() {
  const t = useTheme();
  const tr = useT();
  const { settings: s } = useSettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Project | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number>(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { getProject(id).then((x) => setP(x ?? null)); }, [id]);

  /** Every edit is saved shortly after typing stops, so nothing is lost. */
  const edit = (fn: (d: Project) => void) => {
    setP((cur) => {
      if (!cur) return cur;
      const d: Project = JSON.parse(JSON.stringify(cur));
      fn(d);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => saveProject(d), 600);
      return d;
    });
  };

  if (!p) return <Screen><T>{tr('Loading…')}</T></Screen>;
  const story = p.story;
  const lines = story?.scenes.reduce((a, sc) => a + sc.beats.length, 0) ?? 0;

  const make = async () => {
    if (!canMakeVideos) { setError(tr('Videos are made in the Mia Studio Android app. In the browser you can write and edit the story.')); return; }
    if (saveTimer.current) { clearTimeout(saveTimer.current); await saveProject(p); }
    if (needsAiPictures(p)) {
      if ((await freeAiLeft()) > 0) await consumeFreeAi();
      else {
        const ok = await new Promise<boolean>((res) => ask(
          tr('Unlock AI pictures'),
          tr('You have used today\'s 2 free videos with AI pictures. Watch a short ad to make this one, or come back tomorrow.'),
          [{ text: tr('Not now'), style: 'cancel', onPress: () => res(false) }, { text: tr('Watch ad'), onPress: () => res(true) }],
        ));
        if (!ok || !(await showRewarded())) return;
      }
    }
    setError(null); setStep({ label: tr('Getting ready…'), progress: 0 });
    try {
      await makeVideo(p.id, s, setStep);
      router.replace(`/video/${p.id}`);
    } catch (e) {
      const m = (e as Error).message;
      if (!/cancel/i.test(m)) setError(m);
      setP((await getProject(p.id)) ?? p);
    } finally {
      setStep(null);
    }
  };

  const remove = () => ask(tr('Delete this draft?'), tr('This cannot be undone.'), [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('Delete'), style: 'destructive', onPress: async () => { await deleteProject(p.id); router.back(); } },
  ]);

  if (step) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Making your video') }} />
        <KeepAwake />
        <View style={{ alignItems: 'center', marginTop: sp.xxl }}>
          <Icon name={p.mode === 'puppet' ? 'drama-masks' : 'movie-open-outline'} size={64} color={t.primary} />
          <T kind="title" center style={{ marginTop: sp.l }}>{tr(step.label)}</T>
          <T kind="display" center>{Math.round(step.progress * 100)}%</T>
        </View>
        <Progress value={step.progress} label={tr(step.label)} />
        <T kind="small" center style={{ marginBottom: sp.l }}>
          {p.minutes >= 10 ? tr('Long videos take a while. Keep the phone charging. You can use other apps; the notification shows the progress.') : tr('You can switch to other apps. The notification shows the progress.')}
        </T>
        <Button kind="secondary" icon="stop" title={tr('Stop')} onPress={cancelRender} />
      </Screen>
    );
  }

  const speakers = story?.characters ?? [];
  const speakerOptions = [{ label: tr('Narrator'), value: 'narrator' }, ...speakers.map((c) => ({ label: c.name, value: c.id }))];

  return (
    <Screen>
      <Stack.Screen options={{ title: p.mode === 'faceless' ? tr('Script') : tr('Story') }} />
      {p.error && <Notice icon="alert-circle-outline">{tr(p.error)}</Notice>}
      {error && <Notice icon="alert-circle-outline">{!canMakeVideos ? error : tr('The video could not be made: {msg}', { msg: error })}</Notice>}

      <Field label={tr('Title')} value={p.title} onChangeText={(v) => edit((d) => { d.title = v; if (d.story) d.story.title = v; })} />

      {p.mode !== 'clips' && story && (
        <>
          <T kind="small" style={{ marginBottom: sp.s }}>
            {tr('{n} lines · about {m} min', { n: lines, m: p.minutes < 1 ? '<1' : Math.round(p.minutes) })}
            {p.mode === 'puppet' ? ' · ' + speakers.map((c) => c.name).join(', ') : ''}
          </T>
          <Choice label={tr('Voice and caption language')} value={p.language} onChange={(v) => edit((d) => { d.language = v; })}
            options={LANGUAGES.map((l) => ({ label: l.native, value: l.code }))} />
          <Choice label={tr('Music')} value={story.music} onChange={(v) => edit((d) => { d.story!.music = v; })}
            options={[...MOODS.map((m) => ({ label: tr(m[0].toUpperCase() + m.slice(1)), value: m as string })), { label: tr('None'), value: 'none' }]} />

          <Section title={tr('Scenes')}>
            <T kind="small" style={{ marginBottom: sp.s }}>{tr('Tap a scene to read and change its lines. Making it your own keeps your channel safe on YouTube.')}</T>
            {story.scenes.map((sc, si) => (
              <Card key={si}>
                <Pressable onPress={() => setOpen(open === si ? -1 : si)} accessibilityRole="button" accessibilityState={{ expanded: open === si }} aria-expanded={open === si}
                  style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: sp.s }}>
                  <T kind="label" style={{ flex: 1 }}>{tr('Scene {n}', { n: si + 1 })}{sc.title ? ` · ${sc.title}` : ''} ({sc.beats.length})</T>
                  <Icon name={open === si ? 'chevron-up' : 'chevron-down'} />
                </Pressable>
                {open === si && sc.beats.map((b, bi) => (
                  <View key={bi} style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: sp.m, marginTop: sp.s }}>
                    {p.mode === 'puppet' && (
                      <Choice label={tr('Who says it')} value={b.speaker} onChange={(v) => edit((d) => { d.story!.scenes[si].beats[bi].speaker = v; })} options={speakerOptions} />
                    )}
                    <Field label={tr('Line {n}', { n: bi + 1 })} value={b.text} multiline
                      onChangeText={(v) => edit((d) => { d.story!.scenes[si].beats[bi].text = v; })} />
                    {p.mode === 'faceless' && p.visuals === 'ai' && (
                      <Field label={tr('Picture shows')} value={b.imagePrompt ?? ''} onChangeText={(v) => edit((d) => {
                        const x = d.story!.scenes[si].beats[bi]; x.imagePrompt = v; x.image = undefined;
                      })} />
                    )}
                    <View style={{ flexDirection: 'row', gap: sp.s }}>
                      <Button kind="quiet" icon="plus" title={tr('Add line after')} style={{ flex: 1 }} onPress={() => edit((d) => {
                        d.story!.scenes[si].beats.splice(bi + 1, 0, { ...b, text: '', image: undefined, actions: {} });
                      })} />
                      {sc.beats.length > 1 && (
                        <Button kind="quiet" icon="delete-outline" title={tr('Remove')} style={{ flex: 1 }} onPress={() => edit((d) => { d.story!.scenes[si].beats.splice(bi, 1); })} />
                      )}
                    </View>
                  </View>
                ))}
              </Card>
            ))}
          </Section>
        </>
      )}

      {needsAiPictures(p) && <Notice tone="primary" icon="creation">{tr('This video uses AI pictures. 2 are free every day; after that a short ad unlocks one more.')}</Notice>}
      <Button title={p.file ? tr('Make the video again') : tr('Make video')} icon="movie-open-play-outline" onPress={make} />
      {p.file && <Button kind="secondary" icon="play-circle-outline" title={tr('Watch the last version')} onPress={() => router.push(`/video/${p.id}`)} />}
      <Button kind="quiet" icon="delete-outline" title={tr('Delete draft')} onPress={remove} />
    </Screen>
  );
}
