// AuthContext.tsx

import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import type {
    AuthStatus,
    PrivateProfile,
    ProfileUpdate,
    RegisterInput,
} from "../types/auth";
import { AuthError, authService } from "../utils/authService";

interface AuthContextValue {
  status: AuthStatus;
  user: PrivateProfile | null;
  token: string | null;
  login: (email: string, password: string) => Promise<PrivateProfile>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (update: ProfileUpdate) => Promise<PrivateProfile>;
  deleteAccount: (password: string) => Promise<void>;
  requestPasswordReset: (email: string, gmailEmail: string) => Promise<void>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<void>;
}

const TOKEN_KEY = "ctu-confession:session";
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PrivateProfile | null>(null);
  // AsyncStorage is async, so we can't know yet whether a session exists.
  const [status, setStatus] = useState<AuthStatus>("loading");

  const clearSession = useCallback(() => {
    void writeToken(null);
    setToken(null);
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  // Restore an existing session on launch.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const saved = await readToken();
      if (cancelled) return;

      if (!saved) {
        setStatus("unauthenticated");
        return;
      }

      setToken(saved);
      try {
        const profile = await authService.getMe(saved);
        if (cancelled) return;
        setUser(profile);
        setStatus("authenticated");
      } catch {
        if (!cancelled) clearSession();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async (email: string, password: string) => {
    const newToken = await authService.login(email, password);
    const profile = await authService.getMe(newToken);
    await writeToken(newToken);
    setToken(newToken);
    setUser(profile);
    setStatus("authenticated");
    return profile; // the login screen uses profile.role to pick where to go
  }, []);

  const register = useCallback(
    (input: RegisterInput) => authService.register(input),
    [],
  );

  const logout = useCallback(async () => {
    try {
      if (token) await authService.logout(token);
    } finally {
      clearSession();
    }
  }, [token, clearSession]);

  const updateProfile = useCallback(
    async (update: ProfileUpdate) => {
      try {
        const updated = await authService.updateMe(token ?? "", update);
        setUser(updated);
        return updated;
      } catch (err) {
        if (err instanceof AuthError && err.status === 401) clearSession();
        throw err;
      }
    },
    [token, clearSession],
  );

  const deleteAccount = useCallback(
    async (password: string) => {
      try {
        await authService.deleteAccount(token ?? "", password);
      } catch (err) {
        if (err instanceof AuthError && err.status === 401) clearSession();
        throw err;
      }
      // The token is already dead on the server; forget it here too.
      clearSession();
    },
    [token, clearSession],
  );

  const requestPasswordReset = useCallback(
    (email: string, gmailEmail: string) =>
      authService.requestPasswordReset(email, gmailEmail),
    [],
  );

  const resetPassword = useCallback(
    (email: string, otp: string, newPassword: string) =>
      authService.resetPassword(email, otp, newPassword),
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      token,
      login,
      register,
      logout,
      updateProfile,
      deleteAccount,
      requestPasswordReset,
      resetPassword,
    }),
    [
      status,
      user,
      token,
      login,
      register,
      logout,
      updateProfile,
      deleteAccount,
      requestPasswordReset,
      resetPassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

async function readToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function writeToken(token: string | null): Promise<void> {
  try {
    if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
    else await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable
  }
}
