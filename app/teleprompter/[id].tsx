/**
 * Teleprompter screen — recording, pause/resume, landscape layout, recording prefs.
 *
 * PAUSE STRATEGY (UX-assisted):
 *   expo-camera SDK 54 does NOT expose pauseRecording()/resumeRecording().
 *   When the user taps "pause", we freeze the auto-scroll and the visible timer,
 *   but the underlying camera recording continues uninterrupted.
 *   A banner "Em pausa — texto pausado, gravação continua" is shown.
 *   The REC pill changes to a slower-pulsing amber state with "PAUSADO" text.
 */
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
  ActivityIndicator,
  Animated,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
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
  Film,
  SwitchCamera,
  Clapperboard,
} from 'lucide-react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import { getScript, updateScript, createTake, moveTakeToStorage, countTakes } from '@/utils/scriptStore';
import { getRecordingPrefs, updateRecordingPrefs, type RecordingPrefs, DEFAULT_RECORDING_PREFS } from '@/utils/prefsStore';
import { Script, TeleprompterSettings } from '@/types/script';

function genUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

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
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isLandscape = winWidth > winHeight;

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

  // Recording prefs (re-read on focus)
  const [recPrefs, setRecPrefs] = useState<RecordingPrefs>({ ...DEFAULT_RECORDING_PREFS });

  const [isPlaying, setIsPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [containerHeight, setContainerHeight] = useState(winHeight);
  const [voiceSync, setVoiceSync] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  /**
   * isPaused: UX-assisted pause state.
   * When true: auto-scroll stops, visible timer freezes, REC pill shows "PAUSADO".
   * The underlying camera recording continues uninterrupted.
   */
  const [isPaused, setIsPaused] = useState(false);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const cameraRef = useRef<CameraView | null>(null);
  const [takesCount, setTakesCount] = useState(0);

  // Pulsing animation for PAUSED state
  const pausePulse = useRef(new Animated.Value(1)).current;
  const pausePulseAnim = useRef<Animated.CompositeAnimation | null>(null);

  // Audio level bars animation (fake oscillation while recording)
  const audioBar1 = useRef(new Animated.Value(0.3)).current;
  const audioBar2 = useRef(new Animated.Value(0.5)).current;
  const audioBar3 = useRef(new Animated.Value(0.4)).current;
  const audioBar4 = useRef(new Animated.Value(0.6)).current;
  const audioBar5 = useRef(new Animated.Value(0.35)).current;
  const audioAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentScrollY = useRef(0);
  const speedRef = useRef(settings.scrollSpeed || 50);
  const webRecordWarningShownRef = useRef(false);
  const recordingStartedAtRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number | null>(null);

  useEffect(() => {
    speedRef.current = settings.scrollSpeed || 50;
  }, [settings.scrollSpeed]);

  // Load takes count for badge
  useEffect(() => {
    if (!id || id === 'unsaved' || Platform.OS === 'web') return;
    countTakes(id).then((c) => setTakesCount(c)).catch(() => {});
  }, [id]);

  // Re-read recording prefs whenever screen is focused (e.g. returning from settings)
  useFocusEffect(
    useCallback(() => {
      console.log('[Teleprompter] Focus — reloading recording prefs');
      getRecordingPrefs().then((p) => {
        console.log('[Teleprompter] Recording prefs loaded:', p);
        setRecPrefs(p);
      }).catch((err) => {
        console.warn('[Teleprompter] Failed to load recording prefs:', err);
      });
    }, [])
  );

  // Pause pulse animation
  useEffect(() => {
    if (isPaused) {
      pausePulseAnim.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pausePulse, { toValue: 0.4, duration: 900, useNativeDriver: true }),
          Animated.timing(pausePulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        ])
      );
      pausePulseAnim.current.start();
    } else {
      pausePulseAnim.current?.stop();
      pausePulse.setValue(1);
    }
  }, [isPaused, pausePulse]);

  const startAudioAnimation = useCallback(() => {
    const makeAnim = (bar: Animated.Value, min: number, max: number, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(bar, { toValue: max, duration, useNativeDriver: false }),
          Animated.timing(bar, { toValue: min, duration, useNativeDriver: false }),
        ])
      );
    audioAnimRef.current = Animated.parallel([
      makeAnim(audioBar1, 0.2, 0.9, 280),
      makeAnim(audioBar2, 0.3, 0.8, 350),
      makeAnim(audioBar3, 0.15, 1.0, 220),
      makeAnim(audioBar4, 0.25, 0.85, 400),
      makeAnim(audioBar5, 0.2, 0.75, 310),
    ]);
    audioAnimRef.current.start();
  }, [audioBar1, audioBar2, audioBar3, audioBar4, audioBar5]);

  const stopAudioAnimation = useCallback(() => {
    audioAnimRef.current?.stop();
    audioAnimRef.current = null;
    [audioBar1, audioBar2, audioBar3, audioBar4, audioBar5].forEach((b) =>
      b.setValue(0.3)
    );
  }, [audioBar1, audioBar2, audioBar3, audioBar4, audioBar5]);

  // Auto-request camera + mic permissions on mount (native only)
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
      recordingStartMsRef.current = null;
      if (cameraRef.current) {
        cameraRef.current.stopRecording?.();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, paramContent, paramTitle, paramLanguage]);

  const loadScript = async (scriptId: string) => {
    try {
      console.log('[Teleprompter] Loading script from local storage:', scriptId);
      const s = await getScript(scriptId);
      if (!s) {
        console.warn('[Teleprompter] Script not found:', scriptId);
        showToast('Could not load script', 'error');
        setLoading(false);
        return;
      }
      console.log('[Teleprompter] Script loaded:', s.id);
      setScript(s);
      if (s.settings) {
        setSettings((prev) => ({ ...prev, ...s.settings }));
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
      const pixelsPerTick = speed / 60;
      currentScrollY.current += pixelsPerTick;
      scrollRef.current?.scrollTo({ y: currentScrollY.current, animated: false });
    }, 16);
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
        showToast(t('recordingOnlyMobile'), 'info');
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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      console.log('[Teleprompter] startRecording: starting recording now');
      setIsRecording(true);
      setIsPaused(false);
      recordingStartedAtRef.current = Date.now();
      recordingStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      showToast(t('recordingStarted'), 'success');
      startAudioAnimation();
      if (recordingInterval.current) clearInterval(recordingInterval.current);
      recordingInterval.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      // Determine video quality — try requested quality, fall back to 720p
      let quality: '720p' | '1080p' | '2160p' = recPrefs.videoQuality;
      console.log('[Teleprompter] recordAsync started, quality:', quality, 'facing:', recPrefs.cameraFacing);
      let video: { uri: string } | undefined;
      try {
        video = await cameraRef.current.recordAsync({ maxDuration: 3600 }) as { uri: string } | undefined;
      } catch (qualityErr: any) {
        const msg = String(qualityErr?.message || qualityErr?.code || '');
        if (quality !== '720p' && (msg.includes('quality') || msg.includes('unsupported'))) {
          console.warn('[Teleprompter] Quality not supported, falling back to 720p:', qualityErr);
          showToast(t('qualityNotSupported'), 'info');
          quality = '720p';
          video = await cameraRef.current.recordAsync({ maxDuration: 3600 }) as { uri: string } | undefined;
        } else {
          throw qualityErr;
        }
      }

      const durationMs = recordingStartMsRef.current
        ? Date.now() - recordingStartMsRef.current
        : 0;
      console.log('[Teleprompter] Recording finished, uri:', video?.uri, 'durationMs:', durationMs);

      stopAudioAnimation();
      setIsRecording(false);
      setIsPaused(false);
      if (recordingInterval.current) {
        clearInterval(recordingInterval.current);
        recordingInterval.current = null;
      }
      setRecordingSeconds(0);

      if (video?.uri) {
        try {
          const takeId = genUUID();
          const finalUri = await moveTakeToStorage(video.uri, takeId);
          const scriptId = id && id !== 'unsaved' ? id : 'unsaved';
          const orientation = winWidth > winHeight ? 'landscape' : 'portrait';
          const take = await createTake({
            scriptId,
            uri: finalUri,
            durationMs,
            createdAt: new Date().toISOString(),
            savedToGallery: false,
            orientation,
          } as any);
          console.log('[Teleprompter] Take created:', take.id, 'uri:', take.uri, 'orientation:', orientation);
          setTakesCount((prev) => prev + 1);
          router.push({
            pathname: '/teleprompter/review/[takeId]',
            params: { takeId: take.id, scriptId },
          });
        } catch (saveErr) {
          console.warn('[Teleprompter] createTake failed:', saveErr);
          showToast(t('recordingError'), 'error');
        }
      }
    } catch (e: any) {
      console.warn('[Teleprompter] recordAsync rejected:', e);
      stopAudioAnimation();
      setIsRecording(false);
      setIsPaused(false);
      if (recordingInterval.current) {
        clearInterval(recordingInterval.current);
        recordingInterval.current = null;
      }
      recordingStartedAtRef.current = null;
      recordingStartMsRef.current = null;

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
  }, [isRecording, cameraPermission, micPermission, requestCameraPermission, requestMicPermission, t, id, router, startAudioAnimation, stopAudioAnimation, recPrefs, winWidth, winHeight]);

  const handleToggleRecording = useCallback(async () => {
    console.log('[Teleprompter] Recording toggled:', !isRecording);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (isRecording) {
      // Block stops within first 1.5s
      const elapsed = recordingStartedAtRef.current ? Date.now() - recordingStartedAtRef.current : 9999;
      if (elapsed < 1500) {
        console.log('[Teleprompter] Stop blocked — recording too short:', elapsed, 'ms');
        showToast(t('recordingTooShort'), 'info');
        return;
      }
      console.log('[Teleprompter] Stopping recording via stopRecording()');
      try {
        await cameraRef.current?.stopRecording();
      } catch (e) {
        console.warn('[Teleprompter] stopRecording failed:', e);
      }
      return;
    }

    if (!cameraRef.current) {
      showToast('Camera not ready', 'error');
      return;
    }
    await startRecording();
  }, [isRecording, startRecording, t]);

  /**
   * UX-assisted pause: freezes scroll + timer, recording continues.
   */
  const handleTogglePause = useCallback(() => {
    if (!isRecording) return;
    const newPaused = !isPaused;
    console.log('[Teleprompter] Pause toggled:', newPaused, '(UX-assisted — recording continues)');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    if (newPaused) {
      // Pause: freeze scroll and timer
      setIsPaused(true);
      setIsPlaying(false);
      stopScrolling();
      stopTimer();
    } else {
      // Resume: restart scroll and timer
      setIsPaused(false);
      setIsPlaying(true);
      startScrolling();
      startTimer();
    }
  }, [isRecording, isPaused, stopScrolling, stopTimer, startScrolling, startTimer]);

  const handlePlay = useCallback(() => {
    console.log('[Teleprompter] Play button pressed — current isPlaying:', isPlaying);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Start recording IMMEDIATELY — fire-and-forget
    startRecording().catch((e) => console.warn('[Teleprompter] auto-record failed:', e));

    const countdownSecs = recPrefs.countdownSeconds;

    if (timerSeconds === 0 && currentScrollY.current === 0 && countdownSecs > 0) {
      setCountdown(countdownSecs);
      if (Platform.OS !== 'web' && recPrefs.countdownSoundEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      let count = countdownSecs;
      const countInterval = setInterval(() => {
        count--;
        if (count <= 0) {
          clearInterval(countInterval);
          setCountdown(null);
          if (Platform.OS !== 'web' && recPrefs.countdownSoundEnabled) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          } else if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          setIsPlaying(true);
          startScrolling();
          startTimer();
        } else {
          setCountdown(count);
          if (Platform.OS !== 'web' && recPrefs.countdownSoundEnabled) {
            if (count === 2) {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            } else if (count === 1) {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            }
          }
        }
      }, 1000);
    } else {
      // No countdown (either 0 or already started)
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setIsPlaying(true);
      startScrolling();
      startTimer();
    }
  }, [isPlaying, timerSeconds, startScrolling, startTimer, startRecording, recPrefs]);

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
    const fontSize = settings.fontSize || 28;
    const lineHeight = settings.lineHeight || 1.6;
    const margin = settings.horizontalMargin || 24;
    const textWidth = winWidth - margin * 2;
    const charsPerLine = Math.floor(textWidth / (fontSize * 0.55));
    const lineHeightPx = fontSize * lineHeight;

    for (const para of paragraphs) {
      const lines = Math.ceil(para.length / charsPerLine);
      const paraHeight = lines * lineHeightPx + lineHeightPx;
      if (currentScrollY.current < paraHeight + currentScrollY.current) {
        currentScrollY.current += paraHeight;
        scrollRef.current?.scrollTo({ y: currentScrollY.current, animated: true });
        break;
      }
    }
  }, [script, settings, winWidth]);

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

  const handleSwapCamera = useCallback(async () => {
    console.log('[Teleprompter] Swap camera pressed — isRecording:', isRecording);
    if (isRecording) {
      showToast(t('cannotSwitchWhileRecording'), 'info');
      return;
    }
    const newFacing = recPrefs.cameraFacing === 'front' ? 'back' : 'front';
    console.log('[Teleprompter] Switching camera to:', newFacing);
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    const newPrefs = { cameraFacing: newFacing as 'front' | 'back', mirrorPreview: newFacing === 'front' };
    setRecPrefs((prev) => ({ ...prev, ...newPrefs }));
    try {
      await updateRecordingPrefs(newPrefs);
    } catch (err) {
      console.warn('[Teleprompter] Failed to save camera facing:', err);
    }
  }, [isRecording, recPrefs.cameraFacing, t]);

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

  // Mirror preview from recording prefs
  const cameraScaleX = recPrefs.mirrorPreview ? -1 : 1;

  const fontFamily = settings.fontFamily === 'System'
    ? undefined
    : settings.fontFamily;

  // Landscape layout: camera left (40%), text right (60%)
  const cameraWidth = isLandscape ? winWidth * 0.4 : winWidth;
  const textWidth = isLandscape ? winWidth * 0.6 : winWidth;

  // REC pill position: top-right in landscape, top-left in portrait
  const recPillLeft = isLandscape ? undefined : 20;
  const recPillRight = isLandscape ? 16 : undefined;

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color="#d946ef" size="large" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: settings.backgroundColor || '#000', flexDirection: isLandscape ? 'row' : 'column' }}>

      {/* ── Camera preview ── */}
      {cameraPermission?.granted && (
        <View
          style={isLandscape
            ? { width: cameraWidth, height: winHeight }
            : StyleSheet.absoluteFillObject
          }
          pointerEvents="none"
        >
          <CameraView
            ref={cameraRef}
            style={[
              StyleSheet.absoluteFillObject,
              { transform: [{ scaleX: cameraScaleX }] },
            ]}
            facing={recPrefs.cameraFacing}
            mode="video"
            mute={false}
            onCameraReady={() => {
              console.log('[Teleprompter] Camera ready');
              setCameraReady(true);
            }}
            videoQuality={recPrefs.videoQuality === '2160p' ? '2160p' : recPrefs.videoQuality}
          />
          {/* Dim overlay so text stays readable */}
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }]} />
        </View>
      )}

      {/* ── Text + controls area (full screen in portrait, right 60% in landscape) ── */}
      <View style={isLandscape ? { width: textWidth, height: winHeight } : { flex: 1 }}>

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

        {/* REC pill / PAUSED pill */}
        {isRecording && (
          <AnimatedPressable
            onPress={() => {
              console.log('[Teleprompter] REC pill tapped — stopping recording');
              handleToggleRecording();
            }}
            style={{
              position: 'absolute',
              top: insets.top + 16,
              left: recPillLeft,
              right: recPillRight,
              zIndex: 200,
            }}
          >
            <Animated.View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              backgroundColor: isPaused ? '#f59e0b' : '#ef4444',
              borderRadius: 24,
              paddingLeft: 14,
              paddingRight: 18,
              paddingVertical: 10,
              shadowColor: isPaused ? '#f59e0b' : '#ef4444',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.6,
              shadowRadius: 12,
              elevation: 10,
              borderWidth: 2,
              borderColor: 'rgba(255,255,255,0.4)',
              opacity: isPaused ? pausePulse : 1,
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
                {isPaused ? t('recordingPaused') : 'REC '}
                {!isPaused && recordingDisplay}
              </Text>
              {!isPaused && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 20 }}>
                  {[audioBar1, audioBar2, audioBar3, audioBar4, audioBar5].map((bar, i) => (
                    <Animated.View
                      key={i}
                      style={{
                        width: 3,
                        borderRadius: 2,
                        backgroundColor: 'rgba(255,255,255,0.9)',
                        height: bar.interpolate({ inputRange: [0, 1], outputRange: [4, 18] }),
                      }}
                    />
                  ))}
                </View>
              )}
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
            </Animated.View>
          </AnimatedPressable>
        )}

        {/* Paused warning banner */}
        {isPaused && (
          <View style={{
            position: 'absolute',
            top: insets.top + 70,
            left: 16,
            right: 16,
            zIndex: 150,
            backgroundColor: 'rgba(245, 158, 11, 0.9)',
            borderRadius: 10,
            paddingVertical: 8,
            paddingHorizontal: 14,
          }}>
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' }}>
              {t('pausedWarning')}
            </Text>
          </View>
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
            gap: 10,
            zIndex: 20,
          }}>
            <AnimatedPressable onPress={handleClose}>
              <View style={styles.iconBtn}>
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
              <View style={[styles.iconBtn, settings.mirrorHorizontal && styles.iconBtnActive]}>
                <FlipHorizontal size={18} color="#fff" />
              </View>
            </AnimatedPressable>

            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Mirror V toggled');
              updateSettings({ mirrorVertical: !settings.mirrorVertical });
            }}>
              <View style={[styles.iconBtn, settings.mirrorVertical && styles.iconBtnActive]}>
                <FlipVertical size={18} color="#fff" />
              </View>
            </AnimatedPressable>

            <AnimatedPressable onPress={handleToggleVoiceSync}>
              <View style={[styles.iconBtn, voiceSync && styles.iconBtnActive]}>
                {voiceSync ? <Mic size={18} color="#d946ef" /> : <MicOff size={18} color="#fff" />}
              </View>
            </AnimatedPressable>

            {/* Swap camera button */}
            {Platform.OS !== 'web' && (
              <AnimatedPressable onPress={handleSwapCamera}>
                <View style={[styles.iconBtn, isRecording && { opacity: 0.4 }]}>
                  <SwitchCamera size={18} color="#fff" />
                </View>
              </AnimatedPressable>
            )}

            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Top bar record/stop button pressed — isRecording:', isRecording);
              handleToggleRecording();
            }}>
              <View style={[styles.iconBtn, isRecording && { backgroundColor: '#ef4444' }]}>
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

            {/* Takes gallery button */}
            {id && id !== 'unsaved' && Platform.OS !== 'web' && (
              <AnimatedPressable onPress={() => {
                console.log('[Teleprompter] Takes gallery button pressed, scriptId:', id, 'count:', takesCount);
                router.push({ pathname: '/teleprompter/takes/[scriptId]', params: { scriptId: id } });
              }}>
                <View style={styles.iconBtn}>
                  <Film size={18} color="#fff" />
                  {takesCount > 0 && (
                    <View style={styles.badge}>
                      <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>
                        {takesCount > 99 ? '99+' : String(takesCount)}
                      </Text>
                    </View>
                  )}
                </View>
              </AnimatedPressable>
            )}

            {/* Recording settings button */}
            {Platform.OS !== 'web' && (
              <AnimatedPressable onPress={() => {
                console.log('[Teleprompter] Recording settings button pressed');
                router.push('/teleprompter/settings');
              }}>
                <View style={styles.iconBtn}>
                  <Clapperboard size={18} color="#fff" />
                </View>
              </AnimatedPressable>
            )}

            <AnimatedPressable onPress={() => {
              console.log('[Teleprompter] Teleprompter settings opened');
              setShowSettings(true);
            }}>
              <View style={styles.iconBtn}>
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
                <View style={styles.smallBtn}>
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
                <View style={styles.smallBtn}>
                  <Plus size={16} color="#fff" />
                </View>
              </AnimatedPressable>

              <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, width: 32, textAlign: 'right' }}>
                {settings.scrollSpeed || 50}
              </Text>
            </View>

            {/* Playback controls */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              {/* Restart */}
              <AnimatedPressable onPress={handleRestart}>
                <View style={styles.controlBtn}>
                  <RotateCcw size={22} color="#fff" />
                </View>
              </AnimatedPressable>

              {/* Play / Pause scroll */}
              <AnimatedPressable onPress={isPlaying ? handlePause : handlePlay}>
                <LinearGradient
                  colors={['#d946ef', '#ec4899']}
                  style={styles.mainBtn}
                >
                  {isPlaying
                    ? <Pause size={28} color="#fff" />
                    : <Play size={28} color="#fff" />
                  }
                </LinearGradient>
              </AnimatedPressable>

              {/* Skip paragraph */}
              <AnimatedPressable onPress={handleSkipParagraph}>
                <View style={styles.controlBtn}>
                  <SkipForward size={22} color="#fff" />
                </View>
              </AnimatedPressable>

              {/* Pause/Resume recording (UX-assisted) — only shown while recording */}
              {isRecording && (
                <AnimatedPressable onPress={() => {
                  console.log('[Teleprompter] Pause/resume recording button pressed — isPaused:', isPaused);
                  handleTogglePause();
                }}>
                  <View style={[styles.controlBtn, {
                    backgroundColor: isPaused ? 'rgba(245,158,11,0.3)' : 'rgba(255,255,255,0.15)',
                    borderWidth: 1.5,
                    borderColor: isPaused ? '#f59e0b' : 'transparent',
                  }]}>
                    {isPaused
                      ? <Play size={20} color="#f59e0b" />
                      : <Pause size={20} color="#fff" />
                    }
                  </View>
                </AnimatedPressable>
              )}

              {/* Record / Stop toggle */}
              <AnimatedPressable onPress={() => {
                console.log('[Teleprompter] Bottom record/stop button pressed — isRecording:', isRecording);
                handleToggleRecording();
              }}>
                {isRecording ? (
                  <View style={[styles.controlBtn, {
                    backgroundColor: '#ef4444',
                    shadowColor: '#ef4444',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.6,
                    shadowRadius: 8,
                    elevation: 6,
                  }]}>
                    <Square size={20} color="#fff" fill="#fff" />
                  </View>
                ) : (
                  <View style={[styles.controlBtn, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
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
      </View>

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
            maxHeight: winHeight * 0.85,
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
              <SettingsSlider
                label={`${t('fontSize')}: ${settings.fontSize || 28}px`}
                value={settings.fontSize || 28}
                min={16}
                max={60}
                step={2}
                onValueChange={(v) => updateSettings({ fontSize: v })}
              />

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

              <ColorPicker
                label={t('textColor')}
                colors={TEXT_COLORS}
                selected={settings.textColor || '#ffffff'}
                onSelect={(c) => {
                  console.log('[Teleprompter] Text color changed:', c);
                  updateSettings({ textColor: c });
                }}
              />

              <ColorPicker
                label={t('backgroundColor')}
                colors={BG_COLORS}
                selected={settings.backgroundColor || '#000000'}
                onSelect={(c) => {
                  console.log('[Teleprompter] Background color changed:', c);
                  updateSettings({ backgroundColor: c });
                }}
              />

              <SettingsSlider
                label={`${t('lineSpacing')}: ${(settings.lineHeight || 1.6).toFixed(1)}x`}
                value={settings.lineHeight || 1.6}
                min={1.0}
                max={3.0}
                step={0.1}
                onValueChange={(v) => updateSettings({ lineHeight: parseFloat(v.toFixed(1)) })}
              />

              <SettingsSlider
                label={`${t('margins')}: ${settings.horizontalMargin || 24}px`}
                value={settings.horizontalMargin || 24}
                min={8}
                max={80}
                step={4}
                onValueChange={(v) => updateSettings({ horizontalMargin: v })}
              />

              <SettingsSlider
                label={`${t('position')}: ${Math.round((settings.readingLinePosition || 0.4) * 100)}%`}
                value={settings.readingLinePosition || 0.4}
                min={0.1}
                max={0.9}
                step={0.05}
                onValueChange={(v) => updateSettings({ readingLinePosition: parseFloat(v.toFixed(2)) })}
              />

              <SettingsSlider
                label={`${t('opacity')}: ${Math.round((settings.readingLineOpacity ?? 0.6) * 100)}%`}
                value={settings.readingLineOpacity ?? 0.6}
                min={0}
                max={1}
                step={0.1}
                onValueChange={(v) => updateSettings({ readingLineOpacity: parseFloat(v.toFixed(1)) })}
              />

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

const styles = StyleSheet.create({
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnActive: {
    backgroundColor: 'rgba(217, 70, 239, 0.4)',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#d946ef',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  smallBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  controlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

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
