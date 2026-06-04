import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { useRouter, Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Mic } from 'lucide-react-native';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';
import { listAllTakes, listScripts } from '@/utils/scriptStore';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import AdBanner from '@/components/AdBanner';
import type { Take } from '@/utils/scriptStore';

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

export default function AllTakesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const [takes, setTakes] = useState<Take[]>([]);
  const [scriptTitles, setScriptTitles] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    console.log('[AllTakesScreen] load called, isRefresh:', isRefresh);
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [allTakes, scripts] = await Promise.all([listAllTakes(), listScripts()]);
      const titleMap = new Map<string, string>();
      for (const s of scripts) {
        titleMap.set(s.id, s.title);
      }
      setTakes(allTakes);
      setScriptTitles(titleMap);
      console.log('[AllTakesScreen] loaded', allTakes.length, 'takes,', scripts.length, 'scripts');
    } catch (err) {
      console.warn('[AllTakesScreen] load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      console.log('[AllTakesScreen] focused — loading all takes');
      load(false);
    }, [load])
  );

  const handleTakePress = useCallback((take: Take) => {
    console.log('[AllTakesScreen] take pressed -> review, takeId:', take.id, 'scriptId:', take.scriptId);
    router.push({ pathname: '/teleprompter/review/[takeId]', params: { takeId: take.id, scriptId: take.scriptId } });
  }, [router]);

  const renderItem = useCallback(({ item }: { item: Take }) => {
    const takeName = item.name ?? `${t('takeName')} ${formatRelativeDate(item.createdAt)}`;
    const scriptTitle = scriptTitles.get(item.scriptId) ?? '';
    const duration = formatDuration(item.durationMs);
    const relDate = formatRelativeDate(item.createdAt);

    return (
      <AnimatedPressable
        style={[styles.row, { backgroundColor: C.surface, borderColor: C.border }]}
        onPress={() => handleTakePress(item)}
      >
        <View style={styles.rowLeft}>
          <Text style={[styles.takeName, { color: C.text }]} numberOfLines={1}>
            {takeName}
          </Text>
          {scriptTitle.length > 0 && (
            <Text style={[styles.scriptTitle, { color: C.textSecondary }]} numberOfLines={1}>
              {scriptTitle}
            </Text>
          )}
          <View style={styles.metaRow}>
            <Text style={[styles.metaText, { color: C.textTertiary }]}>
              {duration}
            </Text>
            <Text style={[styles.metaDot, { color: C.textTertiary }]}>
              {'·'}
            </Text>
            <Text style={[styles.metaText, { color: C.textTertiary }]}>
              {relDate}
            </Text>
          </View>
        </View>
        <ChevronRight size={18} color={C.textTertiary} />
      </AnimatedPressable>
    );
  }, [C, scriptTitles, t, handleTakePress]);

  const keyExtractor = useCallback((item: Take) => item.id, []);

  const screenTitle = t('myRecordings');
  const insets = useSafeAreaInsets();

  return (
    <>
      <Stack.Screen options={{ title: screenTitle }} />
      <View style={{ flex: 1, backgroundColor: C.background }}>
        {loading ? (
          <View style={[styles.centered, { backgroundColor: C.background }]}>
            <ActivityIndicator color={C.primary} size="large" />
          </View>
        ) : takes.length === 0 ? (
          <View style={[styles.centered, { backgroundColor: C.background }]}>
            <Mic size={48} color={C.textTertiary} />
            <Text style={[styles.emptyTitle, { color: C.text }]}>
              {t('noTakesYet')}
            </Text>
            <Text style={[styles.emptyDesc, { color: C.textTertiary }]}>
              {t('noTakesYetDesc')}
            </Text>
          </View>
        ) : (
          <FlatList
            data={takes}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            style={{ backgroundColor: C.background }}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => load(true)}
                tintColor={C.primary}
              />
            }
          />
        )}
        <View style={{ paddingBottom: insets.bottom, backgroundColor: C.background, alignItems: 'center' }}>
          <AdBanner />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  emptyDesc: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 100,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLeft: {
    flex: 1,
    gap: 3,
  },
  takeName: {
    fontSize: 15,
    fontWeight: '600',
  },
  scriptTitle: {
    fontSize: 13,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
  },
  metaDot: {
    fontSize: 12,
  },
});
