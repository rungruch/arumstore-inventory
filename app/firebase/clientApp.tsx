import { initializeApp, getApps } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import {
  getFirebaseAppCheckSiteKey,
  getFirebaseConfig,
  isFirebaseAppCheckEnabled,
} from "./config";

const firebaseConfig = getFirebaseConfig();

// Initialize Firebase
export const firebaseApp =
  getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);

if (typeof window !== "undefined" && isFirebaseAppCheckEnabled()) {
  // Firebase App Check
  // - In dev, use debug token mode (no reCAPTCHA challenge) to avoid browser tracking prevention issues.
  // - In prod, use reCAPTCHA v3 unless debug mode is explicitly enabled via env.
  const forceDebug = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG === "true";
  const enableDebug = forceDebug;

  if (enableDebug) {
    // If a specific token is provided, use it. Otherwise `true` makes the SDK generate one and print it.
    (window as any).FIREBASE_APPCHECK_DEBUG_TOKEN =
      process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN || true;
    console.log("Firebase App Check: debug mode enabled");
  }

  // IMPORTANT: App Check requires a provider even when debug mode is enabled.
  // Passing an undefined provider can cause runtime errors and/or unexpected token failures.
  const siteKey = getFirebaseAppCheckSiteKey();

  try {
    initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    // If App Check is enforced in Firebase Console, requests may fail without a token.
    // This catch prevents the whole app from crashing when reCAPTCHA is blocked or init runs twice.
    console.warn("Firebase App Check init failed", err);
  }
}
