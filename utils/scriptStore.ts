import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Script } from '@/types/script';

const STORAGE_KEY = '@promptflow:scripts:v1';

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
