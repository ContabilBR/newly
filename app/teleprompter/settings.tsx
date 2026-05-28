import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  Platform,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import {
  getRecordingPrefs,
  updateRecordingPrefs,
  type RecordingPrefs,
  DEFAULT_RECORDING_PREFS,
} from '@/utils/prefsStore';

const VIDEO_QUALITIES: RecordingPrefs['videoQuality'][] = ['720p', '1080p', '2160p'];
const COUNTDOWN_OPTIONS: RecordingPrefs['countdownSeconds'][] = [0, 3, 5, 10];

export default function RecordingSettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [prefs, setPrefs] = useState<RecordingPrefs>({ ...DEFAULT_RECORDING_PREFS });

  useFocusEffect(
    useCallback(() => {
      console.log('[RecordingSettings] Screen focused — loading prefs');
      getRecordingPrefs().then((p) => {
        console.log('[RecordingSettings] Prefs loaded:', p);
        setPrefs(p);
      }).catch((err) => {
        console.warn('[RecordingSettings] Failed to load prefs:', err);
      });
    }, [])
  );

  const update = useCallback(async (patch: Partial<RecordingPrefs>) => {
    console.log('[RecordingSettings] Updating prefs:', patch);
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      await updateRecordingPrefs(patch);
    } catch (err) {
      console.warn('[RecordingSettings] Failed to save prefs:', err);
    }
  }, [prefs]);

  const qualityLabel = (q: RecordingPrefs['videoQuality']) => {
    if (q === '720p') return t('quality720p');
    if (q === '1080p') return t('quality1080p');
    return t('quality4k');
  };

  const countdownLabel = (s: RecordingPrefs['countdownSeconds']) => {
    if (s === 0) return t('noCountdown');
    return `${s}s`;
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <Stack.Screen
        options={{
          title: t('recordingPreferences'),
          headerBackButtonDisplayMode: 'minimal',
        }}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Section: Video ── */}
        <SectionHeader title={t('sectionVideo')} C={C} />

        {/* Video quality */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <Text style={[styles.rowLabel, { color: C.text }]}>{t('videoQuality')}</Text>
          <Text style={[styles.rowSub, { color: C.textTertiary }]}>{t('videoQualityDesc')}</Text>
          <View style={styles.pillRow}>
            {VIDEO_QUALITIES.map((q) => {
              const active = prefs.videoQuality === q;
              return (
                <AnimatedPressable
                  key={q}
                  onPress={() => {
                    console.log('[RecordingSettings] Video quality selected:', q);
                    if (Platform.OS === 'ios') Haptics.selectionAsync();
                    update({ videoQuality: q });
                  }}
                  style={{ flex: 1 }}
                >
                  <View style={[
                    styles.pill,
                    active
                      ? { backgroundColor: C.primary, borderColor: C.primary }
                      : { backgroundColor: C.surfaceSecondary, borderColor: C.border },
                  ]}>
                    <Text style={[styles.pillText, { color: active ? '#fff' : C.textSecondary }]}>
                      {qualityLabel(q)}
                    </Text>
                  </View>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>

        {/* Camera facing */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <Text style={[styles.rowLabel, { color: C.text }]}>{t('cameraFacing')}</Text>
          <View style={[styles.pillRow, { marginTop: 12 }]}>
            {(['front', 'back'] as const).map((facing) => {
              const active = prefs.cameraFacing === facing;
              const label = facing === 'front' ? t('frontCamera') : t('backCamera');
              return (
                <AnimatedPressable
                  key={facing}
                  onPress={() => {
                    console.log('[RecordingSettings] Camera facing selected:', facing);
                    if (Platform.OS === 'ios') Haptics.selectionAsync();
                    // Auto-adjust mirrorPreview default when switching camera
                    update({ cameraFacing: facing, mirrorPreview: facing === 'front' });
                  }}
                  style={{ flex: 1 }}
                >
                  <View style={[
                    styles.pill,
                    active
                      ? { backgroundColor: C.primary, borderColor: C.primary }
                      : { backgroundColor: C.surfaceSecondary, borderColor: C.border },
                  ]}>
                    <Text style={[styles.pillText, { color: active ? '#fff' : C.textSecondary }]}>
                      {label}
                    </Text>
                  </View>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>

        {/* Mirror preview */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <SwitchRow
            label={t('mirrorPreview')}
            value={prefs.mirrorPreview}
            onValueChange={(v) => {
              console.log('[RecordingSettings] Mirror preview toggled:', v);
              if (Platform.OS === 'ios') Haptics.selectionAsync();
              update({ mirrorPreview: v });
            }}
            C={C}
          />
        </View>

        {/* Mirror output */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <SwitchRow
            label={t('mirrorFinalVideo')}
            value={prefs.mirrorOutput}
            onValueChange={(v) => {
              console.log('[RecordingSettings] Mirror output toggled:', v);
              if (Platform.OS === 'ios') Haptics.selectionAsync();
              update({ mirrorOutput: v });
            }}
            C={C}
          />
        </View>

        {/* ── Section: Countdown ── */}
        <SectionHeader title={t('sectionCountdown')} C={C} />

        {/* Countdown duration */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <Text style={[styles.rowLabel, { color: C.text }]}>{t('countdownDuration')}</Text>
          <View style={[styles.pillRow, { marginTop: 12 }]}>
            {COUNTDOWN_OPTIONS.map((s) => {
              const active = prefs.countdownSeconds === s;
              return (
                <AnimatedPressable
                  key={s}
                  onPress={() => {
                    console.log('[RecordingSettings] Countdown seconds selected:', s);
                    if (Platform.OS === 'ios') Haptics.selectionAsync();
                    update({ countdownSeconds: s });
                  }}
                  style={{ flex: 1 }}
                >
                  <View style={[
                    styles.pill,
                    active
                      ? { backgroundColor: C.primary, borderColor: C.primary }
                      : { backgroundColor: C.surfaceSecondary, borderColor: C.border },
                  ]}>
                    <Text style={[styles.pillText, { color: active ? '#fff' : C.textSecondary }]}>
                      {countdownLabel(s)}
                    </Text>
                  </View>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>

        {/* Countdown sound */}
        <View style={[styles.card, { backgroundColor: C.surface, borderColor: C.border }]}>
          <SwitchRow
            label={t('countdownSound')}
            value={prefs.countdownSoundEnabled}
            onValueChange={(v) => {
              console.log('[RecordingSettings] Countdown sound toggled:', v);
              if (Platform.OS === 'ios') Haptics.selectionAsync();
              update({ countdownSoundEnabled: v });
            }}
            C={C}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function SectionHeader({ title, C }: { title: string; C: typeof LIGHT_COLORS }) {
  return (
    <Text style={{
      fontSize: 12,
      fontWeight: '700',
      color: C.textTertiary,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: 8,
      marginTop: 24,
      paddingHorizontal: 20,
    }}>
      {title}
    </Text>
  );
}

function SwitchRow({
  label,
  value,
  onValueChange,
  C,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  C: typeof LIGHT_COLORS;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 15, color: C.text, fontWeight: '500', flex: 1, marginRight: 12 }}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: C.border, true: C.primary }}
        thumbColor={Platform.OS === 'android' ? (value ? '#fff' : C.textTertiary) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 4,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
