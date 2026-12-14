import { MaterialCommunityIcons } from '@expo/vector-icons';
import Tabs from 'expo-router/js-tabs';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

export default function TabsLayout() {
  const t = useTheme();
  const tr = useT();
  // eslint-disable-next-line react/display-name
  const icon = (name: keyof typeof MaterialCommunityIcons.glyphMap) => ({ color, size }: { color: any; size: number }) =>
    <MaterialCommunityIcons name={name} color={color} size={size} />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: t.bg },
        headerTitleStyle: { fontWeight: '800', color: t.ink },
        headerShadowVisible: false,
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.sub,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line, minHeight: 64 },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '700' },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('Create'), headerTitle: 'Mia Studio', tabBarIcon: icon('plus-circle') }} />
      <Tabs.Screen name="projects" options={{ title: tr('My videos'), tabBarIcon: icon('play-box-multiple') }} />
      <Tabs.Screen name="settings" options={{ title: tr('Settings'), tabBarIcon: icon('cog') }} />
    </Tabs>
  );
}
