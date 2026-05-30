import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Modal,
  Platform,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { saveToPromptrollAlbum } from '@/utils/mediaAlbum';
import * as Sharing from 'expo-sharing';
import {
  ArrowLeft,
  Play,
  Star,
  Trash2,
  Edit2,
  Share2,
  Download,
  Film,
  Video,
  CheckSquare,
  Square,
  Package,
  X,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';
import {
  listTakes,
  deleteTake,
  updateTake,
  setFavorite,
  getScript,
} from '@/utils/scriptStore';
import type { Take } from '@/utils/scriptStore';
import { exportScriptPackage } from '@/utils/backup';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    if (diffMins < 1) return 'agora';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return date.toLocaleDateString();
  } catch {
    return iso;
  }
}

export default function TakesGalleryScreen() {
  const { t } = useTranslation();
  const { scriptId } = useLocalSearchParams<{ scriptId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [takes, setTakes] = useState<Take[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scriptTitle, setScriptTitle] = useState('');
  const [scriptData, setScriptData] = useState<{ id: string; title: string; content: string; language?: string } | null>(null);

  // Bottom sheet state
  const [sheetTake, setSheetTake] = useState<Take | null>(null);
  const [showSheet, setShowSheet] = useState(false);

  // Rename modal state
  const [showRename, setShowRename] = useState(false);
  const [renameValue, setRenameValue] = useState('');

  // Multi-select state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportingPackage, setExportingPackage] = useState(false);

  // Delete confirm modals
  const [deleteSheetTake, setDeleteSheetTake] = useState<Take | null>(null);
  const [showDeleteSelectedConfirm, setShowDeleteSelectedConfirm] = useState(false);



  const loadData = useCallback(async (isRefresh = false) => {
    console.log('[TakesGallery] Loading takes for scriptId:', scriptId);
    if (!isRefresh) setLoading(true);
    try {
      const [fetchedTakes, script] = await Promise.all([
        listTakes(scriptId),
        getScript(scriptId),
      ]);
      console.log('[TakesGallery] Loaded', fetchedTakes.length, 'takes');
      setTakes(fetchedTakes);
      setScriptTitle(script?.title ?? '');
      if (script) {
        setScriptData({ id: script.id, title: script.title, content: script.content, language: script.language });
      }
    } catch (err) {
      console.error('[TakesGallery] Load failed:', err);
      showToast(t('error'), 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [scriptId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    console.log('[TakesGallery] Pull-to-refresh triggered');
    setRefreshing(true);
    loadData(true);
  };

  const openSheet = (take: Take) => {
    if (selectMode) {
      toggleSelect(take.id);
      return;
    }
    console.log('[TakesGallery] Long-press on take:', take.id);
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setSheetTake(take);
    setShowSheet(true);
  };

  const closeSheet = () => {
    setShowSheet(false);
    setSheetTake(null);
  };

  const handleTapTake = (take: Take) => {
    if (selectMode) {
      toggleSelect(take.id);
      return;
    }
    console.log('[TakesGallery] Tap on take:', take.id);
    router.push({ pathname: '/teleprompter/review/[takeId]', params: { takeId: take.id, scriptId } });
  };

  const handleReassist = () => {
    if (!sheetTake) return;
    console.log('[TakesGallery] Reassist take:', sheetTake.id);
    closeSheet();
    router.push({ pathname: '/teleprompter/review/[takeId]', params: { takeId: sheetTake.id, scriptId } });
  };

  const handleRenameOpen = () => {
    if (!sheetTake) return;
    console.log('[TakesGallery] Rename take pressed:', sheetTake.id);
    const currentName = sheetTake.name ?? '';
    setRenameValue(currentName);
    setShowSheet(false);
    setTimeout(() => setShowRename(true), 250);
  };

  const handleRenameConfirm = async () => {
    if (!sheetTake) return;
    const trimmed = renameValue.trim().slice(0, 80);
    console.log('[TakesGallery] Rename confirmed:', sheetTake.id, '->', trimmed);
    setShowRename(false);
    try {
      await updateTake(sheetTake.id, { name: trimmed || undefined });
      showToast(t('takeRenamed'), 'success');
      loadData(true);
    } catch (err) {
      console.error('[TakesGallery] Rename failed:', err);
      showToast(t('error'), 'error');
    }
    setSheetTake(null);
  };

  const handleToggleFavorite = async () => {
    if (!sheetTake) return;
    const newFav = !sheetTake.favorite;
    console.log('[TakesGallery] Toggle favorite:', sheetTake.id, '->', newFav);
    closeSheet();
    try {
      await setFavorite(sheetTake.id, newFav);
      showToast(newFav ? t('markFavorite') : t('unmarkFavorite'), 'success');
      loadData(true);
    } catch (err) {
      console.error('[TakesGallery] Toggle favorite failed:', err);
    }
  };

  const handleSaveToGallery = async () => {
    if (!sheetTake?.uri) return;
    if (sheetTake.savedToGallery) {
      console.log('[TakesGallery] Already saved to album, skipping');
      showToast(t('savedToGallery'), 'info');
      closeSheet();
      return;
    }
    console.log('[TakesGallery] Save to gallery:', sheetTake.id);
    closeSheet();
    try {
      const result = await saveToPromptrollAlbum(sheetTake.uri);
      if (!result.ok) {
        if (result.reason === 'PERMISSION_DENIED') {
          showToast(t('albumPermissionDenied'), 'error');
        } else {
          showToast(t('albumSaveError'), 'error');
        }
        return;
      }
      await updateTake(sheetTake.id, { savedToGallery: true });
      showToast(t('savedToGallery'), 'success');
      loadData(true);
    } catch (err) {
      console.error('[TakesGallery] Save to gallery failed:', err);
      showToast(t('albumSaveError'), 'error');
    }
  };

  const handleShare = async () => {
    if (!sheetTake?.uri) return;
    console.log('[TakesGallery] Share take pressed:', sheetTake.id);
    closeSheet();
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        showToast(t('sharingUnavailable'), 'error');
        return;
      }
      await Sharing.shareAsync(sheetTake.uri, {
        mimeType: 'video/mp4',
        UTI: 'public.mpeg-4',
        dialogTitle: t('shareTake'),
      });
      console.log('[TakesGallery] Share sheet opened for take:', sheetTake.id);
    } catch (err) {
      console.error('[TakesGallery] Share failed:', err);
      showToast(t('error'), 'error');
    }
  };

  const handleDeleteSheet = () => {
    if (!sheetTake) return;
    const takeToDelete = sheetTake;
    console.log('[TakesGallery] Delete take pressed:', takeToDelete.id);
    closeSheet();
    setTimeout(() => {
      setDeleteSheetTake(takeToDelete);
    }, 300);
  };

  const confirmDeleteSheet = async () => {
    if (!deleteSheetTake) return;
    console.log('[TakesGallery] Delete confirmed:', deleteSheetTake.id);
    setDeleteSheetTake(null);
    try {
      await deleteTake(deleteSheetTake.id);
      showToast(t('takeDeleted'), 'success');
      loadData(true);
    } catch (err) {
      console.error('[TakesGallery] Delete failed:', err);
      showToast(t('takeDeleteError'), 'error');
    }
  };

  // ─── Multi-select ────────────────────────────────────────────────────────────

  const enterSelectMode = () => {
    console.log('[TakesGallery] Entering select mode');
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setSelectMode(true);
    setSelectedIds(new Set());
  };

  const exitSelectMode = () => {
    console.log('[TakesGallery] Exiting select mode');
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      console.log('[TakesGallery] Toggle select:', id, 'selected count:', next.size);
      return next;
    });
  };

  const handleExportPackage = async () => {
    if (selectedIds.size === 0) {
      showToast(t('noTakesSelected'), 'info');
      return;
    }
    if (!scriptData) {
      showToast(t('error'), 'error');
      return;
    }
    console.log('[TakesGallery] Export package pressed, selected:', selectedIds.size);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setExportingPackage(true);
    try {
      const selectedTakes = takes.filter((t) => selectedIds.has(t.id));
      await exportScriptPackage(scriptData, selectedTakes);
      showToast(t('packageExported'), 'success');
      exitSelectMode();
    } catch (err: any) {
      console.error('[TakesGallery] Export package failed:', err);
      if (err?.message === 'PACKAGE_TOO_LARGE') {
        showToast(t('packageTooLarge'), 'error');
      } else if (err?.message === 'NO_TAKES') {
        showToast(t('noTakesSelected'), 'info');
      } else if (err?.message?.includes('Sharing unavailable')) {
        showToast(t('sharingUnavailable'), 'error');
      } else {
        showToast(t('error'), 'error');
      }
    } finally {
      setExportingPackage(false);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    console.log('[TakesGallery] Delete selected pressed, count:', selectedIds.size);
    setShowDeleteSelectedConfirm(true);
  };

  const confirmDeleteSelected = async () => {
    const count = selectedIds.size;
    console.log('[TakesGallery] Delete selected confirmed, count:', count);
    setShowDeleteSelectedConfirm(false);
    const ids = Array.from(selectedIds);
    let failed = 0;
    for (const id of ids) {
      try {
        await deleteTake(id);
      } catch (err) {
        console.error('[TakesGallery] Delete failed for:', id, err);
        failed++;
      }
    }
    if (failed > 0) {
      showToast(t('takeDeleteError'), 'error');
    } else {
      showToast(t('takeDeleted'), 'success');
    }
    exitSelectMode();
    loadData(true);
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  const renderTake = ({ item, index }: { item: Take; index: number }) => {
    const takeLabel = item.name ?? `${t('takeName')} ${index + 1}`;
    const durationLabel = formatDuration(item.durationMs);
    const dateLabel = formatRelativeDate(item.createdAt);
    const isSelected = selectedIds.has(item.id);

    return (
      <AnimatedPressable
        onPress={() => handleTapTake(item)}
        onLongPress={() => openSheet(item)}
      >
        <View style={[
          styles.takeCard,
          { backgroundColor: C.surface, borderColor: isSelected ? C.primary : C.border },
          isSelected && { borderWidth: 2 },
        ]}>
          {/* Thumbnail / placeholder */}
          <View style={[styles.thumbnail, { backgroundColor: '#1a1030' }]}>
            <Film size={28} color="#d946ef" />
            {!selectMode && (
              <View style={styles.playOverlay}>
                <Play size={16} color="#fff" fill="#fff" />
              </View>
            )}
            {selectMode && (
              <View style={[styles.playOverlay, { backgroundColor: isSelected ? C.primary : 'rgba(0,0,0,0.5)' }]}>
                {isSelected
                  ? <CheckSquare size={16} color="#fff" />
                  : <Square size={16} color="#fff" />
                }
              </View>
            )}
          </View>

          {/* Info */}
          <View style={{ flex: 1, paddingLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: C.text, flex: 1 }} numberOfLines={1}>
                {takeLabel}
              </Text>
              {item.favorite && <Star size={14} color="#f59e0b" fill="#f59e0b" />}
            </View>
            <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
              {durationLabel}
            </Text>
            <Text style={{ fontSize: 11, color: C.textTertiary, marginTop: 2 }}>
              {dateLabel}
            </Text>
          </View>

          {/* More button (hidden in select mode) */}
          {!selectMode && (
            <TouchableOpacity
              onPress={() => openSheet(item)}
              style={{ padding: 8 }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View style={styles.moreBtn}>
                <Text style={{ color: C.textTertiary, fontSize: 18, lineHeight: 18 }}>{'⋯'}</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
      </AnimatedPressable>
    );
  };

  const headerTitle = scriptTitle
    ? `${t('takesGalleryTitle')} — ${scriptTitle}`
    : t('takesGalleryTitle');

  const selectedCount = selectedIds.size;

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <LinearGradient
        colors={[C.gradientStart, C.gradientMid]}
        style={[styles.header, { paddingTop: insets.top + 8 }]}
      >
        <AnimatedPressable onPress={() => {
          if (selectMode) {
            exitSelectMode();
          } else {
            console.log('[TakesGallery] Back button pressed');
            router.back();
          }
        }}>
          <View style={styles.iconBtn}>
            {selectMode ? <X size={20} color="#fff" /> : <ArrowLeft size={20} color="#fff" />}
          </View>
        </AnimatedPressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {selectMode ? (selectedCount > 0 ? `${selectedCount} ${t('selectMultiple').toLowerCase()}` : t('selectMultiple')) : headerTitle}
        </Text>
        {!selectMode ? (
          <AnimatedPressable onPress={enterSelectMode}>
            <View style={styles.iconBtn}>
              <CheckSquare size={20} color="#fff" />
            </View>
          </AnimatedPressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </LinearGradient>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator color={C.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={takes}
          keyExtractor={(item) => item.id}
          renderItem={renderTake}
          contentContainerStyle={{
            paddingTop: 16,
            paddingBottom: insets.bottom + (selectMode ? 100 : 32),
            paddingHorizontal: 16,
            flexGrow: 1,
          }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={C.primary} />
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 }}>
              <View style={[styles.emptyIcon, { backgroundColor: C.primaryMuted }]}>
                <Film size={36} color={C.primary} />
              </View>
              <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginBottom: 8, textAlign: 'center' }}>
                {t('noTakesYet')}
              </Text>
              <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: 'center', lineHeight: 20 }}>
                {t('noTakesYetDesc')}
              </Text>
            </View>
          }
        />
      )}

      {/* FAB — new take (hidden in select mode) */}
      {!selectMode && (
        <AnimatedPressable
          onPress={() => {
            console.log('[TakesGallery] FAB new take pressed, scriptId:', scriptId);
            router.push({ pathname: '/teleprompter/[id]', params: { id: scriptId } });
          }}
          style={{
            position: 'absolute',
            bottom: insets.bottom + 24,
            right: 20,
            zIndex: 50,
          }}
        >
          <LinearGradient
            colors={['#d946ef', '#ec4899']}
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              justifyContent: 'center',
              alignItems: 'center',
              shadowColor: '#d946ef',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.5,
              shadowRadius: 12,
              elevation: 8,
            }}
          >
            <Video size={24} color="#fff" />
          </LinearGradient>
        </AnimatedPressable>
      )}

      {/* Multi-select action bar */}
      {selectMode && (
        <View style={[styles.selectionBar, { backgroundColor: C.surface, paddingBottom: insets.bottom + 12 }]}>
          <AnimatedPressable
            onPress={handleExportPackage}
            style={{ flex: 1, opacity: selectedCount === 0 || exportingPackage ? 0.5 : 1 }}
          >
            <LinearGradient
              colors={['#d946ef', '#ec4899']}
              style={styles.selectionBarBtn}
            >
              {exportingPackage
                ? <ActivityIndicator size="small" color="#fff" />
                : <Package size={18} color="#fff" />
              }
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                {exportingPackage ? t('exportingPackage') : t('exportPackage')}
              </Text>
            </LinearGradient>
          </AnimatedPressable>

          <AnimatedPressable
            onPress={handleDeleteSelected}
            style={{ flex: 1, opacity: selectedCount === 0 ? 0.5 : 1 }}
          >
            <View style={[styles.selectionBarBtn, { backgroundColor: C.dangerMuted, borderWidth: 1, borderColor: C.danger }]}>
              <Trash2 size={18} color={C.danger} />
              <Text style={{ color: C.danger, fontWeight: '700', fontSize: 13 }}>
                {t('deleteSelected')}
              </Text>
            </View>
          </AnimatedPressable>
        </View>
      )}

      {/* Bottom sheet */}
      <Modal
        visible={showSheet}
        transparent
        animationType="slide"
        onRequestClose={closeSheet}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}
          activeOpacity={1}
          onPress={closeSheet}
        >
          <View style={[styles.sheet, { backgroundColor: C.surface, paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.sheetHandle} />
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 4, paddingHorizontal: 20 }} numberOfLines={1}>
              {sheetTake?.name ?? `${t('takeName')}`}
            </Text>
            <Text style={{ fontSize: 12, color: C.textTertiary, marginBottom: 16, paddingHorizontal: 20 }}>
              {sheetTake ? formatDuration(sheetTake.durationMs) : ''}
            </Text>

            <SheetAction icon={<Play size={20} color={C.primary} />} label={t('reassist')} onPress={handleReassist} C={C} />
            <SheetAction icon={<Edit2 size={20} color={C.primary} />} label={t('renameTake')} onPress={handleRenameOpen} C={C} />
            <SheetAction
              icon={<Star size={20} color={sheetTake?.favorite ? '#f59e0b' : C.primary} fill={sheetTake?.favorite ? '#f59e0b' : 'none'} />}
              label={sheetTake?.favorite ? t('unmarkFavorite') : t('markFavorite')}
              onPress={handleToggleFavorite}
              C={C}
            />
            <SheetAction icon={<Download size={20} color={C.primary} />} label={t('saveToGallery')} onPress={handleSaveToGallery} C={C} />
            <SheetAction icon={<Share2 size={20} color={C.primary} />} label={t('shareTake')} onPress={handleShare} C={C} />
            <SheetAction icon={<Trash2 size={20} color={C.danger} />} label={t('deleteTake')} onPress={handleDeleteSheet} C={C} danger />
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Delete Sheet Take Confirm Modal */}
      <Modal
        visible={!!deleteSheetTake}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteSheetTake(null)}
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
              {t('deleteTakeConfirm')}
            </Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginBottom: 24, lineHeight: 20 }}>
              {t('deleteTakeConfirmDesc')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setDeleteSheetTake(null)} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: C.border,
                }}>
                  <Text style={{ color: C.text, fontWeight: '700' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={confirmDeleteSheet} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.danger,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('deleteTake')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete Selected Confirm Modal */}
      <Modal
        visible={showDeleteSelectedConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteSelectedConfirm(false)}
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
              {t('deleteSelected')}
            </Text>
            <Text style={{ fontSize: 14, color: C.textSecondary, marginBottom: 24, lineHeight: 20 }}>
              {t('deleteSelectedConfirm', { count: selectedIds.size })}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowDeleteSelectedConfirm(false)} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: C.border,
                }}>
                  <Text style={{ color: C.text, fontWeight: '700' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={confirmDeleteSelected} style={{ flex: 1 }}>
                <View style={{
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: C.danger,
                }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('deleteSelected')}</Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Rename modal */}
      <Modal
        visible={showRename}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRename(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 }}>
          <View style={[styles.renameModal, { backgroundColor: C.surface, borderColor: C.border }]}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text, marginBottom: 16 }}>
              {t('renameTake')}
            </Text>
            <TextInput
              style={[styles.renameInput, { backgroundColor: C.surfaceSecondary, color: C.text, borderColor: C.border }]}
              value={renameValue}
              onChangeText={(v) => setRenameValue(v.slice(0, 80))}
              placeholder={t('takeName')}
              placeholderTextColor={C.textTertiary}
              autoFocus
              returnKeyType="done"
              maxLength={80}
              onSubmitEditing={handleRenameConfirm}
            />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AnimatedPressable onPress={() => setShowRename(false)} style={{ flex: 1 }}>
                <View style={[styles.cancelBtn, { backgroundColor: C.surfaceSecondary, borderColor: C.border }]}>
                  <Text style={{ color: C.textSecondary, fontWeight: '600' }}>{t('cancel')}</Text>
                </View>
              </AnimatedPressable>
              <AnimatedPressable onPress={handleRenameConfirm} style={{ flex: 1 }}>
                <LinearGradient
                  colors={['#d946ef', '#ec4899']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.saveBtn}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>{t('save')}</Text>
                </LinearGradient>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SheetAction({
  icon,
  label,
  onPress,
  C,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  C: typeof LIGHT_COLORS;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.divider }}>
        {icon}
        <Text style={{ fontSize: 16, color: danger ? C.danger : C.text, fontWeight: '500' }}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
  },
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  takeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
  },
  thumbnail: {
    width: 64,
    height: 64,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  playOverlay: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.4)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  renameModal: {
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
  },
  renameInput: {
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    borderWidth: 1,
    marginBottom: 20,
  },
  cancelBtn: {
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  saveBtn: {
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.2)',
  },
  selectionBarBtn: {
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
