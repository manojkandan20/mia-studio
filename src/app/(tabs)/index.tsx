import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ProjectRow } from '@/components/ProjectRow';
import { Chip, ModeCard, Notice, Screen, Section, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { listProjects } from '@/lib/projects';
import { useSettings } from '@/lib/settings';
import { sp, useTheme } from '@/lib/theme';
import type { Project } from '@/lib/types';

/** Seasonal idea suggestions (Indian festivals and seasons) so creators always have a starting point. */
function seasonalIdeas(month: number): { kids: string[]; faceless: string[] } {
  const byMonth: Record<number, { kids: string[]; faceless: string[] }> = {
    0: { kids: ['Mia and Arjun fly kites on Makar Sankranti', 'A little calf learns about Pongal'], faceless: ['5 New Year habits that really work', 'Why we celebrate Makar Sankranti'] },
    1: { kids: ['A shy bunny makes a friend at school', 'Arjun learns to say sorry'], faceless: ['3 tips to study better before exams', 'Amazing facts about the Indian tiger'] },
    2: { kids: ['Mia and Arjun play safe colours on Holi', 'The elephant who shared his water'], faceless: ['The real story of Holi', 'How to save water this summer'] },
    3: { kids: ['A thirsty crow finds a clever idea', 'Mia plants a mango seed'], faceless: ['5 ways to stay cool in summer', 'Facts about Indian mangoes'] },
    4: { kids: ['The lion who learned to be gentle', 'Arjun helps grandma in the garden'], faceless: ['Easy summer holiday activities for kids', 'Why do we sweat?'] },
    5: { kids: ['Mia and Arjun find a lost puppy in the rain', 'The frog who loved the monsoon'], faceless: ['Why does it rain?', 'Monsoon safety tips'] },
    6: { kids: ['A little cloud who wanted to help', 'The ants who worked together'], faceless: ['5 monsoon foods everyone loves', 'How rainbows are made'] },
    7: { kids: ['Mia and Arjun make a rakhi for each other', 'The brave little flag'], faceless: ['Independence Day: 5 facts you did not know', 'The story behind Raksha Bandhan'] },
    8: { kids: ['Little Ganesha and the big laddoo', 'The owl who taught kindness'], faceless: ['Why we celebrate Ganesh Chaturthi', 'Teachers Day: thank you messages'] },
    9: { kids: ['Mia and Arjun learn the story of Dussehra', 'The monkey who told the truth'], faceless: ['The story of Navratri in 1 minute', 'Easy Diwali decoration ideas'] },
    10: { kids: ['Mia and Arjun light diyas on Diwali', 'A safe and happy Diwali for animals'], faceless: ['Diwali: 5 eco-friendly tips', 'Why do we celebrate Diwali?'] },
    11: { kids: ['Mia and Arjun meet Santa at the zoo', 'The snowman who wanted to see the sun'], faceless: ['Year in review: 5 things to try next year', 'Winter health tips'] },
  };
  return byMonth[month] ?? byMonth[0];
}

export default function Home() {
  const t = useTheme();
  const tr = useT();
  const { settings, ready } = useSettings();
  const [recent, setRecent] = useState<Project[]>([]);
  useFocusEffect(useCallback(() => { listProjects().then((l) => setRecent(l.slice(0, 3))); }, []));
  if (ready && !settings.onboarded) return <Redirect href="/welcome" />;
  const ideas = seasonalIdeas(new Date().getMonth());

  return (
    <Screen>
      <T kind="display" header>{tr('What shall we make today?')}</T>
      <T kind="body" color={t.sub} style={{ marginBottom: sp.l }}>{tr('Pick a type of video. You can edit everything before it is made.')}</T>

      <ModeCard tone="primary" icon="drama-masks" title={tr('Puppet show')} badge={tr('Kids')}
        body={tr('Mia & Arjun tell a story on a puppet stage. 3 to 30 minutes, with voices and music.')}
        onPress={() => router.push('/create/puppet')} />
      <ModeCard tone="purple" icon="text-box-outline" title={tr('Faceless video')}
        body={tr('Script, voice, pictures and big captions for Shorts, Reels or YouTube.')}
        onPress={() => router.push('/create/faceless')} />
      <ModeCard tone="teal" icon="movie-open-edit-outline" title={tr('Edit my clips')}
        body={tr('Join and trim your own videos, add captions and music, fit to any size.')}
        onPress={() => router.push('/create/clips')} />

      <Section title={tr('Ideas for this season')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sp.s }}>
          {ideas.kids.map((i) => <Chip key={i} icon="drama-masks" label={i} onPress={() => router.push({ pathname: '/create/puppet', params: { idea: i } })} />)}
          {ideas.faceless.map((i) => <Chip key={i} icon="text-box-outline" label={i} onPress={() => router.push({ pathname: '/create/faceless', params: { topic: i } })} />)}
        </View>
      </Section>

      {recent.length > 0 && (
        <Section title={tr('Continue')} action={
          <Pressable onPress={() => router.push('/projects')} accessibilityRole="link" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: sp.s }}>
            <T kind="label" color={t.primary}>{tr('See all')}</T>
          </Pressable>
        }>
          {recent.map((p) => <ProjectRow key={p.id} p={p} />)}
        </Section>
      )}

      <View style={{ marginTop: sp.l }}>
        <Notice icon="shield-check-outline" tone="primary">
          {tr('Tip: YouTube does not pay for repetitive, mass-produced videos. Edit the script, add your own touch, and make every video different.')}
        </Notice>
      </View>
    </Screen>
  );
}
