import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View, type TextInputProps } from 'react-native';

export const C = {
  bg: '#FFF8EC',
  card: '#FFFFFF',
  ink: '#2B2118',
  sub: '#7A6A58',
  primary: '#FF7A1A',
  primaryDark: '#D85F00',
  blue: '#3A86FF',
  green: '#2BA84A',
  red: '#E5383B',
  line: '#EADFCF',
};

export function Button({ title, onPress, kind = 'primary', disabled, busy, icon }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'youtube'; disabled?: boolean; busy?: boolean; icon?: string;
}) {
  const bg = kind === 'primary' ? C.primary : kind === 'danger' ? C.red : kind === 'youtube' ? '#FF0000' : C.card;
  const fg = kind === 'secondary' ? C.ink : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, kind === 'secondary' && s.btnSecondary]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{icon ? `${icon}  ` : ''}{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text style={s.hint}>{children}</Text>;
}

export function Field(props: TextInputProps & { label: string; hint?: string }) {
  const { label, hint, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 14 }}>
      <Label>{label}</Label>
      <TextInput placeholderTextColor="#B5A795" style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }, style]} {...rest} />
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={s.row}>
        <Text style={[s.label, { flex: 1, marginBottom: 0 }]}>{label}</Text>
        <Switch value={value} onValueChange={onChange} trackColor={{ true: C.primary }} />
      </View>
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange }: { options: { label: string; value: T }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => (
        <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.segItem, o.value === value && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}>
          <Text style={[s.segText, o.value === value && { color: '#fff' }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 18, paddingBottom: 60 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 6 },
  h2: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 10 },
  body: { fontSize: 15, color: C.ink, lineHeight: 21 },
  hint: { fontSize: 12.5, color: C.sub, marginTop: 4, lineHeight: 17 },
  label: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: C.ink },
  card: { backgroundColor: C.card, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: C.line },
  btn: { borderRadius: 14, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', marginVertical: 5 },
  btnSecondary: { borderWidth: 1.5, borderColor: C.line },
  btnText: { fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center' },
  seg: { flexDirection: 'row', backgroundColor: '#F3E9DA', borderRadius: 14, padding: 4, marginBottom: 14 },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segOn: { backgroundColor: C.primary },
  segText: { fontWeight: '700', color: C.ink },
});
