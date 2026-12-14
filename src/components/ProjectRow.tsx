import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Card, Icon, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { sp, useTheme } from '@/lib/theme';
import type { Project } from '@/lib/types';

export function ProjectRow({ p }: { p: Project }) {
  const t = useTheme();
  const tr = useT();
  const icon = p.mode === 'puppet' ? 'drama-masks' : p.mode === 'faceless' ? 'text-box-outline' : 'movie-open-edit-outline';
  const status = p.status === 'done' ? tr('Ready') : p.status === 'failed' ? tr('Needs attention') : p.status === 'rendering' ? tr('Making…') : tr('Draft');
  const color = p.status === 'done' ? t.success : p.status === 'failed' ? t.danger : t.sub;
  const mins = p.minutes >= 1 ? `${Math.round(p.minutes)} min` : `${Math.round(p.minutes * 60)} s`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.title}. ${status}. ${mins}`}
      onPress={() => router.push(p.status === 'done' ? `/video/${p.id}` : `/project/${p.id}`)}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: sp.m }}>
        <Icon name={icon} size={28} color={t.primary} />
        <View style={{ flex: 1 }}>
          <T kind="label" style={{ marginBottom: 2 }}>{p.title}</T>
          <T kind="small" color={color}>{status} · {p.aspect} · {mins}</T>
        </View>
        <Icon name="chevron-right" color={t.sub} />
      </Card>
    </Pressable>
  );
}
