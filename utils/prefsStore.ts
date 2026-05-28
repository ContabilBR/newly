import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFS_KEY = '@promptflow:prefs:v1';
const RECORDING_PREFS_KEY = '@promptflow:recordingPrefs:v1';

// ─── App-level prefs ──────────────────────────────────────────────────────────

export type AppPrefs = {
  countdownSoundEnabled: boolean;
};

const DEFAULT_PREFS: AppPrefs = {
  countdownSoundEnabled: true,
};

export async function getPrefs(): Promise<AppPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...parsed };
  } catch (err) {
    console.warn('[prefsStore] getPrefs failed:', err);
    return { ...DEFAULT_PREFS };
  }
}

export async function setPref<K extends keyof AppPrefs>(key: K, value: AppPrefs[K]): Promise<void> {
  console.log('[prefsStore] setPref:', key, '=', value);
  try {
    const current = await getPrefs();
    const next = { ...current, [key]: value };
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch (err) {
    console.warn('[prefsStore] setPref failed:', err);
  }
}

// ─── Recording prefs ──────────────────────────────────────────────────────────

export type RecordingPrefs = {
  videoQuality: '720p' | '1080p' | '2160p';
  cameraFacing: 'front' | 'back';
  /** Mirror the camera preview on screen (default: true for front, false for back) */
  mirrorPreview: boolean;
  /** Mirror the video in the review player (does NOT modify the file) */
  mirrorOutput: boolean;
  /** Countdown duration in seconds; 0 = skip countdown */
  countdownSeconds: 0 | 3 | 5 | 10;
  /** Whether to fire haptics during countdown */
  countdownSoundEnabled: boolean;
};

export const DEFAULT_RECORDING_PREFS: RecordingPrefs = {
  videoQuality: '720p',
  cameraFacing: 'front',
  mirrorPreview: true,
  mirrorOutput: false,
  countdownSeconds: 3,
  countdownSoundEnabled: true,
};

export async function getRecordingPrefs(): Promise<RecordingPrefs> {
  try {
    const raw = await AsyncStorage.getItem(RECORDING_PREFS_KEY);
    if (!raw) return { ...DEFAULT_RECORDING_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_RECORDING_PREFS, ...parsed };
  } catch (err) {
    console.warn('[prefsStore] getRecordingPrefs failed:', err);
    return { ...DEFAULT_RECORDING_PREFS };
  }
}

export async function updateRecordingPrefs(patch: Partial<RecordingPrefs>): Promise<void> {
  console.log('[prefsStore] updateRecordingPrefs:', patch);
  try {
    const current = await getRecordingPrefs();
    const next = { ...current, ...patch };
    await AsyncStorage.setItem(RECORDING_PREFS_KEY, JSON.stringify(next));
  } catch (err) {
    console.warn('[prefsStore] updateRecordingPrefs failed:', err);
  }
}
