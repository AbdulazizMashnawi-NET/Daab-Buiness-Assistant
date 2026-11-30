// Figma «M00 — الشاشة الافتتاحية».
import { View } from 'react-native';
import { useLanguage } from '../i18n';
import { APP_STRINGS } from '../strings';
import { light } from '../theme/tokens';
import { Txt } from '../ui';
import { BrandMark } from '../ui/BrandMark';

export function Splash() {
  const { lang } = useLanguage();
  const [first, second] = APP_STRINGS[lang].tagline;
  return (
    <View style={{ flex: 1, backgroundColor: light.sidebar, alignItems: 'center', justifyContent: 'center', gap: 20 }}>
      <BrandMark width={150} letter={light['logo-cream']} />
      <View style={{ alignItems: 'center' }}>
        <Txt display weight="bold" size={22} color="on-dark">{first}</Txt>
        <Txt display weight="bold" size={22} color="brand">{second}</Txt>
      </View>
      <View style={{ position: 'absolute', bottom: 70, flexDirection: 'row', gap: 12 }}>
        {[0.3, 0.6, 1].map((opacity) => (
          <View key={opacity} style={{ width: 10, height: 10, opacity, backgroundColor: light.brand, transform: [{ rotate: '45deg' }] }} />
        ))}
      </View>
    </View>
  );
}
