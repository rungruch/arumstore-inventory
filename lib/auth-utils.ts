import { doc, setDoc, serverTimestamp, collection, addDoc, getDoc } from "firebase/firestore";
import { db } from '@/app/firebase/clientApp';
import type { User } from '@/app/firebase/interfaces';

const DEMO_ADMIN_MODULES = [
  'dashboard',
  'sales',
  'products',
  'customers',
  'purchases',
  'finance',
  'users',
  'settings',
];

/**
 * Full access for the isolated experimental demo only. Do not use this policy
 * in the production Firebase project.
 */
export function getDemoAdminPermissions(): User['permissions'] {
  return Object.fromEntries(
    DEMO_ADMIN_MODULES.map((module) => [
      module,
      { view: true, create: true, edit: true, delete: true },
    ]),
  );
}

export async function upsertDemoAdminUser(user: {
  uid: string;
  email: string;
  displayName: string;
  provider: string;
}): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const existingUser = await getDoc(userRef);

  await setDoc(
    userRef,
    {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: 'admin',
      permissions: getDemoAdminPermissions(),
      provider: user.provider,
      lastLogin: serverTimestamp(),
      lastLoginMethod: 'google',
      updated_date: serverTimestamp(),
      ...(existingUser.exists() ? {} : { created_date: serverTimestamp() }),
    },
    { merge: true },
  );
}

/**
 * Updates the last login timestamp for a user
 * @param uid - The user's Firebase UID
 * @returns Promise that resolves when the update is complete
 */
export async function updateLastLogin(uid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid), {
      lastLogin: serverTimestamp(),
      updated_date: serverTimestamp()
    }, { merge: true });   
  } catch (error) {
    console.warn('Failed to update last login for user:', uid, error);
    // Don't throw error to avoid blocking login flow
  }
}

/**
 * Creates a new user document with proper timestamps
 * @param userData - User data to create
 * @returns Promise that resolves when the user is created
 */
export async function createUserDocument(userData: {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  permissions: any;
  provider?: string;
}): Promise<void> {
  const baseUserData = {
    uid: userData.uid,
    email: userData.email,
    displayName: userData.displayName,
    role: userData.role,
    permissions: userData.permissions,
    lastLogin: serverTimestamp(),
    created_date: serverTimestamp(),
    updated_date: serverTimestamp(),
    ...(userData.provider && { provider: userData.provider })
  };

  await setDoc(doc(db, 'users', userData.uid), baseUserData);
}

/**
 * Enhanced authentication utilities with comprehensive last login tracking
 */

/**
 * Updates user session information including last login and activity tracking
 * @param uid - The user's Firebase UID
 * @param metadata - Optional metadata to track (e.g., login method, IP, device)
 * @returns Promise that resolves when the update is complete
 */
export async function updateUserSession(
  uid: string, 
  metadata?: {
    loginMethod?: 'email' | 'google' | 'facebook';
    userAgent?: string;
    ipAddress?: string;
  }
): Promise<void> {
  try {
    const updateData: any = {
      lastLogin: serverTimestamp(),
      updated_date: serverTimestamp(),
      lastActive: serverTimestamp()
    };

    if (metadata) {
      updateData.lastLoginMethod = metadata.loginMethod;
      if (metadata.userAgent) updateData.lastUserAgent = metadata.userAgent;
      if (metadata.ipAddress) updateData.lastIpAddress = metadata.ipAddress;
    }

    await setDoc(doc(db, 'users', uid), updateData, { merge: true });
    
  } catch (error) {
    console.warn('Failed to update user session for:', uid, error);
    // Don't throw error to avoid blocking user experience
  }
}

/**
 * Tracks user activity for session management and creates detailed activity logs
 * @param uid - The user's Firebase UID
 * @param activityType - Type of activity (e.g., page_mount, click_interaction, visibility_change)
 * @param metadata - Additional metadata about the activity (e.g., page, userAgent)
 * @returns Promise that resolves when the activity is tracked
 */
export async function trackUserActivity(
  uid: string, 
  activityType: string = 'page_interaction',
  metadata: any = {}
): Promise<void> {
  try {
    // Validate inputs
    if (!uid || typeof uid !== 'string') {
      return;
    }
    
    // Update the user document with the latest activity timestamp
    await setDoc(doc(db, 'users', uid), {
      lastActive: serverTimestamp(),
      updated_date: serverTimestamp()
    }, { merge: true });
    
    // Get user information to include in the activity log
    let userEmail = '';
    let displayName = '';
    
    try {
      const userDocRef = doc(db, 'users', uid);
      const userDocSnap = await getDoc(userDocRef);
      if (userDocSnap.exists()) {
        const userData = userDocSnap.data();
        userEmail = userData.email || '';
        displayName = userData.displayName || '';
      }
    } catch (getUserError) {
      console.warn('Failed to get user info for activity log:', getUserError);
      // Continue even if we can't get the user info
    }
    
    // Create detailed activity log entry
    const activityData = {
      userId: uid,
      email: userEmail,
      displayName: displayName,
      timestamp: serverTimestamp(),
      activityType,
      metadata: {
        ...metadata,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : ''
      }
    };
    
    await addDoc(collection(db, 'activity_logs'), activityData);
    
  } catch (error) {
    console.warn('Failed to track user activity for:', uid, error);
    // Silently handle the error to prevent uncaught promise rejections
  }
}
