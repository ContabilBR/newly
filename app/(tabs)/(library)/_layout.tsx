import React from 'react';
import { Stack } from 'expo-router';
import { useColorScheme } from 'react-native';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';

export default function LibraryLayout() {
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: C.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="editor" />
    </Stack>
  );
}
