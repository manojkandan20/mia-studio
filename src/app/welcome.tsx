import { router } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Button, Card, Choice, Screen, T, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';

export default function Welcome() {
  const t = useTheme();
  const tr = useT();
  const { settings: s, update } = useSettings();
  const [adult, setAdult] = useState(s.adult);
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: sp.xl, marginBottom: sp.l }}>
        <View style={{ flexDirection: 'row' }} accessible accessibilityRole="image" accessibilityLabel={tr('Mia and Arjun, the Mia Studio puppets')}>
          <Image source={require('../../assets/characters/mia.png')} style={{ width: 120, height: 180 }} resizeMode="contain" />
          <Image source={require('../../assets/characters/arjun.png')} style={{ width: 120, height: 180 }} resizeMode="contain" />
        </View>
      </View>
      <T kind="display" center header>{tr('Welcome to Mia Studio')}</T>
      <T kind="body" center color={t.sub} style={{ marginBottom: sp.xl }}>
        {tr('Make puppet shows, faceless videos and edits for YouTube, Instagram and WhatsApp — free, on your phone.')}
      </T>
      <Card>
        <Choice label={tr('Choose app language')} value={s.uiLanguage} onChange={(v) => update({ uiLanguage: v, language: v === 'hi' ? 'hi-IN' : s.language })}
          options={[{ label: 'English', value: 'en' }, { label: 'हिन्दी', value: 'hi' }]} />
        <Toggle label={tr('I am 18 or older')} value={adult} onChange={setAdult}
          hint={tr('Mia Studio is a tool for adult creators, parents and teachers. Children should watch the videos, not use the app.')} />
      </Card>
      <Button title={tr('Start creating')} icon="arrow-right" disabled={!adult}
        onPress={async () => { await update({ onboarded: true, adult: true }); router.replace('/'); }} />
    </Screen>
  );
}
