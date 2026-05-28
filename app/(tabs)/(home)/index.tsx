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
import { Monitor, Mic, Globe, ChevronRight, Plus, BookOpen } from 'lucide-react-native';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import { listScripts, createScript } from '@/utils/scriptStore';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import type { Script } from '@/types/script';

const FLOATING_TAB_BAR_HEIGHT = 80;

export default function HomeScreen() {
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  const router = useRouter();

  const [recentScripts, setRecentScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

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

  const handleCreateScript = useCallback(async () => {
    console.log('[HomeScreen] Create script button pressed');
    if (creating) return;
    setCreating(true);
    try {
      const script = await createScript({ title: t('untitledScript'), content: '' });
      console.log('[HomeScreen] new script created:', script.id);
      router.push(`/teleprompter/${script.id}`);
    } catch (err) {
      console.warn('[HomeScreen] createScript failed:', err);
    } finally {
      setCreating(false);
    }
  }, [creating, t, router]);

  const handleOpenLibrary = useCallback(() => {
    console.log('[HomeScreen] Open library button pressed');
    router.push('/(tabs)/(library)');
  }, [router]);

  const handleOpenScript = useCallback((scriptId: string) => {
    console.log('[HomeScreen] Recent script pressed:', scriptId);
    router.push(`/teleprompter/${scriptId}`);
  }, [router]);

  const handleFeatureCardPress = useCallback((index: number) => {
    if (index === 0) {
      console.log('[HomeScreen] Feature card pressed: Iniciar Teleprompter');
      handleCreateScript();
    } else if (index === 1) {
      console.log('[HomeScreen] Feature card pressed: Tomadas');
      router.push('/(tabs)/(library)');
    } else {
      console.log('[HomeScreen] Feature card pressed: Idioma');
      router.push('/(tabs)/settings');
    }
  }, [handleCreateScript, router]);

  const greeting = t('appName');
  const tagline = t('appTagline');

  const features = [
    {
      icon: <Monitor size={22} color={C.primary} />,
      title: t('startTeleprompter'),
      desc: t('bodyPlaceholder').split('\n')[0],
    },
    {
      icon: <Mic size={22} color={C.accent} />,
      title: t('takesGalleryTitle'),
      desc: t('noTakesYetDesc'),
    },
    {
      icon: <Globe size={22} color={C.success} />,
      title: t('language'),
      desc: `${t('portuguese')} · ${t('english')} · ${t('spanish')}`,
    },
  ];

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: C.background }]}
      contentContainerStyle={[styles.content, { paddingBottom: FLOATING_TAB_BAR_HEIGHT + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.greeting, { color: C.text }]}>{greeting}</Text>
        <Text style={[styles.tagline, { color: C.textSecondary }]}>{tagline}</Text>
      </View>

      {/* Feature cards */}
      <View style={styles.cardsRow}>
        {features.map((f, i) => (
          <AnimatedPressable
            key={i}
            style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}
            onPress={() => handleFeatureCardPress(i)}
          >
            <View style={[styles.cardIcon, { backgroundColor: C.primaryMuted }]}>{f.icon}</View>
            <Text style={[styles.cardTitle, { color: C.text }]}>{f.title}</Text>
            <Text style={[styles.cardDesc, { color: C.textTertiary }]} numberOfLines={2}>{f.desc}</Text>
          </AnimatedPressable>
        ))}
      </View>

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
          disabled={creating}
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
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 60 },
  header: { marginBottom: 28 },
  greeting: { fontSize: 28, fontWeight: '700', marginBottom: 6 },
  tagline: { fontSize: 15, lineHeight: 22 },
  cardsRow: { flexDirection: 'row', gap: 10, marginBottom: 28 },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 12, fontWeight: '600' },
  cardDesc: { fontSize: 11, lineHeight: 15 },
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
