import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Platform,
  ActivityIndicator,
  useColorScheme,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useVideoPlayer, VideoView } from 'expo-video';
import { saveToPromptrollAlbum } from '@/utils/mediaAlbum';
import * as Haptics from 'expo-haptics';
import { ArrowLeft, Save, Trash2, RotateCcw, Download, Video, Share2 } from 'lucide-react-native';
import * as Sharing from 'expo-sharing';
import { LinearGradient } from 'expo-linear-gradient';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import { useInterstitialAd } from '@/hooks/useInterstitialAd';
import { getTake, deleteTake, updateTake } from '@/utils/scriptStore';
import { getRecordingPrefs } from '@/utils/prefsStore';
import type { Take } from '@/utils/scriptStore';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function ReviewTakeScreen() {
  const { t } = useTranslation();
  const { takeId, scriptId: paramScriptId } = useLocalSearchParams<{ takeId: string; scriptId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { maybeShowInterstitial } = useInterstitialAd();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [take, setTake] = useState<Take | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingGallery, setSavingGallery] = useState(false);
  const [savedToGallery, setSavedToGallery] = useState(false);
  const [mirrorOutput, setMirrorOutput] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);



  const player = useVideoPlayer(take?.uri ?? null, (p) => {
    p.loop = true;
    p.play();
  });

  useEffect(() => {
    console.log('[ReviewTake] Loading take:', takeId);
    loadTake();
    // Load mirror pref
    getRecordingPrefs().then((p) => {
      setMirrorOutput(p.mirrorOutput);
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takeId]);

  const loadTake = async () => {
    try {
      const loaded = await getTake(takeId);
      console.log('[ReviewTake] Take loaded:', loaded?.id, 'uri:', loaded?.uri);
      setTake(loaded);
      setSavedToGallery(loaded?.savedToGallery ?? false);
    } catch (err) {
      console.error('[ReviewTake] Failed to load take:', err);
      showToast(t('playbackError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTake = useCallback(() => {
    console.log('[ReviewTake] Save take button pressed, takeId:', takeId);
    if (Platform.OS === 'ios') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast(t('takeSaved'), 'success');
    maybeShowInterstitial();
    if (router.canGoBack()) {
      router.back();
    }
  }, [takeId, router, showToast, t, maybeShowInterstitial]);

  const handleSaveToGallery = useCallback(async () => {
    if (!take?.uri) return;
    if (take.savedToGallery) {
      console.log('[ReviewTake] Already saved to album, skipping');
      showToast(t('savedToGallery'), 'info');
      return;
    }
    console.log('[ReviewTake] Save to gallery pressed, uri:', take.uri);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSavingGallery(true);
    try {
      const result = await saveToPromptrollAlbum(take.uri);
      if (!result.ok) {
        if (result.reason === 'PERMISSION_DENIED') {
          showToast(t('albumPermissionDenied'), 'error');
        } else {
          showToast(t('albumSaveError'), 'error');
        }
        return;
      }
      await updateTake(take.id, { savedToGallery: true });
      setSavedToGallery(true);
      console.log('[ReviewTake] Saved to PromptRoll album successfully');
      showToast(t('savedToGallery'), 'success');
    } finally {
      setSavingGallery(false);
    }
  }, [take, showToast, t]);

  const handleDiscard = useCallback(() => {
    console.log('[ReviewTake] Discard button pressed, takeId:', takeId);
    setShowDiscardConfirm(true);
  }, [takeId]);

  const confirmDiscard = useCallback(async () => {
    console.log('[ReviewTake] Discard confirmed, deleting take:', takeId);
    setShowDiscardConfirm(false);
    try {
      await deleteTake(takeId);
      showToast(t('takeDiscarded'), 'success');
      if (router.canGoBack()) {
        router.back();
      }
    } catch (err) {
      console.error('[ReviewTake] Delete take failed:', err);
      showToast(t('takeDeleteError'), 'error');
    }
  }, [takeId, router, showToast, t]);

  const handleShare = useCallback(async () => {
    if (!take?.uri) return;
    console.log('[ReviewTake] Share button pressed, uri:', take.uri);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSharing(true);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        showToast(t('sharingUnavailable'), 'error');
        return;
      }
      await Sharing.shareAsync(take.uri, {
        mimeType: 'video/mp4',
        UTI: 'public.mpeg-4',
        dialogTitle: t('shareTake'),
      });
      console.log('[ReviewTake] Share sheet opened');
    } catch (err) {
      console.error('[ReviewTake] Share failed:', err);
      showToast(t('error'), 'error');
    } finally {
      setSharing(false);
    }
  }, [take, showToast, t]);

  /** Re-record: delete current take and go back to teleprompter */
  const handleRerecord = useCallback(async () => {
    console.log('[ReviewTake] Re-record button pressed, takeId:', takeId, 'scriptId:', take?.scriptId ?? paramScriptId);
    const scriptId = take?.scriptId ?? paramScriptId;
    try {
      await deleteTake(takeId);
    } catch (err) {
      console.warn('[ReviewTake] Delete before re-record failed:', err);
    }
    if (scriptId) {
      router.replace({ pathname: '/teleprompter/[id]', params: { id: scriptId } });
    } else if (router.canGoBack()) {
      router.back();
    }
  }, [takeId, take, paramScriptId, router]);

  /** Keep & record another: keep current take, navigate to teleprompter */
  const handleKeepAndRecordAnother = useCallback(() => {
    console.log('[ReviewTake] Keep & record another pressed, takeId:', takeId, 'scriptId:', take?.scriptId ?? paramScriptId);
    const scriptId = take?.scriptId ?? paramScriptId;
    maybeShowInterstitial();
    if (scriptId) {
      router.replace({ pathname: '/teleprompter/[id]', params: { id: scriptId } });
    } else if (router.canGoBack()) {
      router.back();
    }
  }, [take, paramScriptId, router, takeId, maybeShowInterstitial]);

  const durationDisplay = take ? formatDuration(take.durationMs) : '--:--';
  const dateDisplay = take ? formatDate(take.createdAt) : '';
  const takeName = take?.name ?? `${t('takeName')} ${dateDisplay}`;

  // Mirror transform for review player (respects mirrorOutput pref)
  const videoTransform = mirrorOutput ? [{ scaleX: -1 }] : undefined;

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color="#d946ef" size="large" />
      </View>
    );
  }

  if (!take) {
    return (
      <View style={{ flex: 1, backgroundColor: C.background, justifyContent: 'center', alignItems: 'center', padding: 32 }}>
        <Text style={{ color: C.text, fontSize: 16, textAlign: 'center' }}>{t('playbackError')}</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20 }}>
          <Text style={{ color: C.primary, fontSize: 15 }}>{t('cancel')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <AnimatedPressable onPress={() => {
          console.log('[ReviewTake] Back button pressed');
          router.back();
        }}>
          <View style={styles.iconBtn}>
            <ArrowLeft size={20} color="#fff" />
          </View>
        </AnimatedPressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{t('reviewTake')}</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Discard Confirm Modal */}
      <Modal
        visible={showDiscardConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDiscardConfirm(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 }}>
          <View style={{
            backgroundColor: C.surface,
            borderRadius: 20,
            padding: 24,
            borderWidth: 1,
            borderColor: C.border,
          }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginBottom: 8 }}>
              {t('discardConfirm')}
            </Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginBottom: 24, lineHeight: 20 }}>
              {t('discardConfirmDesc')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowDiscardConfirm(false)} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: C.border,
                }}>
                  <Text style={{ color: C.text, fontWeight: '700' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={confirmDiscard} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.danger,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('discardTake')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
        {/* Video player */}
        <View style={[styles.playerContainer, videoTransform ? { transform: videoTransform } : undefined]}>
          <VideoView
            player={player}
            style={styles.video}
            contentFit="contain"
            nativeControls
          />
        </View>

        {/* Take info */}
        <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 4 }}>
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }} numberOfLines={2}>
            {takeName}
          </Text>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
            <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>
              {t('takeDuration')}
              {': '}
              {durationDisplay}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>
              {t('takeRecorded')}
              {': '}
              {dateDisplay}
            </Text>
          </View>
        </View>

        {/* Action buttons */}
        <View style={{ paddingHorizontal: 20, paddingTop: 24, gap: 12 }}>
          {/* Primary: Save take */}
          <AnimatedPressable onPress={handleSaveTake}>
            <LinearGradient
              colors={['#d946ef', '#ec4899']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.primaryBtn}
            >
              <Save size={20} color="#fff" />
              <Text style={styles.primaryBtnText}>{t('saveTake')}</Text>
            </LinearGradient>
          </AnimatedPressable>

          {/* Secondary: Save to gallery */}
          <AnimatedPressable onPress={handleSaveToGallery} style={{ opacity: savedToGallery ? 0.6 : 1 }}>
            <View style={[styles.secondaryBtn, { borderColor: savedToGallery ? '#22c55e' : 'rgba(255,255,255,0.25)' }]}>
              {savingGallery
                ? <ActivityIndicator size="small" color="#fff" />
                : <Download size={20} color={savedToGallery ? '#22c55e' : '#fff'} />
              }
              <Text style={[styles.secondaryBtnText, { color: savedToGallery ? '#22c55e' : '#fff' }]}>
                {savedToGallery ? t('savedToGallery') : t('saveToGallery')}
              </Text>
            </View>
          </AnimatedPressable>

          {/* Share take */}
          <AnimatedPressable onPress={handleShare} style={{ opacity: sharing ? 0.6 : 1 }}>
            <View style={styles.secondaryBtn}>
              {sharing
                ? <ActivityIndicator size="small" color="#fff" />
                : <Share2 size={20} color="#fff" />
              }
              <Text style={styles.secondaryBtnText}>{t('share')}</Text>
            </View>
          </AnimatedPressable>

          {/* Re-record (deletes current take) */}
          <AnimatedPressable onPress={handleRerecord}>
            <View style={styles.secondaryBtn}>
              <RotateCcw size={20} color="#fff" />
              <Text style={styles.secondaryBtnText}>{t('rerecord')}</Text>
            </View>
          </AnimatedPressable>

          {/* Keep & record another (keeps current take) */}
          <AnimatedPressable onPress={handleKeepAndRecordAnother}>
            <View style={[styles.secondaryBtn, { borderColor: 'rgba(217,70,239,0.5)' }]}>
              <Video size={20} color="#d946ef" />
              <Text style={[styles.secondaryBtnText, { color: '#d946ef' }]}>{t('keepAndRecordAnother')}</Text>
            </View>
          </AnimatedPressable>

          {/* Discard */}
          <AnimatedPressable onPress={handleDiscard}>
            <View style={[styles.secondaryBtn, { borderColor: '#ef4444' }]}>
              <Trash2 size={20} color="#ef4444" />
              <Text style={[styles.secondaryBtnText, { color: '#ef4444' }]}>{t('discardTake')}</Text>
            </View>
          </AnimatedPressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.8)',
    gap: 12,
  },
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playerContainer: {
    width: '100%',
    aspectRatio: 9 / 16,
    backgroundColor: '#111',
  },
  video: {
    flex: 1,
  },
  primaryBtn: {
    height: 54,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    height: 54,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  secondaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
