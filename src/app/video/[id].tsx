import * as Clipboard from 'expo-clipboard';
import * as Media from 'expo-media-library';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Card, Chip, Icon, type IconName, Notice, Screen, Section, T, Toggle } from '@/components/ui';
import { isDesktop, revealFile } from '@/lib/desktop';
import { ask } from '@/lib/dialog';
import { useT } from '@/lib/i18n';
import { writeMeta, type Meta } from '@/lib/meta';
import { deleteProject, getProject, saveProject } from '@/lib/projects';
import { reportContent } from '@/lib/report';
import { useSettings } from '@/lib/settings';
import { shareTo, TARGETS } from '@/lib/share';
import { sp, useTheme } from '@/lib/theme';
import type { Project } from '@/lib/types';

function Player({ uri, wide }: { uri: string; wide: boolean }) {
  const player = useVideoPlayer(uri, (pl) => { pl.loop = false; });
  return (
    <VideoView player={player} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain"
      style={{ width: '100%', aspectRatio: wide ? 16 / 9 : 9 / 16, maxHeight: 520, borderRadius: 16, backgroundColor: '#000', alignSelf: 'center' }} />
  );
}

export default function VideoScreen() {
  const t = useTheme();
  const tr = useT();
  const { settings: s } = useSettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Project | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [checks, setChecks] = useState({ edited: false, kids: false, ai: false });

  useFocusEffect(useCallback(() => { getProject(id).then((x) => setP(x ?? null)); }, [id]));
  if (!p) return <Screen><T>{tr('Loading…')}</T></Screen>;
  if (!p.file) {
    return (
      <Screen>
        <Notice>{tr('This video has not been made yet.')}</Notice>
        <Button title={tr('Open the script')} onPress={() => router.replace(`/project/${p.id}`)} />
      </Screen>
    );
  }

  const share = async (target: (typeof TARGETS)[number]) => {
    try {
      const r = await shareTo(p, target);
      setNote(r === 'not_installed'
        ? tr('{app} is not installed on this phone. Use "More apps" instead.', { app: target.label })
        : isDesktop
          ? (target.id === 'more'
            ? tr('Your video is shown in File Explorer. Title and description are copied.')
            : tr('{app} opened in your browser and your video is shown in File Explorer. Drag the video into {app}, then paste the title and description (they are copied).', { app: target.label }))
          : tr('Title and description are copied. Paste them in {app}.', { app: target.label }));
    } catch (e) { setNote((e as Error).message); }
  };

  const save = async () => {
    if (isDesktop) { await revealFile(p.file).catch((e) => setNote((e as Error).message)); return; }
    try {
      const perm = await Media.requestPermissionsAsync(true);
      if (!perm.granted) { setNote(tr('Allow access to photos and videos to save to the gallery.')); return; }
      await Media.Asset.create(p.file!);
      setNote(tr('Saved to your gallery.'));
    } catch (e) { setNote(tr('Could not save: {msg}', { msg: (e as Error).message })); }
  };

  const makeMeta = async () => {
    setMetaBusy(true);
    try { setMeta(await writeMeta(p, s)); } catch (e) { setNote((e as Error).message); } finally { setMetaBusy(false); }
  };
  const pickTitle = async (title: string) => {
    const d = { ...p, title };
    if (meta) { d.description = `${meta.description}`.trim(); d.tags = meta.tags; }
    await saveProject(d); setP(d);
    await Clipboard.setStringAsync(title);
    setNote(tr('Title saved and copied.'));
  };
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); setNote(tr('Copied.')); };

  const report = () => ask(tr('Report this video'), tr('Tell us if the AI made something wrong, harmful or not suitable for children.'), [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('Not suitable for children'), onPress: () => reportContent(p, 'not suitable for children', s).then((r) => r === 'sent' && setNote(tr('Thank you. We will look at it.'))) },
    { text: tr('Wrong or harmful'), onPress: () => reportContent(p, 'wrong or harmful', s).then((r) => r === 'sent' && setNote(tr('Thank you. We will look at it.'))) },
  ]);

  const remove = () => ask(tr('Delete this video?'), isDesktop ? tr('The video and its script are removed from this computer.') : tr('The video and its script are removed from this phone.'), [
    { text: tr('Cancel'), style: 'cancel' },
    { text: tr('Delete'), style: 'destructive', onPress: async () => { await deleteProject(p.id); router.back(); } },
  ]);

  return (
    <Screen>
      {(Platform.OS !== 'web' || isDesktop) && <Player uri={p.file} wide={p.aspect === '16:9'} />}
      <T kind="title" style={{ marginTop: sp.m }}>{p.title}</T>
      {note && <View style={{ marginTop: sp.s }}><Notice tone="teal" icon="check-circle-outline">{note}</Notice></View>}

      <Section title={tr('Before you post')}>
        <Card>
          <Toggle label={tr('I watched it and made it my own')} value={checks.edited} onChange={(v) => setChecks({ ...checks, edited: v })}
            hint={tr('YouTube does not pay for repetitive or mass-produced videos.')} />
          {p.mode === 'puppet' && (
            <Toggle label={tr('I will mark it "Made for kids" on YouTube')} value={checks.kids} onChange={(v) => setChecks({ ...checks, kids: v })}
              hint={tr('Required by law (COPPA) for videos made for children.')} />
          )}
          {p.mode !== 'clips' && (
            <Toggle label={tr('I will tick "Altered or synthetic content" if it looks real')} value={checks.ai} onChange={(v) => setChecks({ ...checks, ai: v })}
              hint={tr('Cartoons and puppets usually do not need it; realistic AI pictures do.')} />
          )}
        </Card>
      </Section>

      <Section title={tr('Share')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sp.s }}>
          {TARGETS.map((x) => (
            <Pressable key={x.id} onPress={() => share(x)} accessibilityRole="button" accessibilityLabel={tr('Share to {app}', { app: x.label })}
              style={({ pressed }) => ({ flexBasis: '30%', flexGrow: 1, minHeight: 80, borderRadius: 16, borderWidth: 1.5, borderColor: t.line, backgroundColor: pressed ? t.surface2 : t.surface, alignItems: 'center', justifyContent: 'center', padding: sp.s })}>
              <Icon name={x.icon as IconName} size={30} color={x.id === 'more' ? t.sub : x.color} />
              <T kind="small" color={t.ink} center>{tr(x.label)}</T>
            </Pressable>
          ))}
        </View>
        <T kind="small" style={{ marginTop: sp.s }}>{isDesktop
          ? tr('The site opens in your browser and the video is shown in File Explorer. Title and description are copied, ready to paste.')
          : tr('The app opens with your video. Title and description are copied, ready to paste.')}</T>
        <Button kind="secondary" icon={isDesktop ? 'folder-open-outline' : 'download'} title={isDesktop ? tr('Show in folder') : tr('Save to gallery')} onPress={save} />
      </Section>

      <Section title={tr('Title, description and hashtags')}>
        {!meta ? (
          <Button kind="secondary" icon="auto-fix" busy={metaBusy} title={tr('Write them for me')} onPress={makeMeta} />
        ) : (
          <>
            <T kind="label" style={{ marginBottom: sp.s }}>{tr('Pick a title')}</T>
            <View style={{ gap: sp.s, marginBottom: sp.m }}>
              {meta.titles.map((x) => <Chip key={x} label={x} icon="format-title" onPress={() => pickTitle(x)} />)}
            </View>
            <Card>
              <T kind="body">{meta.description}</T>
              <T kind="small" style={{ marginTop: sp.s }}>{meta.hashtags.join(' ')}</T>
            </Card>
            <Button kind="secondary" icon="content-copy" title={tr('Copy description and hashtags')} onPress={() => copy(`${meta.description}\n\n${meta.hashtags.join(' ')}`)} />
            <Button kind="quiet" icon="tag-outline" title={tr('Copy tags')} onPress={() => copy(meta.tags.join(', '))} />
          </>
        )}
      </Section>

      <Section title={tr('More')}>
        <Button kind="secondary" icon="image-edit-outline" title={tr('Make a thumbnail')} onPress={() => router.push(`/thumbnail/${p.id}`)} />
        {p.mode !== 'clips' && <Button kind="secondary" icon="pencil" title={tr('Edit and make again')} onPress={() => router.push(`/project/${p.id}`)} />}
        <Button kind="quiet" icon="flag-outline" title={tr('Report a problem with this video')} onPress={report} />
        <Button kind="quiet" icon="delete-outline" title={tr('Delete video')} onPress={remove} />
      </Section>
    </Screen>
  );
}
