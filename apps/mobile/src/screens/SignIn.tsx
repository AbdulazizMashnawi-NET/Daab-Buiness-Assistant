// Figma «M01 — تسجيل الدخول». Real accounts come in a later phase; guest mode works.
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { emailProblem, passwordProblem, type FieldProblem } from '../../../web/src/services/accountFields';
import { useLanguage } from '../i18n';
import { APP_STRINGS } from '../strings';
import { useColors } from '../theme';
import { light } from '../theme/tokens';
import { Button, Checkbox, Spacer, TextField, TextLink, Txt } from '../ui';
import { BrandMark } from '../ui/BrandMark';

export function SignIn({ onGuest }: { onGuest: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t, setLang } = useLanguage();
  const S = APP_STRINGS[lang];
  const A = t.auth;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [problems, setProblems] = useState<{ email?: FieldProblem; password?: FieldProblem }>({});
  const [notice, setNotice] = useState(false);

  const submit = () => {
    const next = { email: emailProblem(email), password: passwordProblem(password, false) };
    setProblems(next);
    setNotice(!next.email && !next.password);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.surface }} contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
      <View style={{ minHeight: 300, backgroundColor: light.sidebar, overflow: 'hidden', paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: 24, justifyContent: 'flex-end', gap: 16 }}>
        <View style={{ position: 'absolute', left: -45, top: 150, width: 70, height: 360, backgroundColor: light.brand, transform: [{ rotate: '45deg' }] }} />
        <View style={{ alignSelf: 'flex-start' }}>
          <BrandMark width={110} letter={light['logo-cream']} />
        </View>
        <View>
          <Txt display weight="bold" size={26} color="on-dark">{S.tagline[0]}</Txt>
          <Txt display weight="bold" size={26} color="brand">{S.tagline[1]}</Txt>
        </View>
      </View>
      <View style={{ flexGrow: 1, padding: 24, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt display weight="bold" size={24}>{A.signInTitle}</Txt>
          <TextLink label={lang === 'ar' ? 'English' : 'العربية'} onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} />
        </View>
        <TextField
          label={A.emailLabel}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setProblems((p) => ({ ...p, email: undefined }));
          }}
          placeholder={A.emailPlaceholder}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          ltr
          error={problems.email && A.fields[problems.email]}
        />
        <TextField
          label={A.passwordLabel}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setProblems((p) => ({ ...p, password: undefined }));
          }}
          secure
          ltr
          autoCapitalize="none"
          error={problems.password && A.fields[problems.password]}
          onSubmitEditing={submit}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Checkbox label={A.rememberMe} checked={remember} onChange={setRemember} />
          <TextLink size={13} color="brand-text" label={A.forgotPassword} onPress={() => setNotice(true)} />
        </View>
        {notice && (
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.tint, borderRadius: 14, padding: 14 }}>
            <Txt size={13} color="on-tint">{S.signInSoon}</Txt>
          </View>
        )}
        <Spacer />
        <Button label={A.signInButton} onPress={submit} />
        <Button variant="ghost" label={A.google} onPress={() => setNotice(true)} />
        <View style={{ alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
          <Button variant="ghost" label={A.tryGuest} onPress={onGuest} />
          <Txt size={12} color="ink-muted" center>{t.signIn.guestHelper}</Txt>
        </View>
      </View>
    </ScrollView>
  );
}
