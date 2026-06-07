import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
  useColorScheme,
  Modal,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Upload,
  Clipboard,
  PauseCircle,
  Bold,
  Play,
  Check,
  Globe,
  Share2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ClipboardLib from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import { getScript, createScript, updateScript } from '@/utils/scriptStore';
import { Script, TeleprompterSettings } from '@/types/script';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import { exportScriptAsTxt, exportScriptAsPromptroll } from '@/utils/backup';

const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English', flag: '🇺🇸' },
  { code: 'pt', label: 'Português', flag: '🇧🇷' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
];

function SaveIndicator({ saveState, onRetry, t }: {
  saveState: 'idle' | 'saving' | 'saved';
  onRetry: () => void;
  t: (key: string) => string;
}) {
  if (saveState === 'saving') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <ActivityIndicator size="small" color="rgba(255,255,255,0.7)" />
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{t('saving')}</Text>
      </View>
    );
  }
  if (saveState === 'saved') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Check size={14} color="rgba(255,255,255,0.7)" />
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{t('saved')}</Text>
      </View>
    );
  }
  return null;
}

export default function EditorScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [language, setLanguage] = useState<string | undefined>(undefined);
  const [settings, setSettings] = useState<TeleprompterSettings>({});
  const [scriptId, setScriptId] = useState<string | undefined>(id);
  const [loading, setLoading] = useState(!!id);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showExportSheet, setShowExportSheet] = useState(false);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSaving = useRef(false);
  const latestContent = useRef(content);
  const latestTitle = useRef(title);
  const latestLanguage = useRef(language);
  const latestSettings = useRef(settings);

  useEffect(() => { latestContent.current = content; }, [content]);
  useEffect(() => { latestTitle.current = title; }, [title]);
  useEffect(() => { latestLanguage.current = language; }, [language]);
  useEffect(() => { latestSettings.current = settings; }, [settings]);

  // Load existing script
  useEffect(() => {
    let active = true;

    if (id) {
      console.log('[Editor] Loading script:', id);
      setLoading(true);
      loadScript(id, () => active);
    } else {
      // Explicit reset for "new script" — the editor instance is reused by Expo Router,
      // so without this the previous script's state would remain.
      console.log('[Editor] No id param — resetting editor to empty state');
      setTitle('');
      setContent('');
      setLanguage(undefined);
      setSettings({});
      setScriptId(undefined);
      setLoading(false);
    }

    return () => { active = false; };
  }, [id]);

  // Guard against Expo Router param merge: when the user taps "Novo Script" while
  // /editor is already in the stack with a previous id, params are merged and the
  // useEffect([id]) above does not refire. This focus-effect catches that case.
  useFocusEffect(
    useCallback(() => {
      if (!id) {
        console.log('[Editor] useFocusEffect — no id, resetting to empty state');
        setTitle('');
        setContent('');
        setLanguage(undefined);
        setSettings({});
        setScriptId(undefined);
        setLoading(false);
      }
    }, [id])
  );

  const loadScript = async (scriptIdToLoad: string, isActive?: () => boolean) => {
    try {
      console.log('[Editor] Loading script from local storage:', scriptIdToLoad);
      const script = await getScript(scriptIdToLoad);
      if (isActive && !isActive()) {
        console.log('[Editor] loadScript result discarded — effect torn down for', scriptIdToLoad);
        return;
      }
      if (!script) {
        console.warn('[Editor] Script not found:', scriptIdToLoad);
        showToast(t('saveError'), 'error');
        router.back();
        return;
      }
      console.log('[Editor] Script loaded:', script.id);
      setTitle(script.title);
      setContent(script.content);
      setLanguage(script.language);
      setSettings(script.settings || {});
      setScriptId(script.id);
    } catch (err: any) {
      if (isActive && !isActive()) return;
      console.error('[Editor] Failed to load script:', err);
      showToast(t('saveError'), 'error');
    } finally {
      if (!isActive || isActive()) {
        setLoading(false);
      }
    }
  };

  const saveScript = useCallback(async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    setSaveState('saving');

    const payload = {
      title: latestTitle.current || t('untitledScript'),
      content: latestContent.current,
      language: latestLanguage.current,
      settings: latestSettings.current,
    };

    try {
      if (scriptId) {
        console.log('[Editor] Auto-saving script (updateScript):', scriptId);
        await updateScript(scriptId, payload);
        console.log('[Editor] Script saved:', scriptId);
      } else {
        console.log('[Editor] Creating new script (createScript)');
        const script = await createScript(payload);
        console.log('[Editor] Script created:', script.id);
        setScriptId(script.id);
      }
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2000);
    } catch (err: any) {
      console.error('[Editor] Save failed:', err);
      setSaveState('idle');
      showToast('Não foi possível salvar', 'error');
    } finally {
      isSaving.current = false;
    }
  }, [scriptId]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveScript, 3000);
  }, [saveScript]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    scheduleSave();
  };

  const handleContentChange = (val: string) => {
    setContent(val);
    scheduleSave();
  };

  const handleBlur = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveScript();
  };

  const handleImport = async () => {
    console.log('[Editor] Import file button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
      });

      if (result.canceled) {
        console.log('[Editor] Import cancelled');
        return;
      }

      const file = result.assets[0];
      console.log('[Editor] File selected:', file.name, file.mimeType);

      if (file.mimeType === 'text/plain' || file.name.endsWith('.txt')) {
        const text = await FileSystem.readAsStringAsync(file.uri, { encoding: 'utf8' as any });
        console.log('[Editor] TXT file read, length:', text.length);
        setContent((prev) => prev ? prev + '\n\n' + text : text);
        scheduleSave();
        showToast('File imported successfully', 'success');
      } else if (file.name.endsWith('.pdf') || file.name.endsWith('.docx')) {
        showToast(t('importBeta'), 'info');
        console.log('[Editor] PDF/DOCX import attempted - showing beta message');
      } else {
        showToast(t('importError'), 'error');
      }
    } catch (err: any) {
      console.error('[Editor] Import failed:', err);
      showToast(t('importError'), 'error');
    }
  };

  const handlePaste = async () => {
    console.log('[Editor] Paste button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const text = await ClipboardLib.getStringAsync();
      if (text) {
        console.log('[Editor] Pasted text length:', text.length);
        setContent((prev) => prev ? prev + '\n\n' + text : text);
        scheduleSave();
        showToast(t('pasteSuccess'), 'success');
      } else {
        showToast(t('pasteEmpty'), 'info');
      }
    } catch (err: any) {
      console.error('[Editor] Paste failed:', err);
    }
  };

  const handleInsertPause = () => {
    console.log('[Editor] Insert pause marker pressed');
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setContent((prev) => prev + ' [[pause]] ');
    scheduleSave();
  };

  const handleInsertEmphasis = () => {
    console.log('[Editor] Insert emphasis marker pressed');
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setContent((prev) => prev + '**emphasis**');
    scheduleSave();
  };

  const handleStartTeleprompter = async () => {
    console.log('[Editor] Start teleprompter button pressed, scriptId:', scriptId);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // Validate there is content to play
    if (!latestContent.current.trim()) {
      showToast(t('saveError'), 'error');
      return;
    }

    // Kick off a save in the background but do NOT block on it
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveScript().catch(() => {});

    // Navigate immediately, passing in-memory content so playback works even
    // if the network save is slow or fails.
    router.push({
      pathname: '/teleprompter/[id]',
      params: {
        id: scriptId || 'unsaved',
        title: latestTitle.current || t('untitledScript'),
        content: latestContent.current,
        language: latestLanguage.current || 'en',
      },
    });
  };

  const handleExport = async () => {
    console.log('[Editor] Export button pressed, title:', title);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Save first so exported content matches what's stored
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await saveScript();
    setShowExportSheet(true);
  };

  const doExportTxt = async () => {
    console.log('[Editor] Export as TXT selected');
    setShowExportSheet(false);
    try {
      await exportScriptAsTxt({
        title: latestTitle.current || t('untitledScript'),
        content: latestContent.current,
      });
      showToast(t('backup.exportSuccess'), 'success');
    } catch (err: any) {
      console.error('[Editor] Export TXT failed:', err);
      if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.errorExportFailed'), 'error');
      }
    }
  };

  const doExportPromptroll = async () => {
    console.log('[Editor] Export as .promptroll selected');
    setShowExportSheet(false);
    try {
      await exportScriptAsPromptroll({
        title: latestTitle.current || t('untitledScript'),
        content: latestContent.current,
        language: latestLanguage.current,
      });
      showToast(t('backup.exportSuccess'), 'success');
    } catch (err: any) {
      console.error('[Editor] Export .promptroll failed:', err);
      if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.errorExportFailed'), 'error');
      }
    }
  };

  const selectedLang = LANGUAGE_OPTIONS.find((l) => l.code === language);

  const handleRetry = useCallback(() => {
    saveScript();
  }, [saveScript]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.background }}>
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      {/* Header */}
      <LinearGradient
        colors={[C.gradientStart, C.gradientMid]}
        style={{
          paddingTop: insets.top + 8,
          paddingBottom: 12,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <AnimatedPressable onPress={() => {
          console.log('[Editor] Exit button pressed — opening confirm modal');
          setShowExitConfirm(true);
        }}>
          <View style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            backgroundColor: 'rgba(255,255,255,0.15)',
            justifyContent: 'center',
            alignItems: 'center',
          }}>
            <ArrowLeft size={20} color="#fff" />
          </View>
        </AnimatedPressable>

        <View style={{ flex: 1 }}>
          <TextInput
            style={{
              fontSize: 17,
              fontWeight: '700',
              color: '#fff',
              padding: 0,
            }}
            value={title}
            onChangeText={handleTitleChange}
            onBlur={handleBlur}
            placeholder={t('titlePlaceholder')}
            placeholderTextColor="rgba(255,255,255,0.4)"
            returnKeyType="done"
          />
        </View>

        <SaveIndicator saveState={saveState} onRetry={handleRetry} t={t} />

        {/* Export button */}
        <AnimatedPressable onPress={handleExport}>
          <View style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: 'rgba(255,255,255,0.15)',
            justifyContent: 'center',
            alignItems: 'center',
          }}>
            <Share2 size={16} color="rgba(255,255,255,0.9)" />
          </View>
        </AnimatedPressable>

        <AnimatedPressable onPress={() => {
          console.log('[Editor] Language picker opened');
          setShowLangPicker(true);
        }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: 'rgba(255,255,255,0.15)',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}>
            <Globe size={14} color="rgba(255,255,255,0.8)" />
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>
              {selectedLang ? selectedLang.flag : '🌐'}
            </Text>
          </View>
        </AnimatedPressable>
      </LinearGradient>

      {/* Toolbar */}
      <View style={{
        flexDirection: 'row',
        backgroundColor: C.surface,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        paddingHorizontal: 8,
        paddingVertical: 8,
        gap: 4,
      }}>
        <AnimatedPressable onPress={handleImport} style={{ flex: 1 }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: C.primaryMuted,
          }}>
            <Upload size={14} color={C.primary} />
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '600' }}>{t('importFile')}</Text>
          </View>
        </AnimatedPressable>

        <AnimatedPressable onPress={handlePaste} style={{ flex: 1 }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: C.primaryMuted,
          }}>
            <Clipboard size={14} color={C.primary} />
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '600' }}>{t('paste')}</Text>
          </View>
        </AnimatedPressable>

        <AnimatedPressable onPress={handleInsertPause} style={{ flex: 1 }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: C.primaryMuted,
          }}>
            <PauseCircle size={14} color={C.primary} />
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '600' }}>Pause</Text>
          </View>
        </AnimatedPressable>

        <AnimatedPressable onPress={handleInsertEmphasis} style={{ flex: 1 }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: C.primaryMuted,
          }}>
            <Bold size={14} color={C.primary} />
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '600' }}>Bold</Text>
          </View>
        </AnimatedPressable>
      </View>

      {/* Content */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TextInput
            style={{
              fontSize: 16,
              color: C.text,
              lineHeight: 26,
              fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
              minHeight: 400,
              textAlignVertical: 'top',
            }}
            value={content}
            onChangeText={handleContentChange}
            onBlur={handleBlur}
            placeholder={t('bodyPlaceholder')}
            placeholderTextColor={C.textTertiary}
            multiline
            scrollEnabled={false}
          />
        </ScrollView>

        {/* Start Teleprompter Button */}
        <View style={{
          position: 'absolute',
          bottom: insets.bottom + 16,
          right: 20,
          left: 20,
        }}>
          <AnimatedPressable onPress={handleStartTeleprompter}>
            <LinearGradient
              colors={['#d946ef', '#ec4899']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{
                height: 56,
                borderRadius: 16,
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 10,
                boxShadow: '0 4px 20px rgba(217, 70, 239, 0.4)',
              }}
            >
              <Play size={20} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>
                {t('startTeleprompter')}
              </Text>
            </LinearGradient>
          </AnimatedPressable>
        </View>
      </KeyboardAvoidingView>

      {/* Export Sheet Modal */}
      <Modal
        visible={showExportSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowExportSheet(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 }}>
          <View style={{
            backgroundColor: C.surface,
            borderRadius: 20,
            padding: 24,
            borderWidth: 1,
            borderColor: C.border,
          }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginBottom: 20 }}>
              {t('backup.exportTitle')}
            </Text>
            <View style={{ gap: 12 }}>
              <AnimatedPressable onPress={doExportTxt}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.primary,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('backup.exportAsTxt')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={doExportPromptroll}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.primary,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('backup.exportAsPromptroll')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={() => setShowExportSheet(false)}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: C.border,
                }}>
                  <Text style={{ color: C.textSecondary, fontWeight: '600' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Exit Confirm Modal */}
      <Modal
        visible={showExitConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowExitConfirm(false)}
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
              {t('exitConfirmTitle')}
            </Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginBottom: 24, lineHeight: 20 }}>
              {t('exitConfirmDesc')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowExitConfirm(false)} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: C.border,
                }}>
                  <Text style={{ color: C.textSecondary, fontWeight: '600' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={() => {
                  console.log('[Editor] Exit confirmed — leaving editor');
                  setShowExitConfirm(false);
                  if (saveTimer.current) clearTimeout(saveTimer.current);
                  saveScript();
                  router.back();
                }}
                style={{ flex: 1 }}
              >
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.danger,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('exit')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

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
              {t('language')}
            </Text>
            {LANGUAGE_OPTIONS.map((lang) => (
              <AnimatedPressable
                key={lang.code}
                onPress={() => {
                  console.log('[Editor] Language selected:', lang.code);
                  setLanguage(lang.code);
                  setShowLangPicker(false);
                  scheduleSave();
                }}
              >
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
                  {language === lang.code && <Check size={18} color={C.primary} />}
                </View>
              </AnimatedPressable>
            ))}
            <AnimatedPressable onPress={() => {
              setLanguage(undefined);
              setShowLangPicker(false);
              scheduleSave();
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
                <Text style={{ fontSize: 24 }}>🌐</Text>
                <Text style={{ fontSize: 16, color: C.text, flex: 1 }}>None</Text>
                {!language && <Check size={18} color={C.primary} />}
              </View>
            </AnimatedPressable>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}
