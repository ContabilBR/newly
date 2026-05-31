import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  Pressable,
  Platform,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { Stack, useLocalSearchParams, useFocusEffect, useRouter } from 'expo-router';
import { useToast } from '@/components/Toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { SettingsSlider } from '@/components/SettingsSlider';
import { ColorPicker } from '@/components/ColorPicker';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import {
  FONT_FAMILIES,
  TEXT_COLORS,
  BG_COLORS,
  READING_LINE_COLORS,
} from '@/constants/teleprompterAppearance';
import {
  getRecordingPrefs,
  updateRecordingPrefs,
  type RecordingPrefs,
  DEFAULT_RECORDING_PREFS,
} from '@/utils/prefsStore';
import { getScript, updateScript, listScripts } from '@/utils/scriptStore';
import { TeleprompterSettings } from '@/types/script';

const VIDEO_QUALITIES: RecordingPrefs['videoQuality'][] = ['720p', '1080p', '2160p'];
const COUNTDOWN_OPTIONS: RecordingPrefs['countdownSeconds'][] = [0, 3, 5, 10];

const DEFAULT_SCRIPT_SETTINGS: TeleprompterSettings = {
  fontSize: 28,
  fontFamily: 'System',
  textColor: '#ffffff',
  backgroundColor: '#000000',
  lineHeight: 1.6,
  horizontalMargin: 24,
  readingLineOpacity: 0.6,
  readingLinePosition: 0.4,
  readingLineColor: '#d946ef',
};

export default function RecordingSettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  const router = useRouter();
  const { showToast } = useToast();

  const { scriptId } = useLocalSearchParams<{ scriptId?: string }>();

  const [prefs, setPrefs] = useState<RecordingPrefs>({ ...DEFAULT_RECORDING_PREFS });
  const [scriptSettings, setScriptSettings] = useState<TeleprompterSettings>({ ...DEFAULT_SCRIPT_SETTINGS });
  const [effectiveScriptId, setEffectiveScriptId] = useState<string | undefined>(
    scriptId && scriptId !== 'unsaved' ? scriptId : undefined
  );

  const hasScript = !!effectiveScriptId;

  useFocusEffect(
    useCallback(() => {
      console.log('[RecordingSettings] Screen focused — loading prefs, scriptId:', scriptId);
      getRecordingPrefs().then((p) => {
        console.log('[RecordingSettings] Prefs loaded:', p);
        setPrefs(p);
      }).catch((err) => {
        console.warn('[RecordingSettings] Failed to load prefs:', err);
      });

      const sid = scriptId && scriptId !== 'unsaved' ? scriptId : undefined;
      if (sid) {
        setEffectiveScriptId(sid);
        getScript(sid).then((s) => {
          if (s?.settings) {
            console.log('[RecordingSettings] Script settings loaded for:', sid);
            setScriptSettings((prev) => ({ ...prev, ...s.settings }));
          }
        }).catch((err) => {
          console.warn('[RecordingSettings] Failed to load script settings:', err);
        });
      } else {
        // Recovery: scriptId is missing or 'unsaved' — find the most recently updated script
        listScripts().then((all) => {
          if (all.length === 0) {
            console.warn('[RecordingSettings] No scripts found, appearance section will be unavailable');
            setEffectiveScriptId(undefined);
            return;
          }
          const sorted = [...all].sort((a, b) => {
            const ta = new Date(a.updated_at || a.created_at || 0).getTime();
            const tb = new Date(b.updated_at || b.created_at || 0).getTime();
            return tb - ta;
          });
          const recovered = sorted[0];
          console.log('[RecordingSettings] Recovered most recent script as effective:', recovered.id);
          setEffectiveScriptId(recovered.id);
          if (recovered.settings) {
            setScriptSettings((prev) => ({ ...prev, ...recovered.settings }));
          }
        }).catch((err) => {
          console.warn('[RecordingSettings] Recovery via listScripts failed:', err);
        });
      }
    }, [scriptId])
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

  const updateAppearance = useCallback(async (patch: Partial<TeleprompterSettings>) => {
    const sid = effectiveScriptId;
    if (!sid) {
      console.warn('[RecordingSettings] Cannot save appearance: no effective scriptId');
      showToast(t('saveError'), 'error');
      return;
    }
    console.log('[RecordingSettings] Updating script appearance for', sid, ':', patch);
    const next = { ...scriptSettings, ...patch };
    setScriptSettings(next);
    try {
      await updateScript(sid, { settings: next });
    } catch (err) {
      console.warn('[RecordingSettings] Failed to save script settings:', err);
      showToast(t('saveError'), 'error');
    }
  }, [effectiveScriptId, scriptSettings, showToast, t]);

  const handleSave = useCallback(() => {
    console.log('[RecordingSettings] Save & Back pressed');
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    showToast(t('savedToast'), 'success');
    setTimeout(() => {
      router.back();
    }, 600);
  }, [router, showToast, t]);

  const qualityLabel = (q: RecordingPrefs['videoQuality']) => {
    if (q === '720p') return t('quality720p');
    if (q === '1080p') return t('quality1080p');
    return t('quality4k');
  };

  const countdownLabel = (s: RecordingPrefs['countdownSeconds']) => {
    if (s === 0) return t('noCountdown');
    return `${s}s`;
  };

  const fontSizeLabel = `${t('fontSize')}: ${scriptSettings.fontSize || 28}px`;
  const lineSpacingLabel = `${t('lineSpacing')}: ${(scriptSettings.lineHeight || 1.6).toFixed(1)}x`;
  const marginsLabel = `${t('margins')}: ${scriptSettings.horizontalMargin || 24}px`;
  const positionLabel = `${t('position')}: ${Math.round((scriptSettings.readingLinePosition || 0.4) * 100)}%`;
  const opacityLabel = `${t('opacity')}: ${Math.round((scriptSettings.readingLineOpacity ?? 0.6) * 100)}%`;
  const readingLineColorLabel = `${t('readingLine')} ${t('color')}`;

  const previewFontFamily = scriptSettings.fontFamily === 'System' ? undefined : scriptSettings.fontFamily;
  const previewFontSize = scriptSettings.fontSize || 28;
  const previewTextColor = scriptSettings.textColor || '#ffffff';
  const previewBgColor = scriptSettings.backgroundColor || '#000000';
  const previewLineHeight = (scriptSettings.fontSize || 28) * (scriptSettings.lineHeight || 1.6);

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <Stack.Screen
        options={{
          title: t('recordingPreferences'),
          headerBackButtonDisplayMode: 'minimal',
          headerRight: () => (
            <Pressable
              onPress={handleSave}
              hitSlop={8}
              style={({ pressed }) => [
                styles.headerSaveButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('save')}
            >
              <Text style={styles.headerSaveButtonText}>{t('save')}</Text>
            </Pressable>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Section: Typography (per-script) ── */}
        {hasScript && (
          <>
            <SectionHeader title={t('sectionTypography')} C={C} />

            {/* Font size */}
            <View style={[styles.card, { backgroundColor: '#1a1030', borderColor: 'rgba(255,255,255,0.1)' }]}>
              <SettingsSlider
                label={fontSizeLabel}
                value={scriptSettings.fontSize || 28}
                min={16}
                max={60}
                step={2}
                onValueChange={(v) => {
                  console.log('[RecordingSettings] Font size changed:', v);
                  updateAppearance({ fontSize: v });
                }}
              />

              {/* Font family */}
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 10 }}>
                {t('fontFamily')}
              </Text>
              <View style={styles.pillRow}>
                {FONT_FAMILIES.map((ff) => {
                  const active = scriptSettings.fontFamily === ff.value;
                  return (
                    <AnimatedPressable
                      key={ff.value}
                      onPress={() => {
                        console.log('[RecordingSettings] Font family selected:', ff.value);
                        if (Platform.OS === 'ios') Haptics.selectionAsync();
                        updateAppearance({ fontFamily: ff.value });
                      }}
                      style={{ flex: 1 }}
                    >
                      <View style={[
                        styles.pill,
                        active
                          ? { backgroundColor: 'rgba(217,70,239,0.3)', borderColor: '#d946ef' }
                          : { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.1)' },
                      ]}>
                        <Text style={[styles.pillText, { color: '#fff' }]}>{ff.label}</Text>
                      </View>
                    </AnimatedPressable>
                  );
                })}
              </View>
            </View>

            {/* Live preview */}
            <View style={[styles.card, { backgroundColor: previewBgColor, borderColor: 'rgba(255,255,255,0.15)', minHeight: 80 }]}>
              <Text style={{ color: 'rgba(255,255,255,0.4)', fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>
                {t('livePreview')}
              </Text>
              <Text style={{
                fontSize: previewFontSize,
                color: previewTextColor,
                lineHeight: previewLineHeight,
                fontFamily: previewFontFamily,
              }}>
                The quick brown fox jumps over the lazy dog.
              </Text>
            </View>
          </>
        )}

        {/* ── Section: Appearance (per-script) ── */}
        {hasScript && (
          <>
            <SectionHeader title={t('sectionAppearance')} C={C} />

            <View style={[styles.card, { backgroundColor: '#1a1030', borderColor: 'rgba(255,255,255,0.1)' }]}>
              <ColorPicker
                label={t('textColor')}
                colors={TEXT_COLORS}
                selected={scriptSettings.textColor || '#ffffff'}
                onSelect={(c) => {
                  console.log('[RecordingSettings] Text color selected:', c);
                  updateAppearance({ textColor: c });
                }}
              />

              <ColorPicker
                label={t('backgroundColor')}
                colors={BG_COLORS}
                selected={scriptSettings.backgroundColor || '#000000'}
                onSelect={(c) => {
                  console.log('[RecordingSettings] Background color selected:', c);
                  updateAppearance({ backgroundColor: c });
                }}
              />

              <SettingsSlider
                label={lineSpacingLabel}
                value={scriptSettings.lineHeight || 1.6}
                min={1.0}
                max={3.0}
                step={0.1}
                onValueChange={(v) => {
                  console.log('[RecordingSettings] Line spacing changed:', v);
                  updateAppearance({ lineHeight: parseFloat(v.toFixed(1)) });
                }}
              />

              <SettingsSlider
                label={marginsLabel}
                value={scriptSettings.horizontalMargin || 24}
                min={8}
                max={80}
                step={4}
                onValueChange={(v) => {
                  console.log('[RecordingSettings] Horizontal margin changed:', v);
                  updateAppearance({ horizontalMargin: v });
                }}
              />
            </View>
          </>
        )}

        {/* ── Section: Reading line (per-script) ── */}
        {hasScript && (
          <>
            <SectionHeader title={t('sectionReadingLine')} C={C} />

            <View style={[styles.card, { backgroundColor: '#1a1030', borderColor: 'rgba(255,255,255,0.1)' }]}>
              <SettingsSlider
                label={positionLabel}
                value={scriptSettings.readingLinePosition || 0.4}
                min={0.1}
                max={0.9}
                step={0.05}
                onValueChange={(v) => {
                  console.log('[RecordingSettings] Reading line position changed:', v);
                  updateAppearance({ readingLinePosition: parseFloat(v.toFixed(2)) });
                }}
              />

              <SettingsSlider
                label={opacityLabel}
                value={scriptSettings.readingLineOpacity ?? 0.6}
                min={0}
                max={1}
                step={0.1}
                onValueChange={(v) => {
                  console.log('[RecordingSettings] Reading line opacity changed:', v);
                  updateAppearance({ readingLineOpacity: parseFloat(v.toFixed(1)) });
                }}
              />

              <ColorPicker
                label={readingLineColorLabel}
                colors={READING_LINE_COLORS}
                selected={scriptSettings.readingLineColor || '#d946ef'}
                onSelect={(c) => {
                  console.log('[RecordingSettings] Reading line color selected:', c);
                  updateAppearance({ readingLineColor: c });
                }}
              />
            </View>
          </>
        )}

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

      {/* Fixed-bottom save button — always visible across Web, iOS, Android */}
      <View style={[
        styles.saveButtonContainer,
        {
          backgroundColor: C.background,
          borderTopColor: C.border,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 16,
        },
      ]}>
        <Pressable
          onPress={handleSave}
          style={({ pressed }) => [
            styles.saveButton,
            { opacity: pressed ? 0.85 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('saveAndBack')}
        >
          <Text style={styles.saveButtonText}>{t('saveAndBack')}</Text>
        </Pressable>
      </View>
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
  saveButtonContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  saveButton: {
    height: 52,
    backgroundColor: '#0A84FF',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headerSaveButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#0A84FF',
    borderRadius: 8,
    marginRight: Platform.OS === 'web' ? 12 : 0,
  },
  headerSaveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
