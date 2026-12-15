import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { startAds } from '@/lib/ads';
import { startHeartbeat } from '@/lib/desktop';
import { useT } from '@/lib/i18n';
import { SettingsProvider } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

function Root() {
  const t = useTheme();
  const tr = useT();
  useEffect(() => { if (Platform.OS === 'android') startAds(); startHeartbeat(); }, []);
  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.bg },
          headerTitleStyle: { fontWeight: '800', color: t.ink },
          headerTintColor: t.primary,
          contentStyle: { backgroundColor: t.bg },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="create/puppet" options={{ title: tr('Puppet show') }} />
        <Stack.Screen name="create/faceless" options={{ title: tr('Faceless video') }} />
        <Stack.Screen name="create/clips" options={{ title: tr('Edit my clips') }} />
        <Stack.Screen name="project/[id]" options={{ title: tr('Script') }} />
        <Stack.Screen name="video/[id]" options={{ title: tr('Your video') }} />
        <Stack.Screen name="thumbnail/[id]" options={{ title: tr('Thumbnail maker') }} />
      </Stack>
    </>
  );
}

export default function Layout() {
  return (
    <SettingsProvider>
      <Root />
    </SettingsProvider>
  );
}
