import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  useColorScheme,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Globe, ChevronRight, Plus, BookOpen, Video } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import { listScripts } from '@/utils/scriptStore';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import AdBanner from '@/components/AdBanner';
import type { Script } from '@/types/script';

const FLOATING_TAB_BAR_HEIGHT = 80;

const LANG_NAME_MAP: Record<string, string> = {
  pt: 'portuguese',
  en: 'english',
  es: 'spanish',
  fr: 'french',
  zh: 'chinese',
};

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [recentScripts, setRecentScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      console.log('[HomeScreen] focused — refreshing recent scripts');
      let active = true;
      setLoading(true);
      listScripts().then((scripts) => {
        if (!active) return;
        setRecentScripts(scripts.slice(0, 3));
        setLoading(false);
        console.log('[HomeScreen] loaded', scripts.length, 'scripts, showing', Math.min(scripts.length, 3));
      });
      return () => { active = false; };
    }, [])
  );

  const handleCreateScript = useCallback(() => {
    console.log('[HomeScreen] Create script pressed -> editor');
    router.push({ pathname: '/(tabs)/(library)/editor', params: { id: '' } });
  }, [router]);

  const handleOpenLibrary = useCallback(() => {
    console.log('[HomeScreen] Open library button pressed');
    router.push('/(tabs)/(library)');
  }, [router]);

  const handleOpenScript = useCallback((scriptId: string) => {
    console.log('[HomeScreen] Recent script pressed:', scriptId);
    router.push({ pathname: '/editor', params: { id: scriptId } });
  }, [router]);

  const handleLanguageRowPress = useCallback(() => {
    console.log('[HomeScreen] Language row pressed -> settings');
    router.push('/(tabs)/settings');
  }, [router]);

  const handleMyRecordingsPress = useCallback(() => {
    console.log('[HomeScreen] My recordings button pressed -> /teleprompter/takes');
    router.push('/teleprompter/takes');
  }, [router]);

  const greeting = t('appName');
  const tagline = t('appTagline');

  const langCode = i18n.language;
  const langKey = LANG_NAME_MAP[langCode];
  const langLabel = langKey ? t(langKey) : langCode.toUpperCase();
  const myRecordingsLabel = t('myRecordings');
  const appLanguageLabel = t('appLanguage');

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <ScrollView
        style={[styles.scroll, { backgroundColor: C.background }]}
        contentContainerStyle={[styles.content, { paddingBottom: 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.greeting, { color: C.text }]}>{greeting}</Text>
          <Text style={[styles.tagline, { color: C.textSecondary }]}>{tagline}</Text>
        </View>

        {/* Language row */}
        <AnimatedPressable
          style={[styles.langRow, { backgroundColor: C.surface, borderColor: C.border }]}
          onPress={handleLanguageRowPress}
        >
          <View style={[styles.langIconWrap, { backgroundColor: C.primaryMuted }]}>
            <Globe size={20} color={C.primary} />
          </View>
          <Text style={[styles.langLabel, { color: C.text }]}>{appLanguageLabel}</Text>
          <Text style={[styles.langValue, { color: C.textSecondary }]}>{langLabel}</Text>
          <ChevronRight size={16} color={C.textTertiary} />
        </AnimatedPressable>

        {/* My Recordings CTA */}
        <AnimatedPressable style={styles.recordingsBtn} onPress={handleMyRecordingsPress}>
          <LinearGradient
            colors={['#d946ef', '#ec4899']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.recordingsBtnGradient}
          >
            <Video size={20} color="#fff" />
            <Text style={styles.recordingsBtnText}>{myRecordingsLabel}</Text>
          </LinearGradient>
        </AnimatedPressable>

        {/* Recent scripts */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: C.text }]}>{t('myScripts')}</Text>
          {loading ? (
            <ActivityIndicator color={C.primary} style={styles.loader} />
          ) : recentScripts.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Text style={[styles.emptyText, { color: C.textTertiary }]}>{t('noScriptsDesc')}</Text>
            </View>
          ) : (
            recentScripts.map((script) => {
              const updatedLabel = script.updated_at ? new Date(script.updated_at).toLocaleDateString() : '';
              return (
                <TouchableOpacity
                  key={script.id}
                  style={[styles.scriptRow, { backgroundColor: C.surface, borderColor: C.border }]}
                  onPress={() => handleOpenScript(script.id)}
                  activeOpacity={0.7}
                >
                  <View style={styles.scriptInfo}>
                    <Text style={[styles.scriptTitle, { color: C.text }]} numberOfLines={1}>{script.title}</Text>
                    <Text style={[styles.scriptDate, { color: C.textTertiary }]}>{updatedLabel}</Text>
                  </View>
                  <ChevronRight size={16} color={C.textTertiary} />
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* CTAs */}
        <View style={styles.ctaRow}>
          <TouchableOpacity
            style={[styles.ctaPrimary, { backgroundColor: C.primary }]}
            onPress={handleCreateScript}
            activeOpacity={0.8}
          >
            <Plus size={18} color="#fff" />
            <Text style={styles.ctaPrimaryText}>{t('newScript')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ctaSecondary, { backgroundColor: C.surface, borderColor: C.border }]}
            onPress={handleOpenLibrary}
            activeOpacity={0.8}
          >
            <BookOpen size={18} color={C.primary} />
            <Text style={[styles.ctaSecondaryText, { color: C.primary }]}>{t('myScripts')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Ad banner — in flow, ABOVE the FloatingTabBar. The marginBottom reserves
          space for the floating tab bar without padding the banner's own background. */}
      <View style={{
        paddingBottom: 0,
        marginBottom: FLOATING_TAB_BAR_HEIGHT + insets.bottom,
        backgroundColor: C.background,
        alignItems: 'center',
      }}>
        <AdBanner />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 60 },
  header: { marginBottom: 28 },
  greeting: { fontSize: 28, fontWeight: '700', marginBottom: 6 },
  tagline: { fontSize: 15, lineHeight: 22 },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    marginBottom: 14,
  },
  langIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  langValue: {
    fontSize: 14,
  },
  recordingsBtn: {
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 28,
  },
  recordingsBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 18,
    borderRadius: 16,
  },
  recordingsBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  loader: { marginVertical: 16 },
  emptyBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: { fontSize: 14, textAlign: 'center' },
  scriptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  scriptInfo: { flex: 1 },
  scriptTitle: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  scriptDate: { fontSize: 12 },
  ctaRow: { flexDirection: 'row', gap: 12 },
  ctaPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
  },
  ctaPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  ctaSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1,
  },
  ctaSecondaryText: { fontSize: 15, fontWeight: '600' },
});
