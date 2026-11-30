// Figma «M02–M05 — الترحيب»; same questions and answers as the web OnboardingScreen.
import { Check, Clock } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import type { BusinessType, DauobRule, DiscountLimit, EmailProvider, TeamSize } from '../../../web/src/hooks/useOnboardingProfile';
import { useLanguage } from '../i18n';
import { DEFAULT_PROFILE, type OnboardingProfile } from '../profile';
import { radius, useColors } from '../theme';
import { Button, Chip, Screen, Spacer, TextField, TextLink, Toggle, Txt } from '../ui';

const TYPES: BusinessType[] = ['design', 'consulting', 'tech', 'ecommerce', 'services', 'other'];
const TEAM_SIZES: TeamSize[] = ['solo', 'small', 'medium', 'large'];
const PROVIDERS: { id: EmailProvider; glyph: string }[] = [
  { id: 'gmail', glyph: 'G' },
  { id: 'outlook', glyph: 'O' },
  { id: 'other', glyph: '@' },
];
const RULES: DauobRule[] = ['approveMessages', 'remindInvoices', 'contractRenewals', 'organizeInbox'];
const DISCOUNTS: DiscountLimit[] = [0, 5, 10, 15];

function Option({ selected, onPress, style, children }: { selected: boolean; onPress: () => void; style?: ViewStyle; children: ReactNode }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      onPress={onPress}
      style={[
        { borderRadius: 16, padding: 14, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.brand : colors.line, backgroundColor: selected ? colors.tint : colors['surface-raised'] },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Onboarding({ onDone }: { onDone: (profile: OnboardingProfile) => void }) {
  const colors = useColors();
  const { t } = useLanguage();
  const O = t.onboarding;
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const update = (patch: Partial<OnboardingProfile>) => setProfile((p) => ({ ...p, ...patch }));
  const finish = () => onDone({ ...profile, completed: true });
  const providerName = profile.emailProvider ? O.email.providers[profile.emailProvider].title : '';

  if (step === 4) {
    const type = profile.businessType ? O.business.types[profile.businessType].title : '';
    const business = profile.businessName && type ? O.done.business(profile.businessName, type) : profile.businessName || type;
    const rows = [
      ...(business ? [{ text: business, done: true }] : []),
      { text: profile.emailProvider ? O.done.emailPending(providerName) : O.done.emailSkipped, done: false },
      { text: O.done.limits(profile.rules.approveMessages, profile.maxDiscount), done: true },
    ];
    return (
      <Screen top={80} gap={20}>
        <View style={{ alignSelf: 'center', width: 96, height: 96, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={44} strokeWidth={2.2} color={colors['on-brand']} />
        </View>
        <Txt display weight="bold" size={28} center>{O.done.titleNoName}</Txt>
        <Txt color="ink-muted" center line={1.7}>{O.done.body}</Txt>
        <View style={{ backgroundColor: colors['surface-raised'], borderRadius: 20, paddingHorizontal: 16 }}>
          {rows.map((row, i) => (
            <View key={row.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: colors.line }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: row.done ? colors['success-bg'] : colors.tint }}>
                {row.done ? <Check size={13} color={colors.success} /> : <Clock size={13} color={colors['on-tint']} />}
              </View>
              <Txt size={14} weight="medium" style={{ flex: 1 }}>{row.text}</Txt>
            </View>
          ))}
        </View>
        <Spacer />
        <Button label={O.done.goToDashboard} onPress={finish} />
      </Screen>
    );
  }

  const heading = step === 1 ? O.business : step === 2 ? O.email : O.limits;

  return (
    <Screen top={20} gap={20}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt size={13} weight="medium" color="brand-text">{O.step(step, 3)}</Txt>
        <TextLink label={O.skip} onPress={finish} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={{ flex: 1, height: 5, borderRadius: radius.pill, backgroundColor: i <= step ? colors.brand : colors.line }} />
        ))}
      </View>
      <View style={{ gap: 8 }}>
        <Txt display weight="bold" size={26}>{heading.title}</Txt>
        <Txt size={14} color="ink-muted" line={1.65}>{heading.body}</Txt>
      </View>

      {step === 1 && (
        <>
          <TextField label={O.business.nameLabel} placeholder={O.business.namePlaceholder} value={profile.businessName} onChangeText={(businessName) => update({ businessName })} />
          <View style={{ gap: 12 }}>
            <Txt size={14} weight="medium">{O.business.typeQuestion}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
              {TYPES.map((type) => (
                <Option key={type} selected={profile.businessType === type} onPress={() => update({ businessType: type })} style={{ width: '48.5%' }}>
                  <Txt display weight="semibold" size={14} color={profile.businessType === type ? 'on-tint' : 'ink'}>{O.business.types[type].title}</Txt>
                </Option>
              ))}
            </View>
          </View>
          <View style={{ gap: 12 }}>
            <Txt size={14} weight="medium">{O.business.teamQuestion}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TEAM_SIZES.map((size) => (
                <Chip key={size} label={size === 'solo' || size === 'large' ? O.business.teamSizes[size] : `\u2066${O.business.teamSizes[size]}\u2069`} selected={profile.teamSize === size} onPress={() => update({ teamSize: size })} />
              ))}
            </View>
          </View>
        </>
      )}

      {step === 2 && (
        <>
          <View style={{ gap: 12 }}>
            {PROVIDERS.map(({ id, glyph }) => {
              const selected = profile.emailProvider === id;
              return (
                <Option key={id} selected={selected} onPress={() => update({ emailProvider: id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors['surface-raised'], alignItems: 'center', justifyContent: 'center' }}>
                    <Txt display weight="bold" size={16}>{glyph}</Txt>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt display weight="semibold" color={selected ? 'on-tint' : 'ink'}>{O.email.providers[id].title}</Txt>
                    <Txt size={12} color={selected ? 'on-tint' : 'ink-muted'}>{O.email.providers[id].hint}</Txt>
                  </View>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? colors.brand : colors['ink-muted'], alignItems: 'center', justifyContent: 'center' }}>
                    {selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }} />}
                  </View>
                </Option>
              );
            })}
          </View>
          <View style={{ backgroundColor: colors['surface-raised'], borderRadius: 16, padding: 14, gap: 4 }}>
            <Txt display weight="semibold" size={13}>{O.email.privacyTitle}</Txt>
            <Txt size={12} color="ink-muted" line={1.65}>{O.email.privacyBody}</Txt>
          </View>
        </>
      )}

      {step === 3 && (
        <>
          <View>
            {RULES.map((rule) => (
              <View key={rule} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line }}>
                <Txt size={14} weight="medium" style={{ flex: 1 }}>{O.limits.rules[rule].title}</Txt>
                <Toggle label={O.limits.rules[rule].title} value={profile.rules[rule]} onChange={(next) => update({ rules: { ...profile.rules, [rule]: next } })} />
              </View>
            ))}
          </View>
          <View style={{ gap: 12 }}>
            <Txt size={14} weight="medium">{O.limits.discountTitle}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {DISCOUNTS.map((value) => (
                <Chip key={value} label={value === 0 ? O.limits.noDiscount : `⁦${value}%⁩`} selected={profile.maxDiscount === value} onPress={() => update({ maxDiscount: value })} />
              ))}
            </View>
          </View>
        </>
      )}

      <Spacer />
      <View style={{ gap: 16 }}>
        <Button label={step === 3 ? O.limits.start : step === 2 && profile.emailProvider ? O.email.connect(providerName) : O.next} onPress={() => setStep(step + 1)} />
        {step > 1 && <Button variant="ghost" label={O.back} onPress={() => setStep(step - 1)} />}
      </View>
    </Screen>
  );
}
