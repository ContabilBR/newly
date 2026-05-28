import React from 'react';
import { View, Text } from 'react-native';
import Slider from '@react-native-community/slider';

interface SettingsSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onValueChange: (v: number) => void;
}

export function SettingsSlider({ label, value, min, max, step, onValueChange }: SettingsSliderProps) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginBottom: 8 }}>{label}</Text>
      <Slider
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        minimumTrackTintColor="#d946ef"
        maximumTrackTintColor="rgba(255,255,255,0.2)"
        thumbTintColor="#d946ef"
        onValueChange={onValueChange}
      />
    </View>
  );
}
