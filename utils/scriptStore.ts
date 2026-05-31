import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { Script } from '@/types/script';

const STORAGE_KEY = '@promptroll:scripts:v1';
const TAKES_KEY = '@promptroll:takes:v1';

// ─── Legacy key migration ─────────────────────────────────────────────────────

const MIGRATION_V1_FLAG = '@promptroll:migrated:v1'; // pf: → pr: (done in prior session)
const MIGRATION_V2_FLAG = '@promptroll:migrated:v2'; // @promptflow: → @promptroll:

/**
 * Migrate data from the old @promptflow: namespace to @promptroll:.
 * Runs once per install, guarded by MIGRATION_V2_FLAG.
 */
async function migratePromptflowKeys(): Promise<void> {
  try {
    const already = await AsyncStorage.getItem(MIGRATION_V2_FLAG);
    if (already) return;

    const OLD_SCRIPTS_KEY = '@promptflow:scripts:v1';
    const OLD_TAKES_KEY = '@promptflow:takes:v1';

    const [newScripts, newTakes, oldScripts, oldTakes] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(TAKES_KEY),
      AsyncStorage.getItem(OLD_SCRIPTS_KEY),
      AsyncStorage.getItem(OLD_TAKES_KEY),
    ]);

    const ops: [string, string][] = [];

    if (!newScripts && oldScripts) {
      console.log('[scriptStore] migrating @promptflow:scripts:v1 → @promptroll:scripts:v1');
      ops.push([STORAGE_KEY, oldScripts]);
    }
    if (!newTakes && oldTakes) {
      console.log('[scriptStore] migrating @promptflow:takes:v1 → @promptroll:takes:v1');
      ops.push([TAKES_KEY, oldTakes]);
    }

    if (ops.length > 0) {
      await AsyncStorage.multiSet(ops);
      const toDelete: string[] = [];
      if (!newScripts && oldScripts) toDelete.push(OLD_SCRIPTS_KEY);
      if (!newTakes && oldTakes) toDelete.push(OLD_TAKES_KEY);
      if (toDelete.length > 0) await AsyncStorage.multiRemove(toDelete);
      console.log('[scriptStore] @promptflow: migration complete, migrated', ops.length, 'key(s)');
    }

    await AsyncStorage.setItem(MIGRATION_V2_FLAG, '1');
  } catch (err) {
    console.warn('[scriptStore] migratePromptflowKeys failed:', err);
  }
}

// Run migration at module load
migratePromptflowKeys();

// ─── Clear all local data ─────────────────────────────────────────────────────

/**
 * Permanently deletes all scripts, takes, and app preferences from local storage.
 * Used by the "Delete all data" option in Settings (Apple 5.1.1 / Google Play compliance).
 */
export async function clearAllLocalData(): Promise<void> {
  console.log('[scriptStore] clearAllLocalData — removing all keys');
  const allKeys = await AsyncStorage.getAllKeys();
  const promptrollKeys = allKeys.filter((k) => k.startsWith('@promptroll:') || k.startsWith('@promptflow:'));
  if (promptrollKeys.length > 0) {
    await AsyncStorage.multiRemove(promptrollKeys);
  }
  console.log('[scriptStore] clearAllLocalData — removed', promptrollKeys.length, 'key(s)');
}

// ─── Take type ────────────────────────────────────────────────────────────────

export type Take = {
  id: string;
  scriptId: string;
  uri: string;           // file:// path in FileSystem.documentDirectory
  thumbnailUri?: string; // TODO: generate via expo-video-thumbnails when available
  durationMs: number;
  createdAt: string;     // ISO
  name?: string;         // user-renameable
  favorite?: boolean;
  savedToGallery?: boolean;
};

// ─── Takes storage helpers ────────────────────────────────────────────────────

async function readAllTakes(): Promise<Take[]> {
  try {
    const raw = await AsyncStorage.getItem(TAKES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[scriptStore] readAllTakes failed:', err);
    return [];
  }
}

async function writeAllTakes(takes: Take[]): Promise<void> {
  await AsyncStorage.setItem(TAKES_KEY, JSON.stringify(takes));
}

async function ensureTakesDir(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const dir = `${FileSystem.documentDirectory}takes/`;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // already exists — ignore
  }
}

// ─── Takes CRUD ───────────────────────────────────────────────────────────────

export async function listAllTakes(): Promise<Take[]> {
  console.log('[scriptStore] listAllTakes called');
  const all = await readAllTakes();
  const sorted = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  console.log('[scriptStore] listAllTakes returning', sorted.length, 'takes');
  return sorted;
}

export async function listTakes(scriptId: string): Promise<Take[]> {
  console.log('[scriptStore] listTakes called, scriptId:', scriptId);
  const all = await readAllTakes();
  const filtered = all
    .filter((t) => t.scriptId === scriptId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  console.log('[scriptStore] listTakes returning', filtered.length, 'takes');
  return filtered;
}

export async function getTake(id: string): Promise<Take | null> {
  console.log('[scriptStore] getTake called, id:', id);
  const all = await readAllTakes();
  return all.find((t) => t.id === id) || null;
}

export async function createTake(input: Omit<Take, 'id'>): Promise<Take> {
  console.log('[scriptStore] createTake called, scriptId:', input.scriptId);
  const all = await readAllTakes();
  const take: Take = { id: genId(), ...input };
  await writeAllTakes([take, ...all]);
  console.log('[scriptStore] createTake created:', take.id);
  return take;
}

export async function updateTake(id: string, patch: Partial<Omit<Take, 'id'>>): Promise<Take | null> {
  console.log('[scriptStore] updateTake called, id:', id);
  const all = await readAllTakes();
  const idx = all.findIndex((t) => t.id === id);
  if (idx === -1) {
    console.warn('[scriptStore] updateTake: take not found:', id);
    return null;
  }
  const updated: Take = { ...all[idx], ...patch };
  all[idx] = updated;
  await writeAllTakes(all);
  console.log('[scriptStore] updateTake saved:', id);
  return updated;
}

export async function deleteTake(id: string): Promise<boolean> {
  console.log('[scriptStore] deleteTake called, id:', id);
  const all = await readAllTakes();
  const take = all.find((t) => t.id === id);
  if (!take) {
    console.warn('[scriptStore] deleteTake: take not found:', id);
    return false;
  }
  // Delete the file
  if (take.uri && FileSystem.documentDirectory) {
    try {
      await FileSystem.deleteAsync(take.uri, { idempotent: true });
      console.log('[scriptStore] deleteTake: file deleted:', take.uri);
    } catch (err) {
      console.warn('[scriptStore] deleteTake: file delete failed:', err);
    }
  }
  const next = all.filter((t) => t.id !== id);
  await writeAllTakes(next);
  console.log('[scriptStore] deleteTake deleted:', id);
  return true;
}

export async function setFavorite(id: string, fav: boolean): Promise<Take | null> {
  console.log('[scriptStore] setFavorite called, id:', id, 'fav:', fav);
  return updateTake(id, { favorite: fav });
}

export async function countTakes(scriptId: string): Promise<number> {
  const all = await readAllTakes();
  return all.filter((t) => t.scriptId === scriptId).length;
}

/**
 * Move a recorded video from the camera cache to documentDirectory/takes/<takeId>.mp4
 * Returns the new URI (or the original if move fails).
 */
export async function moveTakeToStorage(cacheUri: string, takeId: string): Promise<string> {
  if (!FileSystem.documentDirectory) {
    console.warn('[scriptStore] moveTakeToStorage: documentDirectory not available (web?)');
    return cacheUri;
  }
  await ensureTakesDir();
  const dest = `${FileSystem.documentDirectory}takes/${takeId}.mp4`;
  try {
    await FileSystem.moveAsync({ from: cacheUri, to: dest });
    // Validate
    const info = await FileSystem.getInfoAsync(dest);
    if (!info.exists) {
      console.warn('[scriptStore] moveTakeToStorage: file not found after move, falling back to cache URI');
      return cacheUri;
    }
    console.log('[scriptStore] moveTakeToStorage: moved to', dest);
    return dest;
  } catch (err) {
    console.warn('[scriptStore] moveTakeToStorage: move failed, using cache URI:', err);
    return cacheUri;
  }
}

function genId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function readAll(): Promise<Script[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[scriptStore] readAll failed:', err);
    return [];
  }
}

async function writeAll(scripts: Script[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(scripts));
}

export async function listScripts(): Promise<Script[]> {
  console.log('[scriptStore] listScripts called');
  const all = await readAll();
  const sorted = [...all].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  console.log('[scriptStore] listScripts returning', sorted.length, 'scripts');
  return sorted;
}

export async function getScript(id: string): Promise<Script | null> {
  console.log('[scriptStore] getScript called, id:', id);
  const all = await readAll();
  const found = all.find((s) => s.id === id) || null;
  console.log('[scriptStore] getScript result:', found ? found.id : 'not found');
  return found;
}

export async function createScript(input: {
  title: string;
  content: string;
  language?: string | null;
  settings?: Record<string, unknown> | null;
}): Promise<Script> {
  console.log('[scriptStore] createScript called, title:', input.title);
  const all = await readAll();
  const now = new Date().toISOString();
  const script: Script = {
    id: genId(),
    user_id: 'local',
    title: input.title,
    content: input.content,
    language: input.language ?? undefined,
    settings: (input.settings as Script['settings']) ?? undefined,
    created_at: now,
    updated_at: now,
  };
  await writeAll([script, ...all]);
  console.log('[scriptStore] createScript created:', script.id);
  return script;
}

export async function updateScript(
  id: string,
  patch: Partial<Pick<Script, 'title' | 'content' | 'language' | 'settings'>>
): Promise<Script | null> {
  console.log('[scriptStore] updateScript called, id:', id, 'patch keys:', Object.keys(patch).join(', '));
  const all = await readAll();
  const idx = all.findIndex((s) => s.id === id);
  if (idx === -1) {
    console.warn('[scriptStore] updateScript: script not found:', id);
    return null;
  }
  const updated: Script = {
    ...all[idx],
    ...patch,
    updated_at: new Date().toISOString(),
  };
  all[idx] = updated;
  await writeAll(all);
  console.log('[scriptStore] updateScript saved:', id);
  return updated;
}

export async function deleteScript(id: string): Promise<boolean> {
  console.log('[scriptStore] deleteScript called, id:', id);
  const all = await readAll();
  const next = all.filter((s) => s.id !== id);
  if (next.length === all.length) {
    console.warn('[scriptStore] deleteScript: script not found:', id);
    return false;
  }
  await writeAll(next);
  console.log('[scriptStore] deleteScript deleted:', id);
  return true;
}

export async function duplicateScript(id: string): Promise<Script | null> {
  console.log('[scriptStore] duplicateScript called, id:', id);
  const original = await getScript(id);
  if (!original) {
    console.warn('[scriptStore] duplicateScript: original not found:', id);
    return null;
  }
  return createScript({
    title: `${original.title} (cópia)`,
    content: original.content,
    language: original.language,
    settings: original.settings as Record<string, unknown> | null | undefined,
  });
}
