import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Modal,
  Platform,
  Dimensions,
  ActivityIndicator,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { runOnJS } from 'react-native-reanimated';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import * as KeepAwake from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Slider from '@react-native-community/slider';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Minus,
  Plus,
  Settings,
  Mic,
  MicOff,
  Timer,
  FlipHorizontal,
  FlipVertical,
  Square,
} from 'lucide-react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import { getScript, updateScript } from '@/utils/scriptStore';
import { Script, TeleprompterSettings } from '@/types/script';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const FONT_FAMILIES = [
  { label: 'System', value: 'System' },
  { label: 'Serif', value: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  { label: 'Mono', value: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
];

const TEXT_COLORS = ['#ffffff', '#f0f0f0', '#ffd700', '#90ee90', '#87ceeb', '#ffb6c1'];
const BG_COLORS = ['#000000', '#1a1a1a', '#0a0a2e', '#1a0f30', '#0d1b2a', '#1a1a00'];

function parseContent(content: string): { type: 'text' | 'pause' | 'emphasis'; text: string }[] {
  const parts: { type: 'text' | 'pause' | 'emphasis'; text: string }[] = [];
  const regex = /(\[\[pause\]\]|\*\*.*?\*\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', text: content.slice(lastIndex, match.index) });
    }
    if (match[0] === '[[pause]]') {
      parts.push({ type: 'pause', text: '\n\n' });
    } else {
      parts.push({ type: 'emphasis', text: match[0].slice(2, -2) });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push({ type: 'text', text: content.slice(lastIndex) });
  }

  return parts;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function TeleprompterScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id: string; title?: string; content?: string; language?: string }>();
  const { id, title: paramTitle, content: paramContent, language: paramLanguage } = params;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  const [script, setScript] = useState<Script | null>(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<TeleprompterSettings>({
    fontSize: 28,
    fontFamily: 'System',
    textColor: '#ffffff',
    backgroundColor: '#000000',
    lineHeight: 1.6,
    horizontalMargin: 24,
    scrollSpeed: 50,
    mirrorHorizontal: false,
    mirrorVertical: false,
    readingLineOpacity: 0.6,
    readingLinePosition: 0.4,
    readingLineColor: '#d946ef',
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [containerHeight, setContainerHeight] = useState(SCREEN_HEIGHT);
  const [voiceSync, setVoiceSync] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [mediaLibraryPermission, requestMediaLibraryPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });
  const [cameraReady, setCameraReady] = useState(false);
  const cameraRef = useRef<CameraView | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentScrollY = useRef(0);
  const speedRef = useRef(settings.scrollSpeed || 50);
  const webRecordWarningShownRef = useRef(false);
  const recordingStartedAtRef = useRef<number | null>(null);

  useEffect(() => {
    speedRef.current = settings.scrollSpeed || 50;
  }, [settings.scrollSpeed]);

  // Auto-request camera + mic + media library permissions on mount (native only)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    (async () => {
      if (!cameraPermission?.granted) {
        console.log('[Teleprompter] Requesting camera permission');
        await requestCameraPermission();
      }
      if (!micPermission?.granted) {
        console.log('[Teleprompter] Requesting microphone permission');
        await requestMicPermission();
      }
      if (!mediaLibraryPermission?.granted) {
        console.log('[Teleprompter] Requesting media library permission');
        try {
          const result = await requestMediaLibraryPermission();
          console.log('[Teleprompter] Media library permission status:', result?.status);
          if (result?.status !== 'granted') {
            showToast(t('galleryPermissionDenied'), 'error');
          }
        } catch (err) {
          console.warn('[Teleprompter] Media library permission request threw:', err);
          // Don't block the user — they can still record, just can't save to gallery
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load script — use inline params if provided, skipping the network fetch
  useEffect(() => {
    if (paramContent) {
      console.log('[Teleprompter] Using inline params, skipping fetch');
      setScript({
        id: id || 'unsaved',
        title: paramTitle || 'Untitled',
        content: paramContent,
        language: paramLanguage,
        settings: {},
      } as any);
      setLoading(false);
    } else if (id && id !== 'unsaved') {
      console.log('[Teleprompter] Loading script:', id);
      loadScript(id);
    } else {
      setLoading(false);
    }
    if (Platform.OS !== 'web') {
      KeepAwake.activateKeepAwakeAsync().catch((e) => console.warn('[Teleprompter] KeepAwake failed:', e));
      ScreenOrientation.unlockAsync().catch((e) => console.warn('[Teleprompter] ScreenOrientation unlock failed:', e));
    }

    return () => {
      if (Platform.OS !== 'web') {
        KeepAwake.deactivateKeepAwake();
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
      stopScrolling();
      if (timerInterval.current) clearInterval(timerInterval.current);
      if (recordingInterval.current) clearInterval(recordingInterval.current);
      recordingStartedAtRef.current = null;
      if (cameraRef.current) {
        cameraRef.current.stopRecording?.();
      }
    };
  }, [id, paramContent, paramTitle, paramLanguage]);

  const loadScript = async (scriptId: string) => {
    try {
      console.log('[Teleprompter] Loading script from local storage:', scriptId);
      const script = await getScript(scriptId);
      if (!script) {
        console.warn('[Teleprompter] Script not found:', scriptId);
        showToast('Could not load script', 'error');
        setLoading(false);
        return;
      }
      console.log('[Teleprompter] Script loaded:', script.id);
      setScript(script);
      if (script.settings) {
        setSettings((prev) => ({ ...prev, ...script.settings }));
      }
    } catch (err: any) {
      console.error('[Teleprompter] Failed to load script:', err);
      showToast('Could not load script', 'error');
    } finally {
      setLoading(false);
    }
  };

  const saveSettings = useCallback(async (newSettings: TeleprompterSettings) => {
    if (!id || id === 'unsaved') return;
    console.log('[Teleprompter] Saving settings for script:', id);
    try {
      await updateScript(id, { settings: newSettings });
      console.log('[Teleprompter] Settings saved');
    } catch (err: any) {
      console.error('[Teleprompter] Failed to save settings:', err);
    }
  }, [id]);

  const updateSettings = useCallback((updates: Partial<TeleprompterSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...updates };
      saveSettings(next);
      return next;
    });
  }, [saveSettings]);

  // Overlay auto-hide
  const resetOverlayTimer = useCallback(() => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    setShowOverlay(true);
    overlayTimer.current = setTimeout(() => {
      if (isPlaying) setShowOverlay(false);
    }, 3000);
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      setShowOverlay(true);
      if (overlayTimer.current) clearTimeout(overlayTimer.current);
    }
  }, [isPlaying]);

  // Scroll engine
  const startScrolling = useCallback(() => {
    stopScrolling();
    scrollInterval.current = setInterval(() => {
      const speed = speedRef.current;
      const pixelsPerTick = speed / 60; // pixels per frame at 60fps equiv
      currentScrollY.current += pixelsPerTick;
      scrollRef.current?.scrollTo({ y: currentScrollY.current, animated: false });
    }, 16); // ~60fps
  }, []);

  const stopScrolling = useCallback(() => {
    if (scrollInterval.current) {
      clearInterval(scrollInterval.current);
      scrollInterval.current = null;
    }
  }, []);

  // Timer
  const startTimer = useCallback(() => {
    if (timerInterval.current) clearInterval(timerInterval.current);
    timerInterval.current = setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerInterval.current) {
      clearInterval(timerInterval.current);
      timerInterval.current = null;
    }
  }, []);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (isRecording) return true;
    if (Platform.OS === 'web') {
      console.log('[Teleprompter] Recording skipped: not supported on web preview');
      if (!webRecordWarningShownRef.current) {
        webRecordWarningShownRef.current = true;
        showToast('Recording is only available on iOS/Android. The teleprompter still plays normally on web.', 'info');
      }
      return false;
    }
    if (!cameraPermission?.granted) {
      console.log('[Teleprompter] Requesting camera permission for auto-record');
      const res = await requestCameraPermission();
      if (!res.granted) {
        console.log('[Teleprompter] Camera permission denied — skipping auto-record');
        return false;
      }
    }
    if (!micPermission?.granted) {
      console.log('[Teleprompter] Requesting mic permission for auto-record');
      const micRes = await requestMicPermission();
      if (!micRes.granted) {
        console.warn('[Teleprompter] Mic permission denied — recording without audio may fail');
        showToast(t('micPermissionDenied'), 'error');
        return false;
      }
    }
    if (!cameraRef.current) {
      console.log('[Teleprompter] Camera ref not ready — skipping auto-record');
      return false;
    }

    try {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      console.log('[Teleprompter] startRecording: starting recording now');
      setIsRecording(true);
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      showToast(t('recordingStarted'), 'success');
      if (recordingInterval.current) clearInterval(recordingInterval.current);
      recordingInterval.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      console.log('[Teleprompter] recordAsync started (auto)');
      const video = await cameraRef.current.recordAsync();
      console.log('[Teleprompter] Recording finished, uri:', video?.uri);
      if (video?.uri && Platform.OS !== 'web') {
        try {
          let granted = mediaLibraryPermission?.granted ?? false;
          if (!granted) {
            console.log('[Teleprompter] Media library permission not cached — requesting now');
            const result = await requestMediaLibraryPermission();
            granted = result?.granted ?? false;
          }
          if (granted) {
            await MediaLibrary.saveToLibraryAsync(video.uri);
            console.log('[Teleprompter] Saved to media library');
            showToast(t('videoSavedToGallery'), 'success');
          } else {
            console.warn('[Teleprompter] MediaLibrary permission denied');
            showToast(t('galleryPermissionDenied'), 'error');
          }
        } catch (saveErr) {
          console.warn('[Teleprompter] saveToLibrary failed:', saveErr);
          showToast(t('videoSaveFailed'), 'error');
        }
      }
    } catch (e: any) {
      console.warn('[Teleprompter] recordAsync rejected:', e);
      setIsRecording(false);
      if (recordingInterval.current) {
        clearInterval(recordingInterval.current);
        recordingInterval.current = null;
      }
      recordingStartedAtRef.current = null;

      const code = e?.code || e?.message || '';
      if (typeof code === 'string' && code.includes('ERR_VIDEO_RECORDING_FAILED')) {
        showToast(t('recordingFailedNoData'), 'error');
      } else if (typeof code === 'string' && code.includes('CAMERA_UNAVAILABLE')) {
        showToast(t('cameraUnavailable'), 'error');
      } else {
        showToast(t('recordingFailedGeneric'), 'error');
      }
    }
    return true;
  }, [isRecording, cameraPermission, micPermission, mediaLibraryPermission, requestCameraPermission, requestMicPermission, requestMediaLibraryPermission, t]);

  const handleToggleRecording = useCallback(async () => {
    console.log('[Teleprompter] Recording toggled:', !isRecording);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (isRecording) {
      // Block stops within first 1.5s — Android encoder may not have produced a frame yet
      const elapsed = recordingStartedAtRef.current ? Date.now() - recordingStartedAtRef.current : 9999;
      if (elapsed < 1500) {
        console.log('[Teleprompter] Stop blocked — recording too short:', elapsed, 'ms');
        showToast(t('recordingTooShort'), 'info');
        return;
      }
      try {
        await cameraRef.current?.stopRecording();
      } catch (e) {
        console.warn('[Teleprompter] stopRecording failed:', e);
      }
      setIsRecording(false);
      if (recordingInterval.current) clearInterval(recordingInterval.current);
      setRecordingSeconds(0);
      return;
    }

    if (!cameraRef.current) {
      showToast('Camera not ready', 'error');
      return;
    }
    // Manual start via red button — also haptics for the start press
    await startRecording();
  }, [isRecording, startRecording, t]);

  const handlePlay = useCallback(() => {
    console.log('[Teleprompter] Play button pressed — current isPlaying:', isPlaying, 'hasContent:', !!params.content);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Start recording IMMEDIATELY — fire-and-forget, runs in parallel with countdown
    startRecording().catch((e) => console.warn('[Teleprompter] auto-record failed:', e));

    if (timerSeconds === 0 && currentScrollY.current === 0) {
      // Show countdown overlay while recording is already capturing
      setCountdown(3);
      let count = 3;
      const countInterval = setInterval(() => {
        count--;
        if (count <= 0) {
          clearInterval(countInterval);
          setCountdown(null);
          setIsPlaying(true);
          startScrolling();
          startTimer();
        } else {
          setCountdown(count);
        }
      }, 1000);
    } else {
      setIsPlaying(true);
      startScrolling();
      startTimer();
    }
  }, [isPlaying, params.content, timerSeconds, startScrolling, startTimer, startRecording]);

  const handlePause = useCallback(() => {
    console.log('[Teleprompter] Pause button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsPlaying(false);
    stopScrolling();
    stopTimer();
  }, [stopScrolling, stopTimer]);

  const handleRestart = useCallback(() => {
    console.log('[Teleprompter] Restart button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsPlaying(false);
    stopScrolling();
    stopTimer();
    setTimerSeconds(0);
    currentScrollY.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [stopScrolling, stopTimer]);

  const handleSkipParagraph = useCallback(() => {
    console.log('[Teleprompter] Skip paragraph button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const content = script?.content || '';
    const paragraphs = content.split('\n\n');
    let charCount = 0;
    const fontSize = settings.fontSize || 28;
    const lineHeight = settings.lineHeight || 1.6;
    const margin = settings.horizontalMargin || 24;
    const textWidth = SCREEN_WIDTH - margin * 2;
    const charsPerLine = Math.floor(textWidth / (fontSize * 0.55));
    const lineHeightPx = fontSize * lineHeight;

    for (const para of paragraphs) {
      charCount += para.length;
      const lines = Math.ceil(para.length / charsPerLine);
      const paraHeight = lines * lineHeightPx + lineHeightPx;
      if (currentScrollY.current < paraHeight + currentScrollY.current) {
        currentScrollY.current += paraHeight;
        scrollRef.current?.scrollTo({ y: currentScrollY.current, animated: true });
        break;
      }
    }
  }, [script, settings]);

  const handleClose = useCallback(() => {
    console.log('[Teleprompter] Close button pressed');
    setIsPlaying(false);
    stopScrolling();
    stopTimer();
    router.back();
  }, [stopScrolling, stopTimer, router]);

  const handleToggleVoiceSync = useCallback(() => {
    console.log('[Teleprompter] Voice sync toggled:', !voiceSync);
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setVoiceSync((prev) => !prev);
    showToast(voiceSync ? 'Voice sync disabled' : 'Voice sync enabled (best effort)', 'info');
  }, [voiceSync]);

  // Tap gesture: toggle play/pause
  const tapGesture = Gesture.Tap().onEnd(() => {
    runOnJS(resetOverlayTimer)();
    if (isPlaying) {
      runOnJS(handlePause)();
    } else {
      runOnJS(handlePlay)();
    }
  });

  // Swipe gesture: adjust speed
  const swipeGesture = Gesture.Pan()
    .onUpdate((e) => {
      const delta = -e.velocityX / 500;
      const newSpeed = Math.max(10, Math.min(200, speedRef.current + delta));
      speedRef.current = newSpeed;
      runOnJS(updateSettings)({ scrollSpeed: Math.round(newSpeed) });
    });

  const combinedGesture = Gesture.Exclusive(swipeGesture, tapGesture);

  const parsedContent = useMemo(() => {
    return parseContent(script?.content || '');
  }, [script?.content]);

  const timerDisplay = formatTimer(timerSeconds);
  const recordingDisplay = formatTimer(recordingSeconds);

  const scaleX = settings.mirrorHorizontal ? -1 : 1;
  const scaleY = settings.mirrorVertical ? -1 : 1;

  const fontFamily = settings.fontFamily === 'System'
    ? undefined
    : settings.fontFamily;

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color="#d946ef" size="large" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: settings.backgroundColor || '#000' }}>
      {/* Camera preview — front-facing, behind text */}
      {cameraPermission?.granted && (
        <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFillObject}
            facing="front"
            mode="video"
            mute={false}
            onCameraReady={() => {
              console.log('[Teleprompter] Camera ready');
              setCameraReady(true);
            }}
            videoQuality="720p"
          />
          {/* Dim overlay so text stays readable */}
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }]} />
        </View>
      )}

      {/* Countdown overlay */}
      {countdown !== null && (
        <View style={{
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.8)',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 100,
        }}>
          <Text style={{
            fontSize: 120,
            fontWeight: '900',
            color: '#d946ef',
            textShadowColor: 'rgba(217, 70, 239, 0.5)',
            textShadowOffset: { width: 0, height: 0 },
            textShadowRadius: 30,
          }}>
            {countdown}
          </Text>
        </View>
      )}

      {/* Recording indicator + tap-to-stop button */}
      {isRecording && (
        <AnimatedPressable
          onPress={() => {
            console.log('[Teleprompter] REC pill tapped — stopping recording');
            handleToggleRecording();
          }}
          style={{
            position: 'absolute',
            top: insets.top + 16,
            left: 20,
            zIndex: 200,
          }}
        >
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: '#ef4444',
            borderRadius: 24,
            paddingLeft: 14,
            paddingRight: 18,
            paddingVertical: 10,
            shadowColor: '#ef4444',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.6,
            shadowRadius: 12,
            elevation: 10,
            borderWidth: 2,
            borderColor: 'rgba(255,255,255,0.4)',
          }}>
            <View style={{
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: '#fff',
            }} />
            <Text style={{
              color: '#fff',
              fontSize: 16,
              fontWeight: '800',
              letterSpacing: 0.5,
            }}>
              {'REC '}
              {recordingDisplay}
            </Text>
            <View style={{ marginLeft: 8 }}>
              <Mic size={14} color="#fff" />
            </View>
            <View style={{
              width: 1,
              height: 16,
              backgroundColor: 'rgba(255,255,255,0.5)',
              marginHorizontal: 2,
            }} />
            <Square size={14} color="#fff" fill="#fff" />
            <Text style={{
              color: '#fff',
              fontSize: 14,
              fontWeight: '700',
            }}>STOP</Text>
          </View>
        </AnimatedPressable>
      )}

      {/* Reading line */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: containerHeight * (settings.readingLinePosition || 0.4),
          left: 0,
          right: 0,
          height: 2,
          backgroundColor: settings.readingLineColor || '#d946ef',
          opacity: settings.readingLineOpacity ?? 0.6,
          zIndex: 10,
        }}
      />

      {/* Scrolling text */}
      <GestureDetector gesture={combinedGesture}>
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          scrollEnabled={!isPlaying}
          showsVerticalScrollIndicator={false}
          onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
          onScroll={(e) => {
            currentScrollY.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: settings.horizontalMargin || 24,
            paddingTop: containerHeight * (settings.readingLinePosition || 0.4),
            paddingBottom: containerHeight * (1 - (settings.readingLinePosition || 0.4)),
          }}
          onContentSizeChange={(_, h) => setContentHeight(h)}
        >
          <View style={{ transform: [{ scaleX }, { scaleY }] }}>
            <Text style={{
              fontSize: settings.fontSize || 28,
              color: settings.textColor || '#ffffff',
              lineHeight: (settings.fontSize || 28) * (settings.lineHeight || 1.6),
              fontFamily,
            }}>
              {parsedContent.map((part, i) => {
                if (part.type === 'pause') {
                  return <Text key={i}>{'\n\n'}</Text>;
                }
                if (part.type === 'emphasis') {
                  return (
                    <Text key={i} style={{ fontWeight: '700', color: '#d946ef' }}>
                      {part.text}
                    </Text>
                  );
                }
                return <Text key={i}>{part.text}</Text>;
              })}
            </Text>
          </View>
        </ScrollView>
      </GestureDetector>

      {/* Top overlay */}
      {showOverlay && (
        <View style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 16,
          backgroundColor: 'rgba(0,0,0,0.7)',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          zIndex: 20,
        }}>
          <AnimatedPressable onPress={handleClose}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              <X size={20} color="#fff" />
            </View>
          </AnimatedPressable>

          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Timer size={14} color="rgba(255,255,255,0.7)" />
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, fontVariant: ['tabular-nums'] }}>
              {timerDisplay}
            </Text>
          </View>

          <AnimatedPressable onPress={() => {
            console.log('[Teleprompter] Mirror H toggled');
            updateSettings({ mirrorHorizontal: !settings.mirrorHorizontal });
          }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: settings.mirrorHorizontal ? 'rgba(217, 70, 239, 0.4)' : 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              <FlipHorizontal size={18} color="#fff" />
            </View>
          </AnimatedPressable>

          <AnimatedPressable onPress={() => {
            console.log('[Teleprompter] Mirror V toggled');
            updateSettings({ mirrorVertical: !settings.mirrorVertical });
          }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: settings.mirrorVertical ? 'rgba(217, 70, 239, 0.4)' : 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              <FlipVertical size={18} color="#fff" />
            </View>
          </AnimatedPressable>

          <AnimatedPressable onPress={handleToggleVoiceSync}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: voiceSync ? 'rgba(217, 70, 239, 0.4)' : 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              {voiceSync ? <Mic size={18} color="#d946ef" /> : <MicOff size={18} color="#fff" />}
            </View>
          </AnimatedPressable>

          <AnimatedPressable onPress={() => {
            console.log('[Teleprompter] Top bar record/stop button pressed — isRecording:', isRecording);
            handleToggleRecording();
          }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: isRecording ? '#ef4444' : 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              {isRecording
                ? <Square size={16} color="#fff" fill="#fff" />
                : <View style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: '#ef4444',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#ef4444' }} />
                  </View>
              }
            </View>
          </AnimatedPressable>

          <AnimatedPressable onPress={() => {
            console.log('[Teleprompter] Settings opened');
            setShowSettings(true);
          }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              <Settings size={18} color="#fff" />
            </View>
          </AnimatedPressable>
        </View>
      )}

      {/* Bottom overlay */}
      {showOverlay && (
        <View style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 20,
          paddingTop: 16,
          backgroundColor: 'rgba(0,0,0,0.7)',
          zIndex: 20,
        }}>
          {/* Speed control */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Speed decrease pressed');
              const newSpeed = Math.max(10, (settings.scrollSpeed || 50) - 10);
              updateSettings({ scrollSpeed: newSpeed });
            }}>
              <View style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255,255,255,0.15)',
                justifyContent: 'center',
                alignItems: 'center',
              }}>
                <Minus size={16} color="#fff" />
              </View>
            </AnimatedPressable>

            <View style={{ flex: 1 }}>
              <Slider
                value={settings.scrollSpeed || 50}
                minimumValue={10}
                maximumValue={200}
                step={5}
                minimumTrackTintColor="#d946ef"
                maximumTrackTintColor="rgba(255,255,255,0.2)"
                thumbTintColor="#d946ef"
                onValueChange={(val) => {
                  updateSettings({ scrollSpeed: val });
                }}
              />
            </View>

            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Speed increase pressed');
              const newSpeed = Math.min(200, (settings.scrollSpeed || 50) + 10);
              updateSettings({ scrollSpeed: newSpeed });
            }}>
              <View style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255,255,255,0.15)',
                justifyContent: 'center',
                alignItems: 'center',
              }}>
                <Plus size={16} color="#fff" />
              </View>
            </AnimatedPressable>

            <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, width: 32, textAlign: 'right' }}>
              {settings.scrollSpeed || 50}
            </Text>
          </View>

          {/* Playback controls */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            <AnimatedPressable onPress={handleRestart}>
              <View style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: 'rgba(255,255,255,0.15)',
                justifyContent: 'center',
                alignItems: 'center',
              }}>
                <RotateCcw size={22} color="#fff" />
              </View>
            </AnimatedPressable>

            <AnimatedPressable onPress={isPlaying ? handlePause : handlePlay}>
              <LinearGradient
                colors={['#d946ef', '#ec4899']}
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 34,
                  justifyContent: 'center',
                  alignItems: 'center',
                  boxShadow: '0 4px 20px rgba(217, 70, 239, 0.5)',
                }}
              >
                {isPlaying
                  ? <Pause size={28} color="#fff" />
                  : <Play size={28} color="#fff" />
                }
              </LinearGradient>
            </AnimatedPressable>

            <AnimatedPressable onPress={handleSkipParagraph}>
              <View style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: 'rgba(255,255,255,0.15)',
                justifyContent: 'center',
                alignItems: 'center',
              }}>
                <SkipForward size={22} color="#fff" />
              </View>
            </AnimatedPressable>

            {/* Record / Stop toggle — universal symbols */}
            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Bottom record/stop button pressed — isRecording:', isRecording);
              handleToggleRecording();
            }}>
              {isRecording ? (
                <View style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: '#ef4444',
                  justifyContent: 'center',
                  alignItems: 'center',
                  shadowColor: '#ef4444',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.6,
                  shadowRadius: 8,
                  elevation: 6,
                }}>
                  <Square size={20} color="#fff" fill="#fff" />
                </View>
              ) : (
                <View style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                  <View style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    borderWidth: 2.5,
                    borderColor: '#ef4444',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}>
                    <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#ef4444' }} />
                  </View>
                </View>
              )}
            </AnimatedPressable>
          </View>
        </View>
      )}

      {/* Settings Sheet */}
      <Modal
        visible={showSettings}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSettings(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setShowSettings(false)}
          />
          <View style={{
            backgroundColor: '#1a1030',
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 24,
            paddingBottom: insets.bottom + 24,
            maxHeight: SCREEN_HEIGHT * 0.85,
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: '#fff' }}>
                {t('teleprompterSettings')}
              </Text>
              <AnimatedPressable onPress={() => setShowSettings(false)}>
                <View style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                  <X size={18} color="#fff" />
                </View>
              </AnimatedPressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Font Size */}
              <SettingsSlider
                label={`${t('fontSize')}: ${settings.fontSize || 28}px`}
                value={settings.fontSize || 28}
                min={16}
                max={60}
                step={2}
                onValueChange={(v) => updateSettings({ fontSize: v })}
              />

              {/* Font Family */}
              <View style={{ marginBottom: 20 }}>
                <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 10 }}>
                  {t('fontFamily')}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {FONT_FAMILIES.map((ff) => (
                    <AnimatedPressable
                      key={ff.value}
                      onPress={() => {
                        console.log('[Teleprompter] Font family changed:', ff.value);
                        updateSettings({ fontFamily: ff.value });
                      }}
                      style={{ flex: 1 }}
                    >
                      <View style={{
                        paddingVertical: 10,
                        borderRadius: 10,
                        alignItems: 'center',
                        backgroundColor: settings.fontFamily === ff.value
                          ? 'rgba(217, 70, 239, 0.3)'
                          : 'rgba(255,255,255,0.08)',
                        borderWidth: 1,
                        borderColor: settings.fontFamily === ff.value
                          ? '#d946ef'
                          : 'rgba(255,255,255,0.1)',
                      }}>
                        <Text style={{ color: '#fff', fontSize: 13 }}>{ff.label}</Text>
                      </View>
                    </AnimatedPressable>
                  ))}
                </View>
              </View>

              {/* Text Color */}
              <ColorPicker
                label={t('textColor')}
                colors={TEXT_COLORS}
                selected={settings.textColor || '#ffffff'}
                onSelect={(c) => {
                  console.log('[Teleprompter] Text color changed:', c);
                  updateSettings({ textColor: c });
                }}
              />

              {/* Background Color */}
              <ColorPicker
                label={t('backgroundColor')}
                colors={BG_COLORS}
                selected={settings.backgroundColor || '#000000'}
                onSelect={(c) => {
                  console.log('[Teleprompter] Background color changed:', c);
                  updateSettings({ backgroundColor: c });
                }}
              />

              {/* Line Spacing */}
              <SettingsSlider
                label={`${t('lineSpacing')}: ${(settings.lineHeight || 1.6).toFixed(1)}x`}
                value={settings.lineHeight || 1.6}
                min={1.0}
                max={3.0}
                step={0.1}
                onValueChange={(v) => updateSettings({ lineHeight: parseFloat(v.toFixed(1)) })}
              />

              {/* Margins */}
              <SettingsSlider
                label={`${t('margins')}: ${settings.horizontalMargin || 24}px`}
                value={settings.horizontalMargin || 24}
                min={8}
                max={80}
                step={4}
                onValueChange={(v) => updateSettings({ horizontalMargin: v })}
              />

              {/* Reading Line Position */}
              <SettingsSlider
                label={`${t('position')}: ${Math.round((settings.readingLinePosition || 0.4) * 100)}%`}
                value={settings.readingLinePosition || 0.4}
                min={0.1}
                max={0.9}
                step={0.05}
                onValueChange={(v) => updateSettings({ readingLinePosition: parseFloat(v.toFixed(2)) })}
              />

              {/* Reading Line Opacity */}
              <SettingsSlider
                label={`${t('opacity')}: ${Math.round((settings.readingLineOpacity ?? 0.6) * 100)}%`}
                value={settings.readingLineOpacity ?? 0.6}
                min={0}
                max={1}
                step={0.1}
                onValueChange={(v) => updateSettings({ readingLineOpacity: parseFloat(v.toFixed(1)) })}
              />

              {/* Reading Line Color */}
              <ColorPicker
                label={`${t('readingLine')} ${t('color')}`}
                colors={['#d946ef', '#ec4899', '#ffffff', '#ffd700', '#90ee90', '#87ceeb']}
                selected={settings.readingLineColor || '#d946ef'}
                onSelect={(c) => {
                  console.log('[Teleprompter] Reading line color changed:', c);
                  updateSettings({ readingLineColor: c });
                }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SettingsSlider({
  label,
  value,
  min,
  max,
  step,
  onValueChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onValueChange: (v: number) => void;
}) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 8 }}>{label}</Text>
      <Slider
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        minimumTrackTintColor="#d946ef"
        maximumTrackTintColor="rgba(255,255,255,0.2)"
        thumbTintColor="#d946ef"
        onValueChange={onValueChange}
      />
    </View>
  );
}

function ColorPicker({
  label,
  colors,
  selected,
  onSelect,
}: {
  label: string;
  colors: string[];
  selected: string;
  onSelect: (c: string) => void;
}) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 10 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {colors.map((c) => (
          <AnimatedPressable key={c} onPress={() => onSelect(c)}>
            <View style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: c,
              borderWidth: selected === c ? 3 : 1,
              borderColor: selected === c ? '#d946ef' : 'rgba(255,255,255,0.3)',
            }} />
          </AnimatedPressable>
        ))}
      </View>
    </View>
  );
}


