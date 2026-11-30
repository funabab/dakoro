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

/** One retry later in the session when the first user-record write fails. */
export const USER_RECORD_RETRY_MS = 30_000;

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
 * allowed to block or break the app: a failed write is logged, the uid is not
 * marked done, and one retry is scheduled later in the session.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AuthSnapshot>({ state: "loading", user: null });
  const ensuredUids = useRef(new Set<string>());
  const gaveUpUids = useRef(new Set<string>());
  const attemptingUids = useRef(new Set<string>());
  const retryTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const currentUid = useRef<string | null>(null);

  useEffect(() => {
    const { auth } = getFirebase();

    const writeRecord = (uid: string, retry: boolean) => {
      if (
        currentUid.current !== uid ||
        ensuredUids.current.has(uid) ||
        gaveUpUids.current.has(uid) ||
        attemptingUids.current.has(uid) ||
        retryTimers.current.has(uid)
      ) {
        return;
      }

      attemptingUids.current.add(uid);
      void ensureUserRecord(uid)
        .then(() => {
          // Only a successful write counts as done for this session.
          ensuredUids.current.add(uid);
        })
        .catch((error: unknown) => {
          console.error("Dakoro couldn't create the user record.", error);
          if (retry) {
            gaveUpUids.current.add(uid);
            return;
          }
          retryTimers.current.set(
            uid,
            setTimeout(() => {
              retryTimers.current.delete(uid);
              writeRecord(uid, true);
            }, USER_RECORD_RETRY_MS),
          );
        })
        .finally(() => {
          attemptingUids.current.delete(uid);
        });
    };

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      currentUid.current = user?.uid ?? null;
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

      if (user) writeRecord(user.uid, false);
    });

    return () => {
      unsubscribe();
      for (const timer of retryTimers.current.values()) clearTimeout(timer);
      retryTimers.current.clear();
    };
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
