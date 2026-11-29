import { onAuthStateChanged } from "firebase/auth";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getFirebase } from "~/lib/firebase";
import { continueAsGuest, signInWithGoogle, signOutAccount } from "./actions";
import { type AuthState, authStateForUser, type SessionUser } from "./auth-state";
import { ensureUserRecord } from "./user-record";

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
 *
 * The first sign-in also creates the user record (PRD 9.2). That write is not
 * allowed to block or break the app: a failed write is logged and the user
 * keeps working.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AuthSnapshot>({ state: "loading", user: null });
  const ensuredUids = useRef(new Set<string>());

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

      if (user && !ensuredUids.current.has(user.uid)) {
        ensuredUids.current.add(user.uid);
        void ensureUserRecord(user.uid).catch((error: unknown) => {
          console.error("Dakoro couldn't create the user record.", error);
        });
      }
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
