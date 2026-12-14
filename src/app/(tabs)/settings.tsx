import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Button, Card, Choice, Field, Notice, Screen, Section, T, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { LANGUAGES } from '@/lib/types';

export default function SettingsScreen() {
  const tr = useT();
  const { settings: s, update } = useSettings();
  const [advanced, setAdvanced] = useState(false);
  const openVoices = () => {
    if (Platform.OS === 'android') Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());
  };
  return (
    <Screen>
      <Section title={tr('Language')}>
        <Choice label={tr('App language')} value={s.uiLanguage} onChange={(v) => update({ uiLanguage: v })}
          options={[{ label: 'English', value: 'en' }, { label: 'हिन्दी', value: 'hi' }]} />
        <Choice label={tr('Voice and caption language for new videos')} value={s.language} onChange={(v) => update({ language: v })}
          options={LANGUAGES.map((l) => ({ label: l.native, value: l.code }))} />
        <Button kind="secondary" icon="account-voice" title={tr('Install more voices')} onPress={openVoices}
          hint={tr('Opens Android text-to-speech settings, where you can download Hindi, Tamil and other voices.')} />
      </Section>

      <Section title={tr('Video')}>
        <Card>
          <Toggle label={tr('HD (1080p)')} hint={tr('Sharper, but takes about twice as long to make.')} value={s.hd} onChange={(v) => update({ hd: v })} />
          <Toggle label={tr('Captions')} hint={tr('Words on screen help people who watch without sound.')} value={s.subtitles} onChange={(v) => update({ subtitles: v })} />
          <Choice label={tr('Caption style for puppet shows')} value={s.captionStyle} onChange={(v) => update({ captionStyle: v })}
            options={[{ label: tr('Speech box'), value: 'box' }, { label: tr('Big words'), value: 'bold' }]} />
        </Card>
      </Section>

      <Section title={tr('Advanced')}>
        <Toggle label={tr('Show advanced settings')} value={advanced} onChange={setAdvanced} />
        {advanced && (
          <Card>
            <Notice>{tr('Not needed for most people. The app writes stories for you. Add your own Gemini key only if you want to use your own Google AI account.')}</Notice>
            <Field label={tr('Your Gemini API key (optional)')} value={s.geminiKey} onChangeText={(v) => update({ geminiKey: v.trim() })}
              autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="AIza…" />
            <Field label={tr('Gemini model')} value={s.geminiModel} onChangeText={(v) => update({ geminiModel: v.trim() })} autoCapitalize="none" />
            <Field label={tr('Server address (optional)')} value={s.backendUrl} onChangeText={(v) => update({ backendUrl: v.trim() })}
              autoCapitalize="none" keyboardType="url" placeholder="https://…" />
          </Card>
        )}
      </Section>

      <Section title={tr('About')}>
        <T kind="small">Mia Studio {Constants.expoConfig?.version ?? ''}</T>
        <T kind="small">{tr('Your videos are made and stored on this phone. Story ideas and picture descriptions are sent to an AI service to write scripts and draw pictures.')}</T>
      </Section>
    </Screen>
  );
}
