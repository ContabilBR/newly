import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { AnimatedPressable } from '@/components/AnimatedPressable';
import { useToast } from '@/components/Toast';

export default function LoginScreen() {
  const { t } = useTranslation();
  const { user, signInWithEmail } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 500, useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    if (user) {
      console.log('[Login] User authenticated, redirecting to tabs');
      router.replace('/' as any);
    }
  }, [user]);

  const validateEmail = (val: string) => {
    if (!val) return t('invalidEmail');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return t('invalidEmail');
    return '';
  };

  const validatePassword = (val: string) => {
    if (!val) return t('passwordTooShort');
    return '';
  };

  const handleLogin = async () => {
    console.log('[Login] Login button pressed', { email });
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    setEmailError(eErr);
    setPasswordError(pErr);
    if (eErr || pErr) return;

    setLoading(true);
    if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      console.log('[Login] Attempting sign in with email:', email);
      await signInWithEmail(email, password);
      console.log('[Login] Sign in successful');
    } catch (err: any) {
      console.error('[Login] Sign in failed:', err);
      showToast(err?.message || t('loginError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    console.log('[Login] Fill demo credentials pressed');
    if (Platform.OS === 'ios') Haptics.selectionAsync();
    setEmail('demo@promptflow.app');
    setPassword('demo123456');
    setEmailError('');
    setPasswordError('');
  };

  return (
    <LinearGradient
      colors={['#1a0f30', '#2d1b4e', '#4a2580']}
      style={{ flex: 1 }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
            {/* Header */}
            <View style={{ alignItems: 'center', marginBottom: 40 }}>
              <View style={{
                width: 72,
                height: 72,
                borderRadius: 20,
                backgroundColor: 'rgba(155, 92, 255, 0.3)',
                justifyContent: 'center',
                alignItems: 'center',
                marginBottom: 16,
                borderWidth: 1,
                borderColor: 'rgba(155, 92, 255, 0.4)',
              }}>
                <Text style={{ fontSize: 36 }}>🎬</Text>
              </View>
              <Text style={{
                fontSize: 28,
                fontWeight: '800',
                color: '#fff',
                letterSpacing: -0.5,
                marginBottom: 6,
              }}>
                {t('appName')}
              </Text>
              <Text style={{ fontSize: 14, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>
                {t('appTagline')}
              </Text>
            </View>

            {/* Form Card */}
            <View style={{
              backgroundColor: 'rgba(255,255,255,0.07)',
              borderRadius: 20,
              padding: 24,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.12)',
              marginBottom: 16,
            }}>
              {/* Email */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
                  {t('email')}
                </Text>
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: 'rgba(255,255,255,0.08)',
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: emailError ? '#ef4444' : 'rgba(255,255,255,0.15)',
                  paddingHorizontal: 14,
                  height: 52,
                }}>
                  <Mail size={18} color="rgba(255,255,255,0.5)" />
                  <TextInput
                    style={{ flex: 1, color: '#fff', fontSize: 15, marginLeft: 10 }}
                    placeholder={t('emailPlaceholder')}
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    value={email}
                    onChangeText={(v) => { setEmail(v); if (emailError) setEmailError(''); }}
                    onBlur={() => setEmailError(validateEmail(email))}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="next"
                  />
                </View>
                {!!emailError && (
                  <Text style={{ color: '#f87171', fontSize: 12, marginTop: 4 }}>{emailError}</Text>
                )}
              </View>

              {/* Password */}
              <View style={{ marginBottom: 24 }}>
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
                  {t('password')}
                </Text>
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: 'rgba(255,255,255,0.08)',
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: passwordError ? '#ef4444' : 'rgba(255,255,255,0.15)',
                  paddingHorizontal: 14,
                  height: 52,
                }}>
                  <Lock size={18} color="rgba(255,255,255,0.5)" />
                  <TextInput
                    style={{ flex: 1, color: '#fff', fontSize: 15, marginLeft: 10 }}
                    placeholder={t('passwordPlaceholder')}
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    value={password}
                    onChangeText={(v) => { setPassword(v); if (passwordError) setPasswordError(''); }}
                    onBlur={() => setPasswordError(validatePassword(password))}
                    secureTextEntry={!showPassword}
                    returnKeyType="done"
                    onSubmitEditing={handleLogin}
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    {showPassword
                      ? <EyeOff size={18} color="rgba(255,255,255,0.5)" />
                      : <Eye size={18} color="rgba(255,255,255,0.5)" />
                    }
                  </TouchableOpacity>
                </View>
                {!!passwordError && (
                  <Text style={{ color: '#f87171', fontSize: 12, marginTop: 4 }}>{passwordError}</Text>
                )}
              </View>

              {/* Login Button */}
              <AnimatedPressable onPress={handleLogin} disabled={loading}>
                <LinearGradient
                  colors={['#d946ef', '#ec4899']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{
                    height: 52,
                    borderRadius: 14,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  {loading
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{t('login')}</Text>
                  }
                </LinearGradient>
              </AnimatedPressable>
            </View>

            {/* Register Link */}
            <AnimatedPressable onPress={() => {
              console.log('[Login] Navigate to register pressed');
              router.push('/register');
            }}>
              <Text style={{ color: 'rgba(255,255,255,0.7)', textAlign: 'center', fontSize: 14, paddingVertical: 8 }}>
                {t('newUser')}
              </Text>
            </AnimatedPressable>

            {/* Demo Card */}
            <View style={{
              backgroundColor: 'rgba(155, 92, 255, 0.15)',
              borderRadius: 16,
              padding: 20,
              marginTop: 16,
              borderWidth: 1,
              borderColor: 'rgba(155, 92, 255, 0.3)',
            }}>
              <Text style={{ color: '#e879f9', fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 8 }}>
                {t('demoAccount')}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, textAlign: 'center', marginBottom: 4 }}>
                {t('email')}: <Text style={{ color: '#c4b5fd' }}>demo@promptflow.app</Text>
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, textAlign: 'center', marginBottom: 16 }}>
                {t('password')}: <Text style={{ color: '#c4b5fd' }}>demo123456</Text>
              </Text>
              <AnimatedPressable onPress={fillDemo}>
                <View style={{
                  backgroundColor: 'rgba(155, 92, 255, 0.3)',
                  borderRadius: 10,
                  paddingVertical: 12,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: 'rgba(155, 92, 255, 0.5)',
                }}>
                  <Text style={{ color: '#e879f9', fontSize: 14, fontWeight: '600' }}>
                    {t('fillDemoCredentials')}
                  </Text>
                </View>
              </AnimatedPressable>
              <Text style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, textAlign: 'center', marginTop: 10 }}>
                {t('demoNote')}
              </Text>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}
