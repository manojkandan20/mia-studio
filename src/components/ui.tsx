import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sp, type, useTheme, type Theme } from '@/lib/theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Text never scales past 2x (WCAG 1.4.4 asks for 200%), and layouts below wrap instead of clipping. */
const MAX_SCALE = 2;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? t.ink} accessibilityElementsHidden importantForAccessibility="no" />;
}

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const style = { padding: padded ? sp.l : 0, paddingBottom: sp.xxl + insets.bottom };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: t.bg }, style]}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={style} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

type TextKind = 'display' | 'title' | 'heading' | 'body' | 'label' | 'small';
export function T({ kind = 'body', color, children, style, center, header }: { kind?: TextKind; color?: string; children: ReactNode; style?: object; center?: boolean; header?: boolean }) {
  const t = useTheme();
  const c = color ?? (kind === 'small' ? t.sub : t.ink);
  return (
    <Text maxFontSizeMultiplier={MAX_SCALE} accessibilityRole={header ? 'header' : undefined}
      style={[type[kind], { color: c }, center && { textAlign: 'center' }, style]}>
      {children}
    </Text>
  );
}

export function Button({ title, onPress, kind = 'primary', disabled, busy, icon, hint, style }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'quiet' | 'youtube'; disabled?: boolean; busy?: boolean;
  icon?: IconName; hint?: string; style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.primary : kind === 'danger' ? t.danger : kind === 'youtube' ? t.youtube : kind === 'quiet' ? 'transparent' : t.surface;
  const fg = kind === 'primary' ? t.onPrimary : kind === 'secondary' || kind === 'quiet' ? (kind === 'quiet' ? t.primary : t.ink) : t.dark ? '#1E1A16' : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      aria-disabled={!!(disabled || busy)}
      aria-busy={!!busy}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        kind === 'secondary' && { borderWidth: 1.5, borderColor: t.line },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <View style={s.btnRow}>
          {icon ? <Icon name={icon} size={22} color={fg} /> : null}
          <Text maxFontSizeMultiplier={MAX_SCALE} style={[type.label, { color: fg, fontSize: 16, textAlign: 'center', flexShrink: 1 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style, tone }: { children: ReactNode; style?: ViewStyle; tone?: 'primary' | 'purple' | 'teal' | 'warn' }) {
  const t = useTheme();
  const bg = tone === 'primary' ? t.primaryContainer : tone === 'purple' ? t.purpleContainer : tone === 'teal' ? t.tealContainer : tone === 'warn' ? t.warnContainer : t.surface;
  return <View style={[s.card, { backgroundColor: bg, borderColor: tone ? 'transparent' : t.line }, style]}>{children}</View>;
}

export function Section({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ marginTop: sp.l, marginBottom: sp.s }}>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: sp.s }]}>
        <T kind="heading" header style={{ flex: 1 }}>{title}</T>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Notice({ children, tone = 'warn', icon = 'information-outline' }: { children: ReactNode; tone?: 'warn' | 'primary' | 'purple' | 'teal'; icon?: IconName }) {
  const t = useTheme();
  const fg = tone === 'warn' ? t.onWarnContainer : tone === 'primary' ? t.onPrimaryContainer : tone === 'purple' ? t.onPurpleContainer : t.onTealContainer;
  return (
    <Card tone={tone} style={{ flexDirection: 'row', gap: sp.m, alignItems: 'flex-start' }}>
      <Icon name={icon} color={fg} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <T kind="small" color={fg}>{children}</T> : children}</View>
    </Card>
  );
}

export function Field(props: TextInputProps & { label: string; hint?: string }) {
  const t = useTheme();
  const { label, hint, style, ...rest } = props;
  return (
    <View style={{ marginBottom: sp.l }}>
      <T kind="label" style={{ marginBottom: sp.s }}>{label}</T>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={t.sub}
        maxFontSizeMultiplier={MAX_SCALE}
        style={[s.input, { backgroundColor: t.surface, borderColor: t.line, color: t.ink }, props.multiline && { minHeight: 110, textAlignVertical: 'top' }, style]}
        {...rest}
      />
      {hint ? <T kind="small" style={{ marginTop: sp.xs }}>{hint}</T> : null}
    </View>
  );
}

/** Whole row is the touch target (not just the small switch), read as one "switch" by TalkBack. */
export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ checked: value }} aria-checked={value}
      onPress={() => onChange(!value)} style={[s.row, { minHeight: sp.touch, gap: sp.m, marginBottom: sp.s }]}>
      <View style={{ flex: 1 }}>
        <T kind="label">{label}</T>
        {hint ? <T kind="small">{hint}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.primary, false: t.line }} thumbColor={t.surface}
        importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
    </Pressable>
  );
}

/** Single choice. Wraps to more rows when text is large, instead of squeezing. */
export function Choice<V extends string | number>({ label, options, value, onChange }: {
  label?: string; options: { label: string; value: V; icon?: IconName }[]; value: V; onChange: (v: V) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: sp.l }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label ? <T kind="label" style={{ marginBottom: sp.s }}>{label}</T> : null}
      <View style={[s.row, { flexWrap: 'wrap', gap: sp.s }]}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ checked: on }} aria-checked={on}
              style={[s.chip, { backgroundColor: on ? t.primary : t.surface, borderColor: on ? t.primary : t.line }]}>
              {o.icon ? <Icon name={o.icon} size={20} color={on ? t.onPrimary : t.ink} /> : null}
              <Text maxFontSizeMultiplier={MAX_SCALE} style={[type.label, { color: on ? t.onPrimary : t.ink }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Tappable suggestion pill. */
export function Chip({ label, onPress, icon }: { label: string; onPress: () => void; icon?: IconName }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [s.chip, { backgroundColor: pressed ? t.surface2 : t.surface, borderColor: t.line }]}>
      {icon ? <Icon name={icon} size={18} color={t.sub} /> : null}
      <Text maxFontSizeMultiplier={MAX_SCALE} style={[type.small, { color: t.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** − value + with big buttons: the non-drag way to trim clips or change numbers (WCAG 2.5.7). */
export function Stepper({ label, value, display, onChange, step, min, max }: {
  label: string; value: number; display: string; onChange: (v: number) => void; step: number; min: number; max: number;
}) {
  const t = useTheme();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  return (
    <View style={[s.row, { gap: sp.s, marginBottom: sp.s }]} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: display }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))}>
      <T kind="label" style={{ flex: 1 }}>{label}</T>
      <Pressable onPress={() => set(value - step)} style={[s.round, { borderColor: t.line, backgroundColor: t.surface }]} importantForAccessibility="no">
        <Icon name="minus" />
      </Pressable>
      <T kind="label" style={{ minWidth: 64, textAlign: 'center' }}>{display}</T>
      <Pressable onPress={() => set(value + step)} style={[s.round, { borderColor: t.line, backgroundColor: t.surface }]} importantForAccessibility="no">
        <Icon name="plus" />
      </Pressable>
    </View>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const t = useTheme();
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 14, borderRadius: 7, backgroundColor: t.surface2, overflow: 'hidden', marginVertical: sp.m }}>
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: t.primary }} />
    </View>
  );
}

/** Big tappable card that starts a creation mode. */
export function ModeCard({ title, body, icon, tone, onPress, badge }: { title: string; body: string; icon: IconName; tone: 'primary' | 'purple' | 'teal'; onPress: () => void; badge?: string }) {
  const t = useTheme();
  const fg = tone === 'primary' ? t.onPrimaryContainer : tone === 'purple' ? t.onPurpleContainer : t.onTealContainer;
  const accent = tone === 'primary' ? t.primary : tone === 'purple' ? t.purple : t.teal;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
      <Card tone={tone} style={{ flexDirection: 'row', alignItems: 'center', gap: sp.l, paddingVertical: sp.l }}>
        <View style={[s.iconBubble, { backgroundColor: accent }]}>
          <Icon name={icon} size={30} color={t.dark ? '#1E1A16' : '#FFFFFF'} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={[s.row, { gap: sp.s, flexWrap: 'wrap' }]}>
            <T kind="heading" color={fg}>{title}</T>
            {badge ? <View style={[s.badge, { backgroundColor: accent }]}><Text maxFontSizeMultiplier={1.5} style={{ color: t.dark ? '#1E1A16' : '#FFF', fontWeight: '800', fontSize: 12 }}>{badge}</Text></View> : null}
          </View>
          <T kind="small" color={fg}>{body}</T>
        </View>
        <Icon name="chevron-right" color={fg} />
      </Card>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, { gap: sp.s }, style]}>{children}</View>;
}

export function useStyles<Tx>(fn: (t: Theme) => Tx) {
  return fn(useTheme());
}

const s = StyleSheet.create({
  btn: { borderRadius: 16, minHeight: sp.touch, paddingVertical: sp.m, paddingHorizontal: sp.l, alignItems: 'center', justifyContent: 'center', marginVertical: sp.xs },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: sp.s, flexWrap: 'wrap', justifyContent: 'center' },
  card: { borderRadius: 20, padding: sp.l, marginBottom: sp.m, borderWidth: 1 },
  input: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: sp.l, paddingVertical: sp.m, fontSize: 17, lineHeight: 25, minHeight: sp.touch },
  row: { flexDirection: 'row', alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: sp.l, paddingVertical: sp.s, borderRadius: 24, borderWidth: 1.5 },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  iconBubble: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
});
