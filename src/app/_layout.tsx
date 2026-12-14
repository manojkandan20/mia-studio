import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { C } from '@/components/ui';

export default function Layout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.bg },
          headerTitleStyle: { fontWeight: '800', color: C.ink },
          headerTintColor: C.primaryDark,
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Mia Studio' }} />
        <Stack.Screen name="create" options={{ title: 'New videos' }} />
        <Stack.Screen name="video/[id]" options={{ title: 'Video' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </>
  );
}
