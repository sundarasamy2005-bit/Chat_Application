import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import api from '../services/api';
import type { Profile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (params: {
    email: string;
    password: string;
    username: string;
    fullName: string;
  }) => Promise<{ error: string | null; needsVerification: boolean }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const syncAndFetchProfile = useCallback(
    async (firebaseUser: User, extra?: { username?: string; fullName?: string }) => {
      try {
        const token = await firebaseUser.getIdToken();
        const { data } = await api.post<{ profile: Profile }>(
          '/auth/sync-profile',
          {
            username: extra?.username,
            full_name: extra?.fullName || firebaseUser.displayName || undefined,
            avatar_url: firebaseUser.photoURL || undefined,
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        setProfile(data.profile);
      } catch {
        // Fallback when backend is offline in static preview
      }
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get<{ profile: Profile }>('/users/me');
      setProfile(data.profile);
    } catch {
      // Ignore when offline
    }
  }, [user]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await syncAndFetchProfile(firebaseUser);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [syncAndFetchProfile]);

  const signIn = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Sign in failed' };
    }
  };

  const signUp = async ({
    email,
    password,
    username,
    fullName,
  }: {
    email: string;
    password: string;
    username: string;
    fullName: string;
  }) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: fullName });
      await sendEmailVerification(cred.user);
      await syncAndFetchProfile(cred.user, { username, fullName });
      return { error: null, needsVerification: !cred.user.emailVerified };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Registration failed',
        needsVerification: false,
      };
    }
  };

  const signInWithGoogle = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await syncAndFetchProfile(cred.user);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Google sign-in failed' };
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setUser(null);
  };

  const getAccessToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isConfigured: isFirebaseConfigured,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        refreshProfile,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
