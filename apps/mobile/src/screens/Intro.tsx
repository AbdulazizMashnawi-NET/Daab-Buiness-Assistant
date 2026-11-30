// Figma «M00a–M00c — تعريف: العقود / الفواتير / دؤوب».
import { Diamond } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useLanguage } from '../i18n';
import { APP_STRINGS } from '../strings';
import { radius, useColors } from '../theme';
import { Button, Screen, Spacer, TextLink, Txt } from '../ui';

const panel = { minHeight: 360, borderRadius: 32, overflow: 'hidden', padding: 22 } as const;

function ContractsArt() {
  const colors = useColors();
  const { lang } = useLanguage();
  const S = APP_STRINGS[lang].contracts;
  const bar = (width: `${number}%`) => <View key={width} style={{ width, height: 8, borderRadius: 4, backgroundColor: colors.line }} />;
  return (
    <View style={[panel, { backgroundColor: colors['surface-raised'], gap: 12 }]}>
      <View style={{ backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 10 }}>
        <Txt display weight="semibold">{S.doc}</Txt>
        {bar('99%')}
        {bar('84%')}
        <View style={{ backgroundColor: colors.tint, borderWidth: 1, borderColor: colors.brand, borderRadius: 14, padding: 12, gap: 6 }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Txt size={11} weight="medium" color="on-brand">{S.flag}</Txt>
          </View>
          <Txt size={14} weight="medium" color="on-tint">{S.clause}</Txt>
        </View>
        {bar('95%')}
        {bar('69%')}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {S.facts.map((fact) => (
          <View key={fact} style={{ backgroundColor: colors.sidebar, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Txt size={12} weight="medium" color="on-dark">{fact}</Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

function InvoicesArt() {
  const colors = useColors();
  const { lang } = useLanguage();
  const S = APP_STRINGS[lang].invoices;
  return (
    <View style={[panel, { backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', gap: 16 }]}>
      <Txt size={14} color="on-dark-muted">{S.late}</Txt>
      <Txt display weight="bold" size={40} color="brand">{S.amount}</Txt>
      <View style={{ gap: 10 }}>
        {[8, 8, 5].map((filled, row) => (
          <View key={row} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {Array.from({ length: 8 }, (_, i) => (
              <View key={i} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i < filled ? colors.brand : colors['on-dark-muted'], opacity: i < filled ? 1 : 0.3 }} />
            ))}
          </View>
        ))}
      </View>
      <View style={{ alignSelf: 'flex-start', backgroundColor: colors['on-dark'], borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Txt size={12} weight="medium" color="sidebar">{S.reminders}</Txt>
      </View>
    </View>
  );
}

function DauobArt() {
  const colors = useColors();
  const { lang } = useLanguage();
  const S = APP_STRINGS[lang].dauob;
  return (
    <View style={[panel, { backgroundColor: colors.brand, justifyContent: 'space-between', gap: 12 }]}>
      <Diamond size={40} strokeWidth={1.6} color={colors['on-brand']} />
      <Txt display weight="semibold" size={18} color="on-brand" line={1.8}>{S.headline}</Txt>
      <View style={{ backgroundColor: 'rgba(17,17,17,0.08)', borderRadius: 16, padding: 14 }}>
        <Txt size={13} color="on-brand" line={1.7}>{S.draft}</Txt>
      </View>
      {/* Illustration only: these two are not real actions. */}
      <View aria-hidden style={{ flexDirection: 'row', gap: 8, pointerEvents: 'none' }}>
        <Button label={S.edit} variant="outline" onPress={() => {}} />
        <Button label={S.approve} variant="dark" onPress={() => {}} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const SLIDES = [
  { key: 'contracts', Art: ContractsArt },
  { key: 'invoices', Art: InvoicesArt },
  { key: 'dauob', Art: DauobArt },
] as const;

export function Intro({ onDone }: { onDone: () => void }) {
  const colors = useColors();
  const { lang } = useLanguage();
  const S = APP_STRINGS[lang];
  const [index, setIndex] = useState(0);
  const { key, Art } = SLIDES[index];
  const last = index === SLIDES.length - 1;

  return (
    <Screen top={12}>
      {/* Figma puts «تخطّي» at the end side and the counter at the start side. */}
      <View style={{ minHeight: 30, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        {last ? <View /> : <TextLink label={S.skip} onPress={onDone} />}
        <Txt display weight="medium" size={13} color="ink-muted">{`⁦${index + 1} / ${SLIDES.length}⁩`}</Txt>
      </View>
      <Art />
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 48, marginBottom: 20 }}>
        {SLIDES.map((slide, i) => (
          <View key={slide.key} style={{ width: i === index ? 26 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? colors.brand : colors.line }} />
        ))}
      </View>
      <View style={{ gap: 20 }}>
        <Txt display weight="bold" size={28}>{S[key].title}</Txt>
        <Txt color="ink-muted" line={1.7}>{S[key].body}</Txt>
      </View>
      <Spacer />
      <View style={{ gap: 20 }}>
        <Button tall label={last ? S.start : S.next} onPress={() => (last ? onDone() : setIndex(index + 1))} />
        <Button variant="ghost" label={S.haveAccount} onPress={onDone} />
      </View>
    </Screen>
  );
}
