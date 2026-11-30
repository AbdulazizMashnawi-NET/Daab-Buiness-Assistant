// Bottom sheet (Figma «Sheet / Confirm» and «Sheet / Add»): scrim, grabber, rounded top.
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n';
import { useColors } from '../theme';

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t, lang } = useLanguage();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)', direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
        <Pressable accessibilityLabel={t.privacyModal.closeAria} onPress={onClose} style={{ flexGrow: 1, minHeight: 48, alignSelf: 'stretch' }} />
        <View style={{ width: '100%', maxWidth: 430, flexShrink: 1, backgroundColor: colors['surface-raised'], borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, gap: 14 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line }} />
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 34, gap: 14 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
