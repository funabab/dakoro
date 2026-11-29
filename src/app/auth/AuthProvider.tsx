import { onAuthStateChanged } from "firebase/auth";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { getFirebase } from "~/lib/firebase";
import { continueAsGuest, signInWithGoogle, signOutAccount } from "./actions";
import { type AuthState, authStateForUser, type SessionUser } from "./auth-state";

export interface AuthContextValue {
  state: AuthState;
  user: SessionUser | null;
  signInWithGoogle(): Promise<void>;
  continueAsGuest(): Promise<void>;
  signOutAccount(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthSnapshot {
  state: AuthState;
  user: SessionUser | null;
}

/**
 * Owns the Firebase Auth session for the whole /app tree. Firebase is only
 * touched from effects and actions, so a prerender never initialises it.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AuthSnapshot>({ state: "loading", user: null });

  useEffect(() => {
    const { auth } = getFirebase();
    return onAuthStateChanged(auth, (user) => {
      setSnapshot({
        state: authStateForUser(user),
        user: user
          ? {
              uid: user.uid,
              displayName: user.displayName,
              email: user.email,
              photoUrl: user.photoURL,
            }
          : null,
      });
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...snapshot, signInWithGoogle, continueAsGuest, signOutAccount }),
    [snapshot],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth() must be used inside <AuthProvider>.");
  return value;
}
