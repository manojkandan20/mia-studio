import * as MediaLibrary from 'expo-media-library';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { Button, C, Card, Field, Hint, Label, Segmented, Toggle, s } from '@/components/ui';
import { deleteProject, getProject, saveProject } from '@/lib/projects';
import { loadSettings } from '@/lib/settings';
import type { Project } from '@/lib/types';
import { uploadToYouTube } from '@/lib/youtube';

export default function VideoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nav = useNavigation();
  const [p, setP] = useState<Project | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [tags, setTags] = useState('');
  const [kids, setKids] = useState(true);
  const [privacy, setPrivacy] = useState<'private' | 'unlisted' | 'public'>('private');
  const [busy, setBusy] = useState(false);
  const player = useVideoPlayer(p?.file ?? null, (pl) => { pl.loop = false; });

  useEffect(() => {
    (async () => {
      const proj = await getProject(id);
      const st = await loadSettings();
      if (!proj) { router.back(); return; }
      setP(proj); setTitle(proj.title); setDesc(proj.description); setTags(proj.tags.join(', '));
      setKids(st.madeForKids); setPrivacy(st.privacy);
      nav.setOptions({ title: proj.title.slice(0, 28) });
    })();
  }, [id, nav]);

  if (!p) return <View style={s.screen} />;
  const portrait = p.format === 'short';

  const upload = async () => {
    setBusy(true);
    try {
      const updated = { ...p, title, description: desc, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) };
      const yt = await uploadToYouTube(updated, { title, description: desc, tags: updated.tags, madeForKids: kids, privacy });
      const saved = { ...updated, youtubeId: yt };
      await saveProject(saved); setP(saved);
      Alert.alert('Uploaded! 🎉', privacy === 'private' ? 'Your video is on YouTube as Private. Check it in YouTube Studio, then make it Public.' : 'Your video is on YouTube.');
    } catch (e) {
      Alert.alert('Upload failed', (e as Error).message);
    } finally { setBusy(false); }
  };

  const saveToGallery = async () => {
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (!perm.granted) return;
    await MediaLibrary.saveToLibraryAsync(p.file);
    Alert.alert('Saved', 'The video is in your gallery.');
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View style={{ alignItems: 'center', marginBottom: 14 }}>
        <VideoView player={player} style={{ width: portrait ? 240 : '100%', aspectRatio: portrait ? 9 / 16 : 16 / 9, borderRadius: 16, backgroundColor: '#000' }} nativeControls />
      </View>

      {p.youtubeId ? (
        <Card style={{ borderColor: C.green }}>
          <Text style={s.label}>✅ Uploaded to YouTube</Text>
          <Button title="Open on YouTube" kind="secondary" onPress={() => Linking.openURL(`https://youtu.be/${p.youtubeId}`)} />
        </Card>
      ) : null}

      <Card>
        <Text style={s.h2}>Upload to YouTube</Text>
        <Field label="Title" value={title} onChangeText={setTitle} maxLength={100} />
        <Field label="Description" value={desc} onChangeText={setDesc} multiline />
        <Field label="Tags (comma separated)" value={tags} onChangeText={setTags} />
        <Toggle label="Made for kids" value={kids} onChange={setKids} hint="Required by law (COPPA) if the video is for children. Turns off comments and personalised ads." />
        <Label>Visibility</Label>
        <Segmented options={[{ label: 'Private', value: 'private' as const }, { label: 'Unlisted', value: 'unlisted' as const }, { label: 'Public', value: 'public' as const }]} value={privacy} onChange={setPrivacy} />
        <Button title={p.youtubeId ? 'Upload again' : 'Upload to YouTube'} kind="youtube" icon="▶" busy={busy} onPress={upload} />
        <Hint>Tip: upload as Private first and watch it in YouTube Studio. Add your own voice or edits to make every video special — YouTube may not pay for repetitive, mass-produced AI videos.</Hint>
      </Card>

      <Button title="Save to gallery" kind="secondary" icon="💾" onPress={saveToGallery} />
      <Button title="Share" kind="secondary" icon="📤" onPress={() => Sharing.shareAsync(p.file, { mimeType: 'video/mp4' })} />
      <Button title="Delete" kind="danger" onPress={() => Alert.alert('Delete video?', 'This removes it from your phone.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: async () => { await deleteProject(p.id); router.back(); } },
      ])} />
    </ScrollView>
  );
}
