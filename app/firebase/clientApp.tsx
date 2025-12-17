// Import the functions you need from the SDKs you need
import { getAnalytics } from "firebase/analytics";

import { initializeApp, getApps } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
//import { firebaseConfig } from "./config";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDak0XH1Fu6N8a21zyUZm2BbpOuajZST4s",
  authDomain: "arumstore-inventory.firebaseapp.com",
  projectId: "arumstore-inventory",
  storageBucket: "arumstore-inventory.firebasestorage.app",
  messagingSenderId: "1049773607158",
  appId: "1:1049773607158:web:508a5d0d32bf60163ac4d7",
  measurementId: "G-BPJSSK3SX0"
};

// Initialize Firebase
export const firebaseApp =
  getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);

// TEMP: Hard-coded environment switch.
// Set to "dev" to force debug-token App Check behavior locally,
// or "prod" to force production behavior.
// NOTE: this is intentionally a `let` to prevent TypeScript from
// treating it as a compile-time constant and warning that comparisons
// like `APP_ENV === "dev"` are always true/false.
// TODO: remove this and rely on env vars before release.
type AppEnv = "dev" | "prod";
function getAppEnv(): AppEnv {
  return "prod";
}
const APP_ENV: AppEnv = getAppEnv();

if (typeof window !== "undefined") {
  // Firebase App Check
  // - In dev, use debug token mode (no reCAPTCHA challenge) to avoid browser tracking prevention issues.
  // - In prod, use reCAPTCHA v3 unless debug mode is explicitly enabled via env.
  const isDev = APP_ENV === "dev";
  const forceDebug = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG === "true";
  const enableDebug = isDev || forceDebug;

  if (enableDebug) {
    // If a specific token is provided, use it. Otherwise `true` makes the SDK generate one and print it.
    (window as any).FIREBASE_APPCHECK_DEBUG_TOKEN =
      process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN || true;
    if (isDev) {
      // Avoid noisy prod logs.
      console.log("Firebase App Check: debug mode enabled");
    }
  }

  // IMPORTANT: App Check requires a provider even when debug mode is enabled.
  // Passing an undefined provider can cause runtime errors and/or unexpected token failures.
  const siteKey =
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ||
    "6Lexs1QrAAAAAL70qusLE9u7jXRPm6B1fENLGDnF";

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
