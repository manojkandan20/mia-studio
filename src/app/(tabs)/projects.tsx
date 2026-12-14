import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ProjectRow } from '@/components/ProjectRow';
import { Button, Choice, Icon, Screen, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { listProjects } from '@/lib/projects';
import { sp, useTheme } from '@/lib/theme';
import type { Project } from '@/lib/types';

export default function Projects() {
  const t = useTheme();
  const tr = useT();
  const [all, setAll] = useState<Project[]>([]);
  const [filter, setFilter] = useState<'all' | 'done' | 'draft'>('all');
  useFocusEffect(useCallback(() => { listProjects().then(setAll); }, []));
  const shown = all.filter((p) => filter === 'all' || (filter === 'done' ? p.status === 'done' : p.status !== 'done'));
  return (
    <Screen>
      <Choice value={filter} onChange={setFilter} label={tr('Show')}
        options={[{ label: tr('All'), value: 'all' }, { label: tr('Ready'), value: 'done' }, { label: tr('Drafts'), value: 'draft' }]} />
      {shown.length === 0 ? (
        <View style={{ alignItems: 'center', paddingVertical: sp.xxl, gap: sp.m }}>
          <Icon name="movie-open-plus-outline" size={56} color={t.sub} />
          <T kind="heading" center>{tr('No videos here yet')}</T>
          <T kind="body" center color={t.sub}>{tr('Your videos and drafts will appear here.')}</T>
          <Button title={tr('Make a video')} icon="plus" onPress={() => router.push('/')} />
        </View>
      ) : shown.map((p) => <ProjectRow key={p.id} p={p} />)}
    </Screen>
  );
}
