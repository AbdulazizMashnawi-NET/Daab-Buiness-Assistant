// Shared pieces for record screens: card, status badge, confirm sheet, labelled row.
import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { radius, useColors, type Colors } from '../theme';
import { Button, Txt } from '.';
import { Sheet } from './Sheet';

export function Card({ children, title, style }: { children: ReactNode; title?: string; style?: ViewStyle }) {
  const colors = useColors();
  return (
    <View style={[{ backgroundColor: colors['surface-raised'], borderRadius: 22, padding: 18, gap: 12 }, style]}>
      {title ? <Txt accessibilityRole="header" display weight="semibold" size={16}>{title}</Txt> : null}
      {children}
    </View>
  );
}

export function Badge({ label, bg, color }: { label: string; bg: keyof Colors; color: keyof Colors }) {
  const colors = useColors();
  return (
    <View style={{ backgroundColor: colors[bg], borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Txt size={12} weight="medium" color={color}>{label}</Txt>
    </View>
  );
}

export function InfoRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      <Txt size={13} color="ink-muted">{label}</Txt>
      <Txt size={14} weight="medium" style={{ flexShrink: 1 }}>{value}</Txt>
    </View>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Txt size={13} weight="medium" color="brand-text">{label}</Txt>
    </Pressable>
  );
}

export function Confirm({ open, title, body, confirmLabel, cancelLabel, onConfirm, onClose }: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <Txt accessibilityRole="header" display weight="bold" size={20}>{title}</Txt>
      <Txt color="ink-muted">{body}</Txt>
      <Button tall label={confirmLabel} onPress={onConfirm} />
      <Button variant="ghost" label={cancelLabel} onPress={onClose} />
    </Sheet>
  );
}
