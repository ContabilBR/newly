import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  Modal,
  Animated,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  LayoutAnimation,
  Platform,
  useColorScheme,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Plus,
  MoreVertical,
  Edit2,
  Copy,
  Trash2,
  BookOpen,
  FileText,
  Download,
  Share2,
  Film,
  Package,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import { listScripts, createScript, updateScript, deleteScript, duplicateScript, countTakes } from '@/utils/scriptStore';
import { Script } from '@/types/script';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import {
  parseImportFile,
  exportScriptAsTxt,
  exportScriptAsPromptroll,
} from '@/utils/backup';

const LANGUAGE_FLAGS: Record<string, string> = {
  en: '🇺🇸',
  pt: '🇧🇷',
  es: '🇪🇸',
};

function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function SkeletonItem() {
  const opacity = useRef(new Animated.Value(0.3)).current;
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 800, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(opacity, { toValue: 0.3, duration: 800, useNativeDriver: Platform.OS !== 'web' }),
      ])
    ).start();
  }, []);

  return (
    <View style={{
      backgroundColor: C.surface,
      borderRadius: 16,
      padding: 16,
      marginHorizontal: 16,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: C.border,
    }}>
      <Animated.View style={{ opacity }}>
        <View style={{ height: 16, width: '60%', backgroundColor: C.surfaceSecondary, borderRadius: 8, marginBottom: 8 }} />
        <View style={{ height: 12, width: '40%', backgroundColor: C.surfaceSecondary, borderRadius: 6 }} />
      </Animated.View>
    </View>
  );
}

function AnimatedListItem({ index, children }: { index: number; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 350, delay: index * 50, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(translateY, { toValue: 0, duration: 350, delay: index * 50, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, []);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}

export default function LibraryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [scripts, setScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [menuScript, setMenuScript] = useState<Script | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showRename, setShowRename] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportSheetScript, setExportSheetScript] = useState<Script | null>(null);
  const [takesCountMap, setTakesCountMap] = useState<Record<string, number>>({});

  const filteredScripts = search.trim()
    ? scripts.filter((s) => s.title.toLowerCase().includes(search.toLowerCase()))
    : scripts;

  const fetchScripts = useCallback(async (isRefresh = false) => {
    console.log('[Library] Fetching scripts from local storage');
    if (!isRefresh) setLoading(true);
    try {
      const scripts = await listScripts();
      console.log('[Library] Scripts loaded:', scripts.length);
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setScripts(scripts);
      // Load takes counts in parallel (native only)
      if (Platform.OS !== 'web' && scripts.length > 0) {
        const counts = await Promise.all(scripts.map((s) => countTakes(s.id)));
        const map: Record<string, number> = {};
        scripts.forEach((s, i) => { map[s.id] = counts[i]; });
        setTakesCountMap(map);
      }
    } catch (err: any) {
      console.error('[Library] Failed to load scripts:', err?.message || err);
      showToast(t('syncError'), 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchScripts();
    }, [fetchScripts])
  );

  const handleRefresh = () => {
    console.log('[Library] Pull-to-refresh triggered');
    setRefreshing(true);
    fetchScripts(true);
  };

  const handleNewScript = () => {
    console.log('[Library] New script button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/(tabs)/(library)/editor');
  };

  const handleScriptPress = (script: Script) => {
    console.log('[Library] Script pressed:', script.id, script.title);
    router.push({ pathname: '/(tabs)/(library)/editor', params: { id: script.id } });
  };

  const openMenu = (script: Script) => {
    console.log('[Library] Script menu opened:', script.id);
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setMenuScript(script);
    setShowMenu(true);
  };

  const handleRename = () => {
    setShowMenu(false);
    setRenameValue(menuScript?.title || '');
    setTimeout(() => setShowRename(true), 200);
  };

  const handleDuplicate = async () => {
    if (!menuScript) return;
    console.log('[Library] Duplicate script pressed:', menuScript.id);
    setShowMenu(false);
    setActionLoading(true);
    try {
      const script = await duplicateScript(menuScript.id);
      if (!script) throw new Error('Duplicate returned null');
      console.log('[Library] Script duplicated:', script.id);
      const updated = await listScripts();
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setScripts(updated);
      showToast('Script duplicated', 'success');
    } catch (err: any) {
      console.error('[Library] Duplicate failed:', err);
      showToast(t('duplicateError'), 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteConfirm = () => {
    setShowMenu(false);
    setTimeout(() => setShowDelete(true), 200);
  };

  const handleDelete = async () => {
    if (!menuScript) return;
    console.log('[Library] Delete script confirmed:', menuScript.id);
    setShowDelete(false);
    setActionLoading(true);
    try {
      await deleteScript(menuScript.id);
      console.log('[Library] Script deleted:', menuScript.id);
      const updated = await listScripts();
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setScripts(updated);
      showToast('Script deleted', 'success');
    } catch (err: any) {
      console.error('[Library] Delete failed:', err);
      showToast(t('deleteError'), 'error');
    } finally {
      setActionLoading(false);
      setMenuScript(null);
    }
  };

  const handleRenameConfirm = async () => {
    if (!menuScript || !renameValue.trim()) return;
    console.log('[Library] Rename script confirmed:', menuScript.id, '->', renameValue);
    setShowRename(false);
    setActionLoading(true);
    try {
      const updated = await updateScript(menuScript.id, { title: renameValue.trim() });
      if (!updated) throw new Error('Update returned null');
      console.log('[Library] Script renamed:', updated.id);
      const all = await listScripts();
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setScripts(all);
      showToast('Script renamed', 'success');
    } catch (err: any) {
      console.error('[Library] Rename failed:', err);
      showToast(t('renameError'), 'error');
    } finally {
      setActionLoading(false);
      setMenuScript(null);
    }
  };

  const handleImport = async () => {
    console.log('[Library] Import button pressed');
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/json', '*/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled) {
        console.log('[Library] Import cancelled by user');
        return;
      }

      const file = result.assets[0];
      console.log('[Library] Import file selected:', file.name, file.mimeType);
      setImporting(true);

      const parsed = await parseImportFile(file.uri, false, file.name);
      console.log('[Library] Parsed import file, scripts:', parsed.scripts.length);

      const created: Script[] = [];
      for (const s of parsed.scripts) {
        console.log('[Library] Creating imported script via scriptStore:', s.title);
        const script = await createScript({
          title: s.title,
          content: s.content,
          language: s.language,
        });
        created.push(script);
      }

      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setScripts((prev) => [...created, ...prev]);
      const successMsg = t('backup.importSuccess', { count: created.length });
      showToast(successMsg, 'success');
      console.log('[Library] Import complete, created', created.length, 'scripts');
    } catch (err: any) {
      console.error('[Library] Import failed:', err);
      if (err && typeof err === 'object' && 'code' in err) {
        const code = err.code as string;
        if (code === 'FILE_UNAVAILABLE') {
          showToast(t('backup.errorFileUnavailable'), 'error');
        } else if (code === 'EMPTY') {
          showToast(t('backup.errorEmpty'), 'error');
        } else if (code === 'CORRUPTED') {
          showToast(t('backup.errorCorrupted'), 'error');
        } else {
          showToast(t('backup.errorInvalid'), 'error');
        }
      } else if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.errorInvalid'), 'error');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleExportScript = (script: Script) => {
    console.log('[Library] Export script pressed:', script.id, script.title);
    setShowMenu(false);
    setTimeout(() => {
      setExportSheetScript(script);
    }, 250);
  };

  const doExportSheetTxt = async () => {
    const script = exportSheetScript;
    if (!script) return;
    console.log('[Library] Export as TXT selected for:', script.id);
    setExportSheetScript(null);
    try {
      await exportScriptAsTxt({ title: script.title, content: script.content });
      showToast(t('backup.exportSuccess'), 'success');
    } catch (err: any) {
      console.error('[Library] Export TXT failed:', err);
      if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.errorExportFailed'), 'error');
      }
    }
  };

  const doExportSheetPromptroll = async () => {
    const script = exportSheetScript;
    if (!script) return;
    console.log('[Library] Export as .promptroll selected for:', script.id);
    setExportSheetScript(null);
    try {
      await exportScriptAsPromptroll({
        title: script.title,
        content: script.content,
        language: script.language,
      });
      showToast(t('backup.exportSuccess'), 'success');
    } catch (err: any) {
      console.error('[Library] Export .promptroll failed:', err);
      if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('backup.errorShareUnavailable'), 'error');
      } else {
        showToast(t('backup.errorExportFailed'), 'error');
      }
    }
  };

  const renderScript = ({ item, index }: { item: Script; index: number }) => {
    const flag = item.language ? LANGUAGE_FLAGS[item.language] : null;
    const relDate = formatRelativeDate(item.updated_at);
    const preview = item.content.replace(/\[\[pause\]\]/g, '').replace(/\*\*(.*?)\*\*/g, '$1').trim().slice(0, 80);
    const tCount = takesCountMap[item.id] ?? 0;

    return (
      <AnimatedListItem index={index}>
        <AnimatedPressable onPress={() => handleScriptPress(item)}>
          <View style={{
            backgroundColor: C.surface,
            borderRadius: 16,
            padding: 16,
            marginHorizontal: 16,
            marginBottom: 10,
            borderWidth: 1,
            borderColor: C.border,
            flexDirection: 'row',
            alignItems: 'center',
            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
          }}>
            <View style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              backgroundColor: C.primaryMuted,
              justifyContent: 'center',
              alignItems: 'center',
              marginRight: 12,
            }}>
              <FileText size={20} color={C.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, flex: 1 }} numberOfLines={1}>
                  {item.title || t('untitledScript')}
                </Text>
                {flag && <Text style={{ fontSize: 14 }}>{flag}</Text>}
              </View>
              {!!preview && (
                <Text style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }} numberOfLines={1}>
                  {preview}
                </Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 11, color: C.textTertiary }}>
                  {t('lastUpdated')}
                  {' '}
                  {relDate}
                </Text>
                {tCount > 0 && Platform.OS !== 'web' && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Film size={10} color={C.primary} />
                    <Text style={{ fontSize: 11, color: C.primary, fontWeight: '600' }}>
                      {tCount}
                      {' '}
                      {t('takesGalleryTitle').toLowerCase()}
                    </Text>
                  </View>
                )}
              </View>
            </View>
            <AnimatedPressable
              onPress={() => openMenu(item)}
              style={{ padding: 8, marginLeft: 4 }}
            >
              <MoreVertical size={18} color={C.textTertiary} />
            </AnimatedPressable>
          </View>
        </AnimatedPressable>
      </AnimatedListItem>
    );
  };

  const EmptyState = () => (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 }}>
      <View style={{
        width: 80,
        height: 80,
        borderRadius: 24,
        backgroundColor: C.primaryMuted,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
      }}>
        <BookOpen size={36} color={C.primary} />
      </View>
      <Text style={{ fontSize: 20, fontWeight: '700', color: C.text, marginBottom: 8, textAlign: 'center' }}>
        {search ? t('noResults') : t('noScripts')}
      </Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: 'center', maxWidth: 260, marginBottom: 24, lineHeight: 20 }}>
        {search ? t('noResultsDesc') : t('noScriptsDesc')}
      </Text>
      {!search && (
        <AnimatedPressable onPress={handleNewScript}>
          <LinearGradient
            colors={['#d946ef', '#ec4899']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14 }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>
              {t('createFirstScript')}
            </Text>
          </LinearGradient>
        </AnimatedPressable>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      {/* Header */}
      <LinearGradient
        colors={[C.gradientStart, C.gradientMid]}
        style={{
          paddingTop: insets.top + 12,
          paddingBottom: 16,
          paddingHorizontal: 20,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: '#fff', letterSpacing: -0.5, flex: 1 }}>
            {t('myScripts')}
          </Text>
          {/* Import button */}
          <AnimatedPressable
            onPress={handleImport}
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: 'rgba(255,255,255,0.15)',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            {importing
              ? <ActivityIndicator size="small" color="#fff" />
              : <Download size={20} color="#fff" />
            }
          </AnimatedPressable>
        </View>
        {/* Search */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: 'rgba(255,255,255,0.12)',
          borderRadius: 12,
          paddingHorizontal: 12,
          height: 44,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.15)',
        }}>
          <Search size={16} color="rgba(255,255,255,0.6)" />
          <TextInput
            style={{ flex: 1, color: '#fff', fontSize: 14, marginLeft: 8 }}
            placeholder={t('searchScripts')}
            placeholderTextColor="rgba(255,255,255,0.4)"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
        </View>
      </LinearGradient>

      {/* List */}
      {loading ? (
        <View style={{ paddingTop: 16 }}>
          {[0, 1, 2, 3].map((i) => <SkeletonItem key={i} />)}
        </View>
      ) : (
        <FlatList
          data={filteredScripts}
          keyExtractor={(item) => item.id}
          renderItem={renderScript}
          contentContainerStyle={{
            paddingTop: 16,
            paddingBottom: insets.bottom + 100,
            flexGrow: 1,
          }}
          ListEmptyComponent={EmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={C.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* FAB */}
      <View style={{
        position: 'absolute',
        bottom: insets.bottom + 80,
        right: 20,
      }}>
        <AnimatedPressable onPress={handleNewScript}>
          <LinearGradient
            colors={['#d946ef', '#ec4899']}
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              justifyContent: 'center',
              alignItems: 'center',
              boxShadow: '0 4px 16px rgba(217, 70, 239, 0.4)',
            }}
          >
            <Plus size={24} color="#fff" />
          </LinearGradient>
        </AnimatedPressable>
      </View>

      {/* Context Menu Modal */}
      <Modal
        visible={showMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMenu(false)}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}
          activeOpacity={1}
          onPress={() => setShowMenu(false)}
        >
          <View style={{
            backgroundColor: C.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 20,
            paddingBottom: insets.bottom + 20,
          }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 4 }} numberOfLines={1}>
              {menuScript?.title || t('untitledScript')}
            </Text>
            <Text style={{ fontSize: 12, color: C.textTertiary, marginBottom: 20 }}>
              {menuScript ? formatRelativeDate(menuScript.updated_at) : ''}
            </Text>

            <AnimatedPressable onPress={handleRename}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.divider }}>
                <Edit2 size={20} color={C.primary} />
                <Text style={{ fontSize: 16, color: C.text, fontWeight: '500' }}>{t('rename')}</Text>
              </View>
            </AnimatedPressable>

            <AnimatedPressable onPress={handleDuplicate}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.divider }}>
                <Copy size={20} color={C.primary} />
                <Text style={{ fontSize: 16, color: C.text, fontWeight: '500' }}>{t('duplicate')}</Text>
              </View>
            </AnimatedPressable>

            <AnimatedPressable onPress={() => menuScript && handleExportScript(menuScript)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.divider }}>
                <Share2 size={20} color={C.primary} />
                <Text style={{ fontSize: 16, color: C.text, fontWeight: '500' }}>{t('backup.export')}</Text>
              </View>
            </AnimatedPressable>

            {Platform.OS !== 'web' && (
              <AnimatedPressable onPress={() => {
                if (!menuScript) return;
                console.log('[Library] Export script with takes pressed:', menuScript.id);
                setShowMenu(false);
                setTimeout(() => {
                  router.push({ pathname: '/teleprompter/takes/[scriptId]', params: { scriptId: menuScript.id } });
                }, 200);
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.divider }}>
                  <Package size={20} color={C.primary} />
                  <Text style={{ fontSize: 16, color: C.text, fontWeight: '500' }}>{t('exportScriptWithTakes')}</Text>
                </View>
              </AnimatedPressable>
            )}

            <AnimatedPressable onPress={handleDeleteConfirm}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 }}>
                <Trash2 size={20} color={C.danger} />
                <Text style={{ fontSize: 16, color: C.danger, fontWeight: '500' }}>{t('delete')}</Text>
              </View>
            </AnimatedPressable>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Rename Modal */}
      <Modal
        visible={showRename}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRename(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 }}>
          <View style={{
            backgroundColor: C.surface,
            borderRadius: 20,
            padding: 24,
            borderWidth: 1,
            borderColor: C.border,
          }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginBottom: 16 }}>
              {t('renameScript')}
            </Text>
            <TextInput
              style={{
                backgroundColor: C.surfaceSecondary,
                borderRadius: 12,
                padding: 14,
                fontSize: 15,
                color: C.text,
                borderWidth: 1,
                borderColor: C.border,
                marginBottom: 20,
              }}
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder={t('newTitle')}
              placeholderTextColor={C.textTertiary}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleRenameConfirm}
            />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowRename(false)} style={{ flex: 1 }}>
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
              <AnimatedPressable onPress={handleRenameConfirm} style={{ flex: 1 }}>
                <LinearGradient
                  colors={['#d946ef', '#ec4899']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('save')}</Text>
                </LinearGradient>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Export Sheet Modal */}
      <Modal
        visible={!!exportSheetScript}
        transparent
        animationType="fade"
        onRequestClose={() => setExportSheetScript(null)}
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
              <AnimatedPressable onPress={doExportSheetTxt}>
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
              <AnimatedPressable onPress={doExportSheetPromptroll}>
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
              <AnimatedPressable onPress={() => setExportSheetScript(null)}>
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

      {/* Delete Confirm Modal */}
      <Modal
        visible={showDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDelete(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 }}>
          <View style={{
            backgroundColor: C.surface,
            borderRadius: 20,
            padding: 24,
            borderWidth: 1,
            borderColor: C.border,
          }}>
            <View style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              backgroundColor: C.dangerMuted,
              justifyContent: 'center',
              alignItems: 'center',
              marginBottom: 16,
            }}>
              <Trash2 size={24} color={C.danger} />
            </View>
            <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginBottom: 8 }}>
              {t('deleteConfirm')}
            </Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginBottom: 24, lineHeight: 20 }}>
              {t('deleteConfirmDesc')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowDelete(false)} style={{ flex: 1 }}>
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
              <AnimatedPressable onPress={handleDelete} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.danger,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('delete')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
