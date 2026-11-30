import { Alexandria_400Regular, Alexandria_500Medium, Alexandria_600SemiBold, Alexandria_700Bold } from '@expo-google-fonts/alexandria';
import { IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexSans_600SemiBold, IBMPlexSans_700Bold } from '@expo-google-fonts/ibm-plex-sans';
import { NotoSansArabic_400Regular, NotoSansArabic_500Medium, NotoSansArabic_600SemiBold, NotoSansArabic_700Bold } from '@expo-google-fonts/noto-sans-arabic';
import { Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold } from '@expo-google-fonts/sora';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LanguageProvider, useLanguage } from './src/i18n';
import { clearProfile, loadProfile, saveProfile } from './src/profile';
import { Intro } from './src/screens/Intro';
import { Onboarding } from './src/screens/Onboarding';
import { SignIn } from './src/screens/SignIn';
import { Splash } from './src/screens/Splash';
import { APP_STRINGS } from './src/strings';
import { useColors } from './src/theme';
import { Button, Screen, Spacer, Txt } from './src/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

type Stage = 'splash' | 'intro' | 'signIn' | 'onboarding' | 'home';

// Stand-in until the Home screen is ported.
function HomePlaceholder({ onRestart }: { onRestart: () => void }) {
  const { lang } = useLanguage();
  const S = APP_STRINGS[lang];
  return (
    <Screen gap={16}>
      <Spacer />
      <Txt center color="ink-muted">{S.homeSoon}</Txt>
      <Spacer />
      <Button label={S.restart} onPress={onRestart} />
    </Screen>
  );
}

function Flow() {
  const [stage, setStage] = useState<Stage>('splash');

  useEffect(() => {
    if (stage !== 'splash') return;
    let cancelled = false;
    Promise.all([loadProfile(), new Promise((done) => setTimeout(done, 1400))]).then(([profile]) => {
      if (!cancelled) setStage(profile?.completed ? 'home' : 'intro');
    });
    return () => {
      cancelled = true;
    };
  }, [stage]);

  if (stage === 'splash') return <Splash />;
  if (stage === 'intro') return <Intro onDone={() => setStage('signIn')} />;
  if (stage === 'signIn') return <SignIn onGuest={() => setStage('onboarding')} />;
  if (stage === 'onboarding') {
    return (
      <Onboarding
        onDone={(profile) => {
          saveProfile(profile);
          setStage('home');
        }}
      />
    );
  }
  return (
    <HomePlaceholder
      onRestart={() => {
        clearProfile();
        setStage('splash');
      }}
    />
  );
}

// In a wide browser window the preview keeps a phone's width.
function Frame() {
  const colors = useColors();
  const { lang } = useLanguage();
  // The browser follows the document direction; on a phone the root view sets it, so a language change applies at once.
  const direction = Platform.OS === 'web' ? undefined : lang === 'ar' ? 'rtl' : 'ltr';
  return (
    <View style={{ flex: 1, backgroundColor: colors.line, alignItems: 'center', direction }}>
      <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 430 : undefined }}>
        <Flow />
      </View>
    </View>
  );
}

export default function App() {
  const [loaded, error] = useFonts({
    Alexandria_400Regular, Alexandria_500Medium, Alexandria_600SemiBold, Alexandria_700Bold,
    NotoSansArabic_400Regular, NotoSansArabic_500Medium, NotoSansArabic_600SemiBold, NotoSansArabic_700Bold,
    Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold,
    IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexSans_600SemiBold, IBMPlexSans_700Bold,
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <StatusBar style="auto" />
        <Frame />
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
