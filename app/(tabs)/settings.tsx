import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Modal,
  TouchableOpacity,
  Platform,
  useColorScheme,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from 'expo-router';
import { useToast } from '@/components/Toast';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Globe,
  Moon,
  Info,
  ChevronRight,
  Check,
  CloudUpload,
  Clapperboard,
  Download,
  Shield,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import i18n, { setStoredLanguage } from '@/i18n';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import Constants from 'expo-constants';
import { listScripts, createScript } from '@/utils/scriptStore';
import { exportBundle, exportAllScriptsAsZip, getLastBackupAt, parseImportFile } from '@/utils/backup';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';

const LANGUAGES = [
  { code: 'en', label: 'English', flag: '🇺🇸' },
  { code: 'pt', label: 'Português', flag: '🇧🇷' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'zh', label: '中文', flag: '🇨🇳' },
];

function formatRelativeBackup(isoString: string | null, t: (key: string, opts?: any) => string): string {
  if (!isoString) return t('backup.never');
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return t('backup.justNow');
  if (diffMins < 60) return t('backup.minutesAgo', { count: diffMins });
  if (diffHours < 24) return t('backup.hoursAgo', { count: diffHours });
  if (diffDays === 1) return t('backup.yesterday');
  if (diffDays < 7) return t('backup.daysAgo', { count: diffDays });
  return date.toLocaleDateString();
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const router = useRouter();
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [currentLang, setCurrentLang] = useState(i18n.language);
  const [backingUp, setBackingUp] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [importing, setImporting] = useState(false);
  const [lastBackupAt, setLastBackupAtState] = useState<string | null>(null);

  // Re-read lastBackupAt every time the screen is focused
  useFocusEffect(
    useCallback(() => {
      getLastBackupAt().then((val) => {
        setLastBackupAtState(val);
      });
    }, [])
  );

  const handleLanguageChange = async (code: string) => {
    console.log('[Settings] Language changed to:', code);
    setCurrentLang(code);
    await i18n.changeLanguage(code);
    await setStoredLanguage(code);
    setShowLangPicker(false);
    if (Platform.OS === 'ios') Haptics.selectionAsync();
  };

  const handleBackupAll = async () => {
    console.log('[Settings] Backup all scripts button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBackingUp(true);
    try {
      console.log('[Settings] Loading all scripts from local storage for backup');
      const scripts = await listScripts();
      console.log('[Settings] Scripts loaded for backup:', scripts.length);

      if (scripts.length === 0) {
        showToast(t('backup.importEmpty'), 'info');
        return;
      }

      await exportBundle(scripts);
      console.log('[Settings] Bundle export complete');
      showToast(t('backup.bundleSuccess'), 'success');
      // Refresh lastBackupAt
      const updated = await getLastBackupAt();
      setLastBackupAtState(updated);
    } catch (err: any) {
      const isSharingUnavailable =
        err?.code === 'ERR_UNAVAILABLE' ||
        err?.message?.includes('Sharing unavailable');
      if (isSharingUnavailable) {
        console.warn('[Settings] Backup unavailable (sharing not supported on this platform):', err?.code ?? err?.message);
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        console.error('[Settings] Backup all failed:', err);
        showToast(t('backup.errorCorrupted'), 'error');
      }
    } finally {
      setBackingUp(false);
    }
  };

  const handleDownloadAllZip = async () => {
    console.log('[Settings] Download all as zip pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDownloadingZip(true);
    try {
      const scripts = await listScripts();
      if (scripts.length === 0) {
        showToast(t('backup.downloadAllEmpty'), 'info');
        return;
      }
      await exportAllScriptsAsZip(
        scripts.map((s) => ({ title: s.title, content: s.content })),
      );
      showToast(t('backup.downloadAllSuccess', { count: scripts.length }), 'success');
      console.log('[Settings] Download all as zip complete');
    } catch (err: any) {
      console.error('[Settings] Download all as zip failed:', err);
      if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.downloadAllError'), 'error');
      }
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleImportScripts = async () => {
    console.log('[Settings] Import scripts button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setImporting(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'text/markdown', 'text/x-markdown'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) {
        console.log('[Settings] Import cancelled by user');
        return;
      }
      const file = result.assets[0];
      console.log('[Settings] Import file selected:', file.name, file.mimeType);
      const lowerName = (file.name ?? '').toLowerCase();
      const isTxt = lowerName.endsWith('.txt');
      const isMd = lowerName.endsWith('.md') || lowerName.endsWith('.markdown');
      if (!isTxt && !isMd) {
        console.warn('[Settings] Import rejected — unsupported extension:', file.name);
        showToast(t('backup.errorUnsupportedFormat'), 'error');
        return;
      }
      const parsed = await parseImportFile(file.uri, true, file.name);
      console.log('[Settings] Parsed import file, scripts:', parsed.scripts.length);
      for (const s of parsed.scripts) {
        await createScript({ title: s.title, content: s.content, language: s.language });
      }
      showToast(t('backup.importSuccess', { count: parsed.scripts.length }), 'success');
      console.log('[Settings] Import complete, created', parsed.scripts.length, 'scripts');
    } catch (err: any) {
      console.error('[Settings] Import failed:', err);
      if (err && typeof err === 'object' && 'code' in err) {
        const code = err.code as string;
        if (code === 'FILE_UNAVAILABLE') showToast(t('backup.errorFileUnavailable'), 'error');
        else if (code === 'EMPTY') showToast(t('backup.errorEmpty'), 'error');
        else if (code === 'CORRUPTED') showToast(t('backup.errorCorrupted'), 'error');
        else showToast(t('backup.errorInvalid'), 'error');
      } else {
        showToast(t('backup.errorInvalid'), 'error');
      }
    } finally {
      setImporting(false);
    }
  };

  const selectedLang = LANGUAGES.find((l) => l.code === currentLang);
  const version = Constants.expoConfig?.version || '1.0.0';
  const lastBackupLabel = formatRelativeBackup(lastBackupAt, t);
  const lastBackupText = t('backup.lastBackup', { when: lastBackupLabel });

  const SectionHeader = ({ title }: { title: string }) => (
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

  const SettingsRow = ({
    icon,
    label,
    value,
    onPress,
    danger,
  }: {
    icon: React.ReactNode;
    label: string;
    value?: string;
    onPress?: () => void;
    danger?: boolean;
  }) => (
    <AnimatedPressable onPress={onPress} disabled={!onPress}>
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: C.surface,
        paddingHorizontal: 20,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: C.divider,
        gap: 14,
      }}>
        <View style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          backgroundColor: danger ? C.dangerMuted : C.primaryMuted,
          justifyContent: 'center',
          alignItems: 'center',
        }}>
          {icon}
        </View>
        <Text style={{ flex: 1, fontSize: 15, color: danger ? C.danger : C.text, fontWeight: '500' }}>
          {label}
        </Text>
        {value && (
          <Text style={{ fontSize: 14, color: C.textSecondary }}>{value}</Text>
        )}
        {onPress && !danger && <ChevronRight size={16} color={C.textTertiary} />}
      </View>
    </AnimatedPressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      {/* Header */}
      <LinearGradient
        colors={[C.gradientStart, C.gradientMid]}
        style={{
          paddingTop: insets.top + 12,
          paddingBottom: 20,
          paddingHorizontal: 20,
        }}
      >
        <Text style={{ fontSize: 26, fontWeight: '800', color: '#fff', letterSpacing: -0.5 }}>
          {t('settings')}
        </Text>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Backup */}
        <SectionHeader title={t('backup.section')} />
        <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
          {/* Backup all button */}
          <View style={{
            backgroundColor: C.surface,
            paddingHorizontal: 20,
            paddingVertical: 16,
            borderBottomWidth: 1,
            borderBottomColor: C.divider,
          }}>
            <AnimatedPressable onPress={handleBackupAll} disabled={backingUp}>
              <LinearGradient
                colors={['#d946ef', '#ec4899']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{
                  height: 50,
                  borderRadius: 14,
                  flexDirection: 'row',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 10,
                  opacity: backingUp ? 0.7 : 1,
                }}
              >
                {backingUp
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <CloudUpload size={18} color="#fff" />
                }
                <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
                  {t('backup.backupAll')}
                </Text>
              </LinearGradient>
            </AnimatedPressable>
            <Text style={{
              fontSize: 12,
              color: C.textSecondary,
              textAlign: 'center',
              marginTop: 8,
              fontWeight: '600',
            }}>
              {t('backup.backupAllSubtitle')}
            </Text>
            <Text style={{
              fontSize: 12,
              color: C.textTertiary,
              textAlign: 'center',
              marginTop: 4,
            }}>
              {lastBackupText}
            </Text>
          </View>

          {/* Download all as zip — second backup row */}
          <View style={{
            backgroundColor: C.surface,
            paddingHorizontal: 20,
            paddingVertical: 16,
            borderBottomWidth: 1,
            borderBottomColor: C.divider,
          }}>
            <AnimatedPressable onPress={handleDownloadAllZip} disabled={downloadingZip}>
              <LinearGradient
                colors={['#06b6d4', '#3b82f6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{
                  height: 50,
                  borderRadius: 14,
                  flexDirection: 'row',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 10,
                  opacity: downloadingZip ? 0.7 : 1,
                }}
              >
                {downloadingZip
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Download size={18} color="#fff" />
                }
                <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
                  {t('backup.downloadAllZip')}
                </Text>
              </LinearGradient>
            </AnimatedPressable>
            <Text style={{
              fontSize: 12,
              color: C.textSecondary,
              textAlign: 'center',
              marginTop: 8,
              fontWeight: '600',
            }}>
              {t('backup.downloadAllZipSubtitle')}
            </Text>
          </View>

          {/* Import scripts row */}
          <SettingsRow
            icon={
              importing
                ? <ActivityIndicator size="small" color={C.primary} />
                : <Download size={18} color={C.primary} />
            }
            label={t('importScripts')}
            onPress={() => {
              console.log('[Settings] Import scripts row pressed');
              handleImportScripts();
            }}
          />
        </View>

        {/* Language */}
        <SectionHeader title={t('appLanguage')} />
        <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
          <SettingsRow
            icon={<Globe size={18} color={C.primary} />}
            label={t('appLanguage')}
            value={selectedLang ? `${selectedLang.flag} ${selectedLang.label}` : ''}
            onPress={() => {
              console.log('[Settings] Language picker opened');
              setShowLangPicker(true);
            }}
          />
        </View>

        {/* Theme */}
        <SectionHeader title={t('theme')} />
        <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
          <SettingsRow
            icon={<Moon size={18} color={C.primary} />}
            label={t('theme')}
            value={t('themeAuto')}
          />
        </View>

        {/* Recording */}
        <SectionHeader title={t('recordingPreferences')} />
        <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
          <SettingsRow
            icon={<Clapperboard size={18} color={C.primary} />}
            label={t('recordingPreferences')}
            onPress={() => {
              console.log('[Settings] Recording preferences row pressed');
              router.push('/teleprompter/settings');
            }}
          />
        </View>

        {/* About */}
        <SectionHeader title={t('about')} />
        <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
          <SettingsRow
            icon={<Info size={18} color={C.primary} />}
            label={t('appName')}
            value={`v${version}`}
          />
          <SettingsRow
            icon={<Shield size={18} color={C.primary} />}
            label={t('privacyPolicy')}
            onPress={() => {
              console.log('[Settings] Privacy policy pressed');
              router.push('/privacy');
            }}
          />
        </View>
      </ScrollView>

      {/* Language Picker Modal */}
      <Modal
        visible={showLangPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLangPicker(false)}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}
          activeOpacity={1}
          onPress={() => setShowLangPicker(false)}
        >
          <View style={{
            backgroundColor: C.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 20,
            paddingBottom: insets.bottom + 20,
          }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 16 }}>
              {t('appLanguage')}
            </Text>
            {LANGUAGES.map((lang) => (
              <AnimatedPressable key={lang.code} onPress={() => handleLanguageChange(lang.code)}>
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderBottomColor: C.divider,
                }}>
                  <Text style={{ fontSize: 24 }}>{lang.flag}</Text>
                  <Text style={{ fontSize: 16, color: C.text, flex: 1 }}>{lang.label}</Text>
                  {currentLang === lang.code && <Check size={18} color={C.primary} />}
                </View>
              </AnimatedPressable>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}
