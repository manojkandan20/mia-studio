import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text } from 'react-native';
import { Button, Card, Field, Hint, Label, Segmented, Toggle, s } from '@/components/ui';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '@/lib/settings';
import { signOutYouTube, youtubeAccount } from '@/lib/youtube';

const LANGS = [
  { label: 'English (India)', value: 'en-IN' },
  { label: 'English (US)', value: 'en-US' },
  { label: 'Hindi', value: 'hi-IN' },
  { label: 'Tamil', value: 'ta-IN' },
];

export default function SettingsScreen() {
  const [st, setSt] = useState<Settings>(DEFAULT_SETTINGS);
  const [account, setAccount] = useState<string | null>(null);

  useEffect(() => {
    loadSettings().then(setSt);
    youtubeAccount().then(setAccount).catch(() => setAccount(null));
  }, []);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSt((x) => ({ ...x, [k]: v }));

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={s.h2}>Story writer (free)</Text>
        <Field label="Gemini API key" value={st.geminiKey} onChangeText={(v) => set('geminiKey', v.trim())} secureTextEntry autoCapitalize="none" placeholder="AIza…" />
        <Button title="Get a free key" kind="secondary" onPress={() => Linking.openURL('https://aistudio.google.com/apikey')} />
        <Field label="Model" value={st.geminiModel} onChangeText={(v) => set('geminiModel', v.trim())} autoCapitalize="none" hint="Leave as gemini-flash-latest unless Google renames it." />
      </Card>

      <Card>
        <Text style={s.h2}>Character pictures (free)</Text>
        <Field label="Pollinations token (optional)" value={st.pollinationsToken} onChangeText={(v) => set('pollinationsToken', v.trim())} secureTextEntry autoCapitalize="none"
          hint="Pictures come from the free Pollinations service. A free token from auth.pollinations.ai gives higher limits. If pictures fail, built-in cartoon animals are used." />
      </Card>

      <Card>
        <Text style={s.h2}>Video</Text>
        <Label>Voice language</Label>
        <Segmented options={LANGS.slice(0, 2)} value={LANGS.slice(0, 2).some((l) => l.value === st.language) ? st.language : ''} onChange={(v) => set('language', v)} />
        <Segmented options={LANGS.slice(2)} value={LANGS.slice(2).some((l) => l.value === st.language) ? st.language : ''} onChange={(v) => set('language', v)} />
        <Hint>Voices come from your phone's text-to-speech. Install more voices in Android Settings → Text-to-speech.</Hint>
        <Toggle label="HD (1080p)" value={st.hd} onChange={(v) => set('hd', v)} hint="Sharper, but takes about twice as long to make." />
        <Toggle label="Show subtitles" value={st.subtitles} onChange={(v) => set('subtitles', v)} />
      </Card>

      <Card>
        <Text style={s.h2}>YouTube</Text>
        <Text style={s.body}>{account ? `Signed in as ${account}` : 'Not signed in yet. You will be asked when you upload.'}</Text>
        {account ? <Button title="Sign out" kind="secondary" onPress={async () => { await signOutYouTube(); setAccount(null); }} /> : null}
        <Toggle label="Made for kids by default" value={st.madeForKids} onChange={(v) => set('madeForKids', v)} />
        <Label>Default visibility</Label>
        <Segmented options={[{ label: 'Private', value: 'private' as const }, { label: 'Unlisted', value: 'unlisted' as const }, { label: 'Public', value: 'public' as const }]} value={st.privacy} onChange={(v) => set('privacy', v)} />
      </Card>

      <Button title="Save settings" icon="✅" onPress={async () => { await saveSettings(st); Alert.alert('Saved'); }} />
    </ScrollView>
  );
}
