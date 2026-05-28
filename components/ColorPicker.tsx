import React from 'react';
import { View, Text } from 'react-native';
import { AnimatedPressable } from '@/components/AnimatedPressable';

interface ColorPickerProps {
  label: string;
  colors: string[];
  selected: string;
  onSelect: (c: string) => void;
}

export function ColorPicker({ label, colors, selected, onSelect }: ColorPickerProps) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 10 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {colors.map((c) => (
          <AnimatedPressable key={c} onPress={() => onSelect(c)}>
            <View style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: c,
              borderWidth: selected === c ? 3 : 1,
              borderColor: selected === c ? '#d946ef' : 'rgba(255,255,255,0.3)',
            }} />
          </AnimatedPressable>
        ))}
      </View>
    </View>
  );
}
