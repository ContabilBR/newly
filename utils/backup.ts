import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const LAST_BACKUP_KEY = 'promptroll.lastBackupAt';

// ─── Legacy key migration ─────────────────────────────────────────────────────

const BACKUP_MIGRATION_FLAG = 'promptroll.lastBackupMigrated';

/**
 * Migrate lastBackupAt from the old promptflow.lastBackupAt key.
 * Runs once per install.
 */
async function migrateBackupKey(): Promise<void> {
  try {
    const already = await AsyncStorage.getItem(BACKUP_MIGRATION_FLAG);
    if (already) return;

    const OLD_KEY = 'promptflow.lastBackupAt';
    const [newVal, oldVal] = await Promise.all([
      AsyncStorage.getItem(LAST_BACKUP_KEY),
      AsyncStorage.getItem(OLD_KEY),
    ]);

    if (!newVal && oldVal) {
      console.log('[Backup] migrating promptflow.lastBackupAt → promptroll.lastBackupAt');
      await AsyncStorage.setItem(LAST_BACKUP_KEY, oldVal);
      await AsyncStorage.removeItem(OLD_KEY);
      console.log('[Backup] lastBackupAt migration complete');
    }

    await AsyncStorage.setItem(BACKUP_MIGRATION_FLAG, '1');
  } catch (err) {
    console.warn('[Backup] migrateBackupKey failed:', err);
  }
}

// Run migration at module load
migrateBackupKey();

// Max package size: 100 MB in bytes
const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
// Max takes per export
const MAX_TAKES_PER_EXPORT = 50;

export interface BackupScript {
  title: string;
  content: string;
  language: string;
}

export interface PromptRollFile {
  version: 1;
  exportedAt: string;
  type: 'single' | 'bundle';
  app: 'PromptRoll' | 'PromptFlow';
  scripts: BackupScript[];
}

export interface ParsedImport {
  scripts: BackupScript[];
  type: 'single' | 'bundle';
}

export interface ImportError {
  code: 'INVALID_FILE' | 'EMPTY' | 'CORRUPTED' | 'FILE_UNAVAILABLE';
  message: string;
}

// ─── Package export types ─────────────────────────────────────────────────────

export interface BackupTake {
  name?: string;
  durationMs: number;
  createdAt: string;
  orientation?: 'portrait' | 'landscape';
  /**
   * Relative filename inside the package, e.g. "takes/take-1.mp4".
   * The actual video bytes are stored base64-encoded in the `data` field
   * of the corresponding entry in PromptRollPackage.takes[].
   */
  fileName: string;
}

/**
 * PromptRollPackage — a single JSON file that bundles a script manifest
 * plus all selected take videos encoded as base64 inline.
 *
 * NOTE: This is a pragmatic "JSON with base64 inline" format chosen because
 * expo-sharing does not support sharing a directory on Android, and a proper
 * zip library is not currently installed. This should be replaced with a real
 * zip (e.g. jszip) in a future version.
 *
 * TODO: Replace base64-inline encoding with a proper zip archive once a zip
 * library is added to the project.
 */
export interface PromptRollPackage {
  version: 1;
  type: 'package';
  exportedAt: string;
  app: 'PromptRoll' | 'PromptFlow';
  script: BackupScript;
  takes: (BackupTake & { data: string })[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

async function shareFile(uri: string, mimeType: string, UTI: string, filename?: string): Promise<void> {
  if (Platform.OS === 'web') {
    console.log('[Backup] Web platform detected, triggering browser download for:', uri);
    // Read the file content back and trigger a browser download
    const response = await fetch(uri);
    if (!response.ok) throw new Error(`fetch failed: ${response.status}`);
    const content = await response.text();
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    // Derive filename from uri if not provided
    const dlFilename = filename ?? uri.split('/').pop() ?? 'download';
    anchor.download = dlFilename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    console.log('[Backup] Browser download triggered:', dlFilename);
    return;
  }
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing unavailable on this platform');
  }
  await Sharing.shareAsync(uri, { mimeType, UTI });
}

// ─── Script exports ───────────────────────────────────────────────────────────

/**
 * Web-only: trigger a browser download from an in-memory string.
 * Skips the FileSystem entirely (legacy cacheDirectory is null on web).
 */
function triggerWebDownload(content: string, filename: string, mimeType: string): void {
  console.log('[Backup] triggerWebDownload:', filename, mimeType, 'bytes:', content.length);
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Slight delay before revoking — some browsers need the URL alive briefly
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  console.log('[Backup] Web download triggered for:', filename);
}

export async function exportScriptAsTxt(script: { title: string; content: string }): Promise<void> {
  console.log('[Backup] exportScriptAsTxt called for:', script.title);
  const filename = sanitizeFilename(script.title) + '.txt';

  if (Platform.OS === 'web') {
    triggerWebDownload(script.content, filename, 'text/plain;charset=utf-8');
    return;
  }

  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  await FileSystem.writeAsStringAsync(uri, script.content);
  console.log('[Backup] TXT file written to cache:', uri);
  await shareFile(uri, 'text/plain', 'public.plain-text', filename);
  console.log('[Backup] TXT share sheet opened');
}

export async function exportScriptAsPromptroll(script: { title: string; content: string; language?: string }): Promise<void> {
  console.log('[Backup] exportScriptAsPromptroll called for:', script.title);
  const filename = sanitizeFilename(script.title) + '.promptroll';
  const payload: PromptRollFile = {
    version: 1,
    exportedAt: new Date().toISOString(),
    type: 'single',
    app: 'PromptRoll',
    scripts: [
      {
        title: script.title,
        content: script.content,
        language: script.language ?? 'en',
      },
    ],
  };
  const json = JSON.stringify(payload, null, 2);

  if (Platform.OS === 'web') {
    triggerWebDownload(json, filename, 'application/json');
    return;
  }

  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  await FileSystem.writeAsStringAsync(uri, json);
  console.log('[Backup] .promptroll file written to cache:', uri);
  await shareFile(uri, 'application/json', 'public.json', filename);
  console.log('[Backup] .promptroll share sheet opened');
}

export async function exportBundle(scripts: { title: string; content: string; language?: string }[]): Promise<void> {
  console.log('[Backup] exportBundle called with', scripts.length, 'scripts');
  const dateStr = getTodayDateString();
  const filename = `promptroll-backup-${dateStr}.promptroll`;
  const payload: PromptRollFile = {
    version: 1,
    exportedAt: new Date().toISOString(),
    type: 'bundle',
    app: 'PromptRoll',
    scripts: scripts.map((s) => ({
      title: s.title,
      content: s.content,
      language: s.language ?? 'en',
    })),
  };
  const json = JSON.stringify(payload, null, 2);

  if (Platform.OS === 'web') {
    triggerWebDownload(json, filename, 'application/json');
    await setLastBackupAt(new Date().toISOString());
    console.log('[Backup] Bundle web download triggered, lastBackupAt updated');
    return;
  }

  const uri = (FileSystem.cacheDirectory ?? '') + filename;
  await FileSystem.writeAsStringAsync(uri, json);
  console.log('[Backup] Bundle file written to cache:', uri);
  await shareFile(uri, 'application/json', 'public.json', filename);
  await setLastBackupAt(new Date().toISOString());
  console.log('[Backup] Bundle share sheet opened, lastBackupAt updated');
}

export async function exportAllScriptsAsZip(
  scripts: { title: string; content: string }[],
): Promise<void> {
  console.log('[Backup] exportAllScriptsAsZip called with', scripts.length, 'scripts');
  if (scripts.length === 0) {
    throw new Error('NO_SCRIPTS');
  }

  // Lazy import to avoid loading JSZip (~100KB) when not needed
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  // Track filename collisions: same sanitized title gets " (2)", " (3)" suffix
  const seen = new Map<string, number>();
  for (const s of scripts) {
    const baseRaw = sanitizeFilename(s.title) || 'untitled';
    const key = baseRaw.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    const finalName = count === 0 ? `${baseRaw}.txt` : `${baseRaw} (${count + 1}).txt`;
    zip.file(finalName, s.content);
    console.log('[Backup] zip entry:', finalName);
  }

  const dateStr = getTodayDateString();
  const zipFilename = `promptroll-scripts-${dateStr}.zip`;

  if (Platform.OS === 'web') {
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = zipFilename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    console.log('[Backup] zip web download triggered:', zipFilename);
    return;
  }

  // Mobile: write base64 to cache then open share sheet
  const base64 = await zip.generateAsync({ type: 'base64' });
  const uri = (FileSystem.cacheDirectory ?? '') + zipFilename;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  console.log('[Backup] zip file written to cache:', uri);
  await shareFile(uri, 'application/zip', 'public.zip-archive', zipFilename);
  console.log('[Backup] zip share sheet opened');
}

// ─── Package export (script + takes) ─────────────────────────────────────────

/**
 * Export a script together with selected takes as a single .promptroll-pkg.json
 * file. Videos are base64-encoded inline.
 *
 * Limits:
 *  - Max 50 takes per export (MAX_TAKES_PER_EXPORT)
 *  - Max 100 MB total encoded size (MAX_PACKAGE_BYTES)
 *
 * TODO: Replace with a proper zip archive once a zip library is available.
 */
export async function exportScriptPackage(
  script: { id: string; title: string; content: string; language?: string },
  takes: { id: string; uri: string; name?: string; durationMs: number; createdAt: string; orientation?: 'portrait' | 'landscape' }[]
): Promise<void> {
  console.log('[Backup] exportScriptPackage called, scriptId:', script.id, 'takes:', takes.length);

  if (takes.length === 0) {
    throw new Error('NO_TAKES');
  }

  const capped = takes.slice(0, MAX_TAKES_PER_EXPORT);
  if (takes.length > MAX_TAKES_PER_EXPORT) {
    console.warn('[Backup] exportScriptPackage: capped takes to', MAX_TAKES_PER_EXPORT);
  }

  const backupScript: BackupScript = {
    title: script.title,
    content: script.content,
    language: script.language ?? 'en',
  };

  const takesWithData: (BackupTake & { data: string })[] = [];
  let totalBytes = 0;

  for (let i = 0; i < capped.length; i++) {
    const take = capped[i];
    console.log('[Backup] Reading take file:', take.uri);
    let data = '';
    try {
      data = await FileSystem.readAsStringAsync(take.uri, { encoding: FileSystem.EncodingType.Base64 });
    } catch (err) {
      console.warn('[Backup] Could not read take file, skipping:', take.uri, err);
      continue;
    }

    // Approximate byte size of base64 string
    totalBytes += data.length * 0.75;
    if (totalBytes > MAX_PACKAGE_BYTES) {
      console.warn('[Backup] exportScriptPackage: package too large, stopping at take', i);
      throw new Error('PACKAGE_TOO_LARGE');
    }

    takesWithData.push({
      name: take.name,
      durationMs: take.durationMs,
      createdAt: take.createdAt,
      orientation: take.orientation,
      fileName: `takes/take-${i + 1}.mp4`,
      data,
    });
  }

  if (takesWithData.length === 0) {
    throw new Error('NO_TAKES');
  }

  const pkg: PromptRollPackage = {
    version: 1,
    type: 'package',
    exportedAt: new Date().toISOString(),
    app: 'PromptRoll',
    script: backupScript,
    takes: takesWithData,
  };

  const dateStr = getTodayDateString();
  const filename = `${sanitizeFilename(script.title)}-package-${dateStr}.promptroll-pkg.json`;
  const uri = (FileSystem.cacheDirectory ?? '') + filename;

  console.log('[Backup] Writing package file:', uri);
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(pkg));
  console.log('[Backup] Package file written, sharing...');
  await shareFile(uri, 'application/json', 'public.json', filename);
  console.log('[Backup] Package share sheet opened');
}

// ─── Import ───────────────────────────────────────────────────────────────────

export async function parseImportFile(uri: string, forceText: boolean = false, originalFilename?: string): Promise<ParsedImport> {
  console.log('[Backup] parseImportFile called for uri:', uri, 'forceText:', forceText);
  let raw: string;
  try {
    console.log('[Backup] Reading file via fetch:', uri);
    const response = await fetch(uri);
    if (!response.ok) {
      console.error('[Backup] fetch returned non-ok status:', response.status);
      throw { code: 'ERR_UNAVAILABLE', message: `fetch failed with status ${response.status}` };
    }
    raw = await response.text();
    console.log('[Backup] File read OK, length:', raw.length);
  } catch (err: any) {
    console.error('[Backup] Failed to read file:', err);
    if (err && typeof err === 'object' && err.code === 'ERR_UNAVAILABLE') {
      const e: ImportError = { code: 'FILE_UNAVAILABLE', message: 'The file is not available. Make sure it has been downloaded from cloud storage.' };
      throw e;
    }
    const e: ImportError = { code: 'CORRUPTED', message: 'Could not read the file' };
    throw e;
  }

  if (!raw || raw.trim().length === 0) {
    console.warn('[Backup] File is empty');
    const e: ImportError = { code: 'EMPTY', message: 'The file is empty' };
    throw e;
  }

  // Detect if it's a PromptRoll/PromptFlow JSON file — but ONLY if not forced to text
  const trimmed = raw.trim();
  if (!forceText && trimmed.startsWith('{')) {
    let parsed: any;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      console.error('[Backup] JSON parse failed');
      const e: ImportError = { code: 'CORRUPTED', message: 'The backup file looks corrupted' };
      throw e;
    }

    if (parsed.version !== 1 || (parsed.app !== 'PromptFlow' && parsed.app !== 'PromptRoll') || !Array.isArray(parsed.scripts)) {
      console.warn('[Backup] Invalid PromptRoll file structure');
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

    console.log('[Backup] Parsed PromptRoll file, scripts:', scripts.length, 'type:', parsed.type);
    return { scripts, type: parsed.type === 'bundle' ? 'bundle' : 'single' };
  }

  // Treat as plain text — derive title from filename
  const filenameSource = originalFilename || (uri.split('/').pop() ?? '');
  const title = filenameSource.replace(/\.[^.]+$/, '') || 'Imported Script';
  console.log('[Backup] Treating as plain text, title:', title, '(from filename:', filenameSource, ')');
  return {
    scripts: [{ title, content: raw, language: 'en' }],
    type: 'single',
  };
}

// ─── Last backup timestamp ────────────────────────────────────────────────────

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
