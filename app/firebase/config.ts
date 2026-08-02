import type { FirebaseOptions } from "firebase/app";

function getRequiredEnvironmentVariable(
  name: string,
  rawValue: string | undefined,
): string {
  const value = rawValue?.trim();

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
    // Keep these references explicit. Next.js only embeds NEXT_PUBLIC_* values
    // in browser bundles when their names are statically known at build time.
    apiKey: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_API_KEY",
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    ),
    authDomain: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    ),
    projectId: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    ),
    storageBucket: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    ),
    messagingSenderId: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    ),
    appId: getRequiredEnvironmentVariable(
      "NEXT_PUBLIC_FIREBASE_APP_ID",
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    ),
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
