import { Check, Eye, EyeOff } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n';
import { Riyal } from './Riyal';
import { fontFamily, radius, useColors, type Colors } from '../theme';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

export interface TxtProps extends TextProps {
  size?: number;
  weight?: Weight;
  display?: boolean;
  color?: keyof Colors;
  center?: boolean;
  line?: number;
}

// Draws U+20C1 inside any string as the SVG riyal symbol, kept on one line with its number.
const NOWRAP = (Platform.OS === 'web' ? { whiteSpace: 'nowrap' } : {}) as TextStyle;

function withRiyal(children: ReactNode, size: number, color: string): ReactNode {
  if (typeof children !== 'string' || !children.includes('\u20C1')) return children;
  return children.split(/(\u20C1\s?[\d,.]*\d)/).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <Text key={i} style={NOWRAP}>
        <Riyal height={Math.round(size * 0.72)} color={color} />
        {part.slice(1)}
      </Text>
    ),
  );
}

export function Txt({ size = 15, weight = 'regular', display = false, color = 'ink', center, line = display ? 1.35 : 1.6, style, children, ...rest }: TxtProps) {
  const { lang } = useLanguage();
  const colors = useColors();
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: fontFamily(lang, display ? 'display' : 'body', weight),
          fontSize: size,
          lineHeight: Math.round(size * line),
          color: colors[color],
          writingDirection: lang === 'ar' ? 'rtl' : 'ltr',
        },
        center && { textAlign: 'center' },
        style,
      ]}
    >
      {withRiyal(children, size, colors[color])}
    </Text>
  );
}

export function Button({ label, onPress, variant = 'primary', tall, style }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'dark' | 'outline';
  tall?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const look = {
    primary: { bg: colors.brand, text: 'on-brand', border: 'transparent' },
    ghost: { bg: 'transparent', text: 'ink', border: 'transparent' },
    dark: { bg: colors.sidebar, text: 'on-dark', border: 'transparent' },
    outline: { bg: 'transparent', text: 'on-brand', border: colors['on-brand'] },
  } as const;
  const { bg, text, border } = look[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        { minHeight: tall ? 52 : 44, borderRadius: radius.pill, backgroundColor: bg, borderColor: border, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, opacity: pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Txt weight="medium" color={text}>{label}</Txt>
    </Pressable>
  );
}

export function TextLink({ label, onPress, color = 'ink-muted', size = 14 }: { label: string; onPress: () => void; color?: keyof Colors; size?: number }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ minHeight: 30, justifyContent: 'center' }}>
      <Txt size={size} weight="medium" color={color}>{label}</Txt>
    </Pressable>
  );
}

export function TextField({ label, error, secure, ltr, style, ...input }: TextInputProps & { label: string; error?: string; secure?: boolean; ltr?: boolean }) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight="medium">{label}</Txt>
      <View
        style={{
          height: 48, borderRadius: radius.field, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8,
          borderWidth: error || focused ? 2 : 1, borderColor: error ? colors.danger : focused ? colors.brand : colors.line,
        }}
      >
        <TextInput
          {...input}
          accessibilityLabel={label}
          secureTextEntry={secure && !shown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={colors['ink-muted']}
          style={[
            { flex: 1, minWidth: 0, height: '100%', color: colors.ink, fontSize: 15, fontFamily: fontFamily(lang, 'body'), outlineWidth: 0 } as TextStyle,
            ltr && { writingDirection: 'ltr', textAlign: lang === 'ar' ? 'right' : 'left' },
            style,
          ]}
        />
        {secure && (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? t.auth.hidePassword : t.auth.showPassword} onPress={() => setShown(!shown)} hitSlop={10}>
            <Icon size={18} color={colors['ink-muted']} />
          </Pressable>
        )}
      </View>
      {error ? <Txt size={13} color="danger">{error}</Txt> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      onPress={onPress}
      style={{ height: 36, paddingHorizontal: 16, borderRadius: radius.pill, justifyContent: 'center', borderWidth: 1, borderColor: selected ? colors.ink : colors.line, backgroundColor: selected ? colors.ink : colors['surface-raised'] }}
    >
      <Txt size={14} weight="medium" color={selected ? 'surface-raised' : 'ink'}>{label}</Txt>
    </Pressable>
  );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={checked} onPress={() => onChange(!checked)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 }}>
      <View style={{ width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: checked ? 0 : 1, borderColor: colors.line, backgroundColor: checked ? colors.brand : colors['surface-raised'] }}>
        {checked && <Check size={14} color={colors['on-brand']} />}
      </View>
      <Txt size={13}>{label}</Txt>
    </Pressable>
  );
}

export function Toggle({ label, value, onChange, disabled = false }: { label: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => onChange(!value)}
      hitSlop={10}
      style={{ width: 44, height: 26, borderRadius: radius.pill, padding: 3, backgroundColor: value ? colors.brand : colors.line, alignItems: value ? 'flex-end' : 'flex-start', opacity: disabled ? 0.5 : 1 }}
    >
      <View style={{ width: 20, height: 20, borderRadius: radius.pill, backgroundColor: '#ffffff' }} />
    </Pressable>
  );
}

/** A full screen with safe-area padding; scrolls when the content is taller than the phone. */
export function Screen({ children, top = 24, gap = 0 }: { children: ReactNode; top?: number; gap?: number }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.surface }}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + top, paddingBottom: insets.bottom + 36, gap }}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export const Spacer = () => <View style={{ flexGrow: 1, minHeight: 16 }} />;
