import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFS_KEY = '@promptroll:prefs:v1';
const RECORDING_PREFS_KEY = '@promptroll:recordingPrefs:v1';

// ─── Legacy key migration ─────────────────────────────────────────────────────

const PREFS_MIGRATION_FLAG = '@promptroll:prefs:migrated:v1';

/**
 * Migrate prefs from the old @promptflow: namespace to @promptroll:.
 * Runs once per install, guarded by PREFS_MIGRATION_FLAG.
 */
async function migratePrefsKeys(): Promise<void> {
  try {
    const already = await AsyncStorage.getItem(PREFS_MIGRATION_FLAG);
    if (already) return;

    const OLD_PREFS_KEY = '@promptflow:prefs:v1';
    const OLD_RECORDING_PREFS_KEY = '@promptflow:recordingPrefs:v1';

    const [newPrefs, newRecPrefs, oldPrefs, oldRecPrefs] = await Promise.all([
      AsyncStorage.getItem(PREFS_KEY),
      AsyncStorage.getItem(RECORDING_PREFS_KEY),
      AsyncStorage.getItem(OLD_PREFS_KEY),
      AsyncStorage.getItem(OLD_RECORDING_PREFS_KEY),
    ]);

    const ops: [string, string][] = [];

    if (!newPrefs && oldPrefs) {
      console.log('[prefsStore] migrating @promptflow:prefs:v1 → @promptroll:prefs:v1');
      ops.push([PREFS_KEY, oldPrefs]);
    }
    if (!newRecPrefs && oldRecPrefs) {
      console.log('[prefsStore] migrating @promptflow:recordingPrefs:v1 → @promptroll:recordingPrefs:v1');
      ops.push([RECORDING_PREFS_KEY, oldRecPrefs]);
    }

    if (ops.length > 0) {
      await AsyncStorage.multiSet(ops);
      const toDelete: string[] = [];
      if (!newPrefs && oldPrefs) toDelete.push(OLD_PREFS_KEY);
      if (!newRecPrefs && oldRecPrefs) toDelete.push(OLD_RECORDING_PREFS_KEY);
      if (toDelete.length > 0) await AsyncStorage.multiRemove(toDelete);
      console.log('[prefsStore] @promptflow: migration complete, migrated', ops.length, 'key(s)');
    }

    await AsyncStorage.setItem(PREFS_MIGRATION_FLAG, '1');
  } catch (err) {
    console.warn('[prefsStore] migratePrefsKeys failed:', err);
  }
}

// Run migration at module load
migratePrefsKeys();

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
