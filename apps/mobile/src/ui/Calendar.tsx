import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { isoDay as iso } from '../../../web/src/screens/home/homeModel';
import { formatMonth } from '../../../web/src/utils/format';
import { useLanguage } from '../i18n';
import { useColors } from '../theme';
import { Txt } from '.';

// A month grid, so the same picker works on Android and in the browser preview.
export function Calendar({ value, onPick }: { value: string; onPick: (iso: string) => void }) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const start = value ? new Date(`${value}T00:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: month.getDay() }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const Previous = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;
  return (
    <View style={{ gap: 8, backgroundColor: colors.surface, borderRadius: 14, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="‹" onPress={() => move(-1)} hitSlop={10}>
          <Previous size={20} color={colors.ink} />
        </Pressable>
        <Txt weight="medium">{`${formatMonth(month, lang)} ${month.getFullYear()}`}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="›" onPress={() => move(1)} hitSlop={10}>
          <Next size={20} color={colors.ink} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {t.tasks.weekdayLetters.map((letter, i) => (
          <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center' }}>
            <Txt size={11} color="ink-muted">{letter}</Txt>
          </View>
        ))}
        {cells.map((date, i) => (
          <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 }}>
            {date && (
              <Pressable
                accessibilityRole="button"
                aria-selected={iso(date) === value}
                onPress={() => onPick(iso(date))}
                style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: iso(date) === value ? colors.brand : 'transparent' }}
              >
                <Txt size={13} color={iso(date) === value ? 'on-brand' : 'ink'}>{String(date.getDate())}</Txt>
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

