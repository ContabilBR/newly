import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import { authClient, setBearerToken, clearAuthTokens, API_URL } from "@/lib/auth";

interface User {
  id: string;
  email: string;
  name?: string;
  image?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, name?: string) => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  fetchUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function openOAuthPopup(provider: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const popupUrl = `${window.location.origin}/auth-popup?provider=${provider}`;
    const width = 500;
    const height = 600;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const popup = window.open(
      popupUrl,
      "oauth-popup",
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes`
    );

    if (!popup) {
      reject(new Error("Failed to open popup. Please allow popups."));
      return;
    }

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "oauth-success" && event.data?.token) {
        window.removeEventListener("message", handleMessage);
        clearInterval(checkClosed);
        resolve(event.data.token);
      } else if (event.data?.type === "oauth-error") {
        window.removeEventListener("message", handleMessage);
        clearInterval(checkClosed);
        reject(new Error(event.data.error || "OAuth failed"));
      }
    };

    window.addEventListener("message", handleMessage);

    const checkClosed = setInterval(() => {
      if (popup.closed) {
        clearInterval(checkClosed);
        window.removeEventListener("message", handleMessage);
        reject(new Error("Authentication cancelled"));
      }
    }, 500);
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchUser();

    const subscription = Linking.addEventListener("url", (event) => {
      console.log("Deep link received, refreshing user session");
      fetchUser();
    });

    const intervalId = setInterval(() => {
      fetchUser();
    }, 5 * 60 * 1000);

    return () => {
      subscription.remove();
      clearInterval(intervalId);
    };
  }, []);

  // Synchronously captures the JWT from the `set-auth-jwt` response header
  // before the auth call resolves, eliminating the race condition where
  // /api/scripts fires before the token lands in storage.
  const captureJwt = async (ctx: { response: Response }) => {
    const jwt = ctx.response.headers.get("set-auth-jwt");
    if (jwt) {
      console.log("[Auth] Captured JWT from response header (synchronous)");
      await setBearerToken(jwt);
    }
  };

  const fetchTokenFallback = async () => {
    try {
      // Use authClient.$fetch so the request goes through Better Auth's
      // authenticated fetcher — on native it attaches the session token from
      // expoClient storage; on web it sends credentials so cookies flow.
      const res: any = await authClient.$fetch('/token', { method: 'GET' });
      const token = res?.data?.token ?? res?.token;
      if (token) {
        console.log('[Auth] Captured JWT from /token endpoint');
        await setBearerToken(token);
      } else {
        console.warn('[Auth] /token endpoint returned no token, payload:', res);
      }
    } catch (e) {
      console.warn('[Auth] /token fallback failed', e);
    }
  };

  const fetchUser = async () => {
    try {
      setLoading(true);
      console.log("[Auth] fetchUser: calling getSession");
      // Pass onResponse so the JWT is stored BEFORE this promise resolves,
      // preventing the race condition with subsequent /api/* calls.
      const session = await authClient.getSession({
        fetchOptions: { onResponse: captureJwt },
      });
      // Fallback: fetch JWT explicitly in case CORS blocked the set-auth-jwt header (web).
      await fetchTokenFallback();
      if (session?.data?.user) {
        console.log("[Auth] fetchUser: session found for", session.data.user.email);
        setUser(session.data.user as User);
      } else {
        console.log("[Auth] fetchUser: no session, clearing tokens");
        setUser(null);
        await clearAuthTokens();
      }
    } catch (error) {
      console.error("Failed to fetch user:", error);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    try {
      console.log("[Auth] signInWithEmail: attempting sign in for", email);
      await authClient.signIn.email(
        { email, password },
        { onResponse: captureJwt }
      );
      // Fallback: fetch JWT explicitly in case CORS blocked the set-auth-jwt header (web).
      await fetchTokenFallback();
      console.log("[Auth] signInWithEmail: sign in succeeded, fetching user");
      await fetchUser();
    } catch (error) {
      console.error("Email sign in failed:", error);
      throw error;
    }
  };

  const signUpWithEmail = async (email: string, password: string, name?: string) => {
    try {
      console.log("[Auth] signUpWithEmail: attempting sign up for", email);
      await authClient.signUp.email(
        { email, password, name: name ?? '' },
        { onResponse: captureJwt }
      );
      // Fallback: fetch JWT explicitly in case CORS blocked the set-auth-jwt header (web).
      await fetchTokenFallback();
      console.log("[Auth] signUpWithEmail: sign up succeeded, fetching user");
      await fetchUser();
    } catch (error) {
      console.error("Email sign up failed:", error);
      throw error;
    }
  };

  const signInWithSocial = async (provider: "apple" | "google") => {
    if (Platform.OS === "web") {
      const token = await openOAuthPopup(provider);
      await setBearerToken(token);
      await fetchUser();
    } else {
      const { error } = await authClient.signIn.social({
        provider,
        callbackURL: "/auth-callback",
      });
      if (error) {
        throw new Error(error.message || "Social sign in failed");
      }
      await fetchUser();
    }
  };

  const signInWithGoogle = () => signInWithSocial("google");

  const signInWithApple = async () => {
    if (Platform.OS === "ios") {
      // Native Apple Sign In on iOS — shows the system Face ID / password modal
      const AppleAuthentication = require("expo-apple-authentication");
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        throw new Error("No identity token received from Apple");
      }
      const { error } = await authClient.signIn.social({
        provider: "apple",
        idToken: credential.identityToken,
      });
      if (error) {
        throw new Error(error.message || "Apple sign in failed");
      }
      await fetchUser();
    } else {
      // Web / Android: OAuth redirect flow
      await signInWithSocial("apple");
    }
  };

  const signOut = async () => {
    try {
      await authClient.signOut();
    } catch (error) {
      console.error("Sign out failed (API):", error);
    } finally {
      setUser(null);
      await clearAuthTokens();
    }
  };

  const deleteAccount = async () => {
    try {
      console.log("[Auth] deleteAccount: requesting account deletion");
      await authClient.deleteUser();
      console.log("[Auth] deleteAccount: account deleted successfully");
    } catch (error) {
      console.error("Delete account failed (API):", error);
      throw error;
    } finally {
      setUser(null);
      await clearAuthTokens();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInWithEmail,
        signUpWithEmail,
        signInWithApple,
        signInWithGoogle,
        signOut,
        deleteAccount,
        fetchUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
