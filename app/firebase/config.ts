import type { FirebaseOptions } from "firebase/app";

type FirebaseEnvironmentVariable =
  | "NEXT_PUBLIC_FIREBASE_API_KEY"
  | "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"
  | "NEXT_PUBLIC_FIREBASE_PROJECT_ID"
  | "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"
  | "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"
  | "NEXT_PUBLIC_FIREBASE_APP_ID";

function getRequiredEnvironmentVariable(name: FirebaseEnvironmentVariable): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `Missing ${name}. Configure this deployment's Firebase environment variables before starting the app.`,
    );
  }

  // Firebase Console values are sometimes pasted with surrounding quotes.
  return value.replace(/^"(.*)"$/, "$1");
}

/**
 * Reads the Firebase project for the current deployment. Keeping this in the
 * environment lets App Hosting deployments use isolated staging and production
 * projects without changing source code.
 */
export function getFirebaseConfig(): FirebaseOptions {
  return {
    apiKey: getRequiredEnvironmentVariable("NEXT_PUBLIC_FIREBASE_API_KEY"),
    authDomain: getRequiredEnvironmentVariable("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"),
    projectId: getRequiredEnvironmentVariable("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
    storageBucket: getRequiredEnvironmentVariable("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"),
    messagingSenderId: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
    ),
    appId: getRequiredEnvironmentVariable("NEXT_PUBLIC_FIREBASE_APP_ID"),
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID?.trim(),
  };
}

/**
 * App Check stays enabled by default. Set this to "false" only in an isolated
 * experimental Firebase project that does not enforce App Check yet.
 */
export function isFirebaseAppCheckEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED !== "false";
}

export function getFirebaseAppCheckSiteKey(): string {
  const value = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY?.trim();

  if (!value) {
    throw new Error(
      "Missing NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY while Firebase App Check is enabled.",
    );
  }

  return value.replace(/^"(.*)"$/, "$1");
}
