import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';

const LAST_BACKUP_KEY = 'promptflow.lastBackupAt';

export interface BackupScript {
  title: string;
  content: string;
  language: string;
}

export interface PromptFlowFile {
  version: 1;
  exportedAt: string;
  type: 'single' | 'bundle';
  app: 'PromptFlow';
  scripts: BackupScript[];
}

export interface ParsedImport {
  scripts: BackupScript[];
  type: 'single' | 'bundle';
}

export interface ImportError {
  code: 'INVALID_FILE' | 'EMPTY' | 'CORRUPTED';
  message: string;
}

function sanitizeFilename(title: string): string {
  const sanitized = title
    .replace(/[/\\:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return sanitized || 'script';
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function shareFile(uri: string, mimeType: string, UTI: string): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing unavailable on this platform');
  }
  await Sharing.shareAsync(uri, { mimeType, UTI });
}

export async function exportScriptAsTxt(script: { title: string; content: string }): Promise<void> {
  console.log('[Backup] exportScriptAsTxt called for:', script.title);
  const filename = sanitizeFilename(script.title) + '.txt';
  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  await FileSystem.writeAsStringAsync(uri, script.content);
  console.log('[Backup] TXT file written to cache:', uri);
  await shareFile(uri, 'text/plain', 'public.plain-text');
  console.log('[Backup] TXT share sheet opened');
}

export async function exportScriptAsPromptflow(script: { title: string; content: string; language?: string }): Promise<void> {
  console.log('[Backup] exportScriptAsPromptflow called for:', script.title);
  const filename = sanitizeFilename(script.title) + '.promptflow';
  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  const payload: PromptFlowFile = {
    version: 1,
    exportedAt: new Date().toISOString(),
    type: 'single',
    app: 'PromptFlow',
    scripts: [
      {
        title: script.title,
        content: script.content,
        language: script.language ?? 'en',
      },
    ],
  };
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(payload, null, 2));
  console.log('[Backup] .promptflow file written to cache:', uri);
  await shareFile(uri, 'application/json', 'public.json');
  console.log('[Backup] .promptflow share sheet opened');
}

export async function exportBundle(scripts: { title: string; content: string; language?: string }[]): Promise<void> {
  console.log('[Backup] exportBundle called with', scripts.length, 'scripts');
  const dateStr = getTodayDateString();
  const filename = `promptflow-backup-${dateStr}.promptflow`;
  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  const payload: PromptFlowFile = {
    version: 1,
    exportedAt: new Date().toISOString(),
    type: 'bundle',
    app: 'PromptFlow',
    scripts: scripts.map((s) => ({
      title: s.title,
      content: s.content,
      language: s.language ?? 'en',
    })),
  };
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(payload, null, 2));
  console.log('[Backup] Bundle file written to cache:', uri);
  await shareFile(uri, 'application/json', 'public.json');
  await setLastBackupAt(new Date().toISOString());
  console.log('[Backup] Bundle share sheet opened, lastBackupAt updated');
}

export async function parseImportFile(uri: string): Promise<ParsedImport> {
  console.log('[Backup] parseImportFile called for uri:', uri);
  let raw: string;
  try {
    raw = await FileSystem.readAsStringAsync(uri);
  } catch (err) {
    console.error('[Backup] Failed to read file:', err);
    const e: ImportError = { code: 'CORRUPTED', message: 'Could not read the file' };
    throw e;
  }

  if (!raw || raw.trim().length === 0) {
    console.warn('[Backup] File is empty');
    const e: ImportError = { code: 'EMPTY', message: 'The file is empty' };
    throw e;
  }

  // Detect if it's a PromptFlow JSON file
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    let parsed: any;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      console.error('[Backup] JSON parse failed');
      const e: ImportError = { code: 'CORRUPTED', message: 'The backup file looks corrupted' };
      throw e;
    }

    if (parsed.version !== 1 || parsed.app !== 'PromptFlow' || !Array.isArray(parsed.scripts)) {
      console.warn('[Backup] Invalid PromptFlow file structure');
      const e: ImportError = { code: 'INVALID_FILE', message: "This file isn't a valid script or backup" };
      throw e;
    }

    const scripts: BackupScript[] = parsed.scripts.map((s: any) => {
      if (typeof s.title !== 'string' || typeof s.content !== 'string') {
        const e: ImportError = { code: 'CORRUPTED', message: 'The backup file looks corrupted' };
        throw e;
      }
      return {
        title: String(s.title),
        content: String(s.content),
        language: typeof s.language === 'string' ? s.language : 'en',
      };
    });

    if (scripts.length === 0) {
      const e: ImportError = { code: 'EMPTY', message: 'The file is empty' };
      throw e;
    }

    console.log('[Backup] Parsed PromptFlow file, scripts:', scripts.length, 'type:', parsed.type);
    return { scripts, type: parsed.type === 'bundle' ? 'bundle' : 'single' };
  }

  // Treat as plain text — derive title from URI filename
  const uriParts = uri.split('/');
  const rawFilename = uriParts[uriParts.length - 1] ?? 'Imported Script';
  const title = rawFilename.replace(/\.[^.]+$/, '') || 'Imported Script';
  console.log('[Backup] Treating as plain text, title:', title);
  return {
    scripts: [{ title, content: raw, language: 'en' }],
    type: 'single',
  };
}

export async function getLastBackupAt(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export async function setLastBackupAt(isoString: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_BACKUP_KEY, isoString);
  } catch (err) {
    console.error('[Backup] Failed to set lastBackupAt:', err);
  }
}
