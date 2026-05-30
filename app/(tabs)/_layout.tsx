import React from 'react';
import { Tabs } from 'expo-router';
import { useColorScheme } from 'react-native';
import { Home, BookOpen, Settings } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';

export default function TabLayout() {
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.primary,
        tabBarInactiveTintColor: C.textTertiary,
        tabBarStyle: {
          backgroundColor: C.surface,
          borderTopColor: C.border,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: t('home'),
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="(library)"
        options={{
          title: t('myScripts'),
          tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} />,
        }}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            console.log('[TabPress] (library) tab pressed — resetting to index');
            e.preventDefault();
            navigation.navigate('(library)' as never, { screen: 'index' } as never);
          },
        })}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('settings'),
          tabBarIcon: ({ color, size }) => <Settings size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
