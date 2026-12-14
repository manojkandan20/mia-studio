import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Button, C, Card, s } from '@/components/ui';
import { listProjects } from '@/lib/projects';
import { loadSettings } from '@/lib/settings';
import type { Project } from '@/lib/types';

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [hasKey, setHasKey] = useState(true);

  useFocusEffect(
    useCallback(() => {
      listProjects().then(setProjects);
      loadSettings().then((st) => setHasKey(!!st.geminiKey));
    }, []),
  );

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.pad}
      data={projects}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={
        <View>
          <Card style={{ backgroundColor: '#FFE8D2', borderColor: '#FFD1A8' }}>
            <Text style={s.h1}>Make cartoon videos 🎬</Text>
            <Text style={s.body}>Type an idea. Mia Studio writes the story, draws the characters, gives each one a voice, adds music, and makes the video. All on your phone, for free.</Text>
            <View style={{ height: 10 }} />
            <Button title="Create new videos" icon="✨" onPress={() => router.push('/create')} />
            <Button title="Settings" kind="secondary" icon="⚙️" onPress={() => router.push('/settings')} />
          </Card>
          {!hasKey && (
            <Card style={{ borderColor: C.blue }}>
              <Text style={s.label}>Tip: add a free Gemini key</Text>
              <Text style={s.hint}>Without a key the app uses its simple offline story writer. With a free key from aistudio.google.com you get full, unique stories in any length. Add it in Settings.</Text>
            </Card>
          )}
          <Text style={[s.h2, { marginTop: 6 }]}>{projects.length ? 'Your videos' : 'No videos yet'}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Link href={{ pathname: '/video/[id]', params: { id: item.id } }} asChild>
          <Pressable accessibilityRole="button">
            <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 34, marginRight: 12 }}>{item.format === 'short' ? '📱' : '🖥️'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.label} numberOfLines={2}>{item.title}</Text>
                <Text style={s.hint}>
                  {new Date(item.createdAt).toLocaleString()} · {item.story.characters.length} characters
                  {item.youtubeId ? ' · ✅ on YouTube' : ''}
                </Text>
              </View>
            </Card>
          </Pressable>
        </Link>
      )}
    />
  );
}
