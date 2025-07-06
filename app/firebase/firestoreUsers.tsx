import { 
  collection, 
  getDocs, 
  doc, 
  getDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  orderBy, 
  where, 
  limit, 
  startAfter,
  getCountFromServer,
  Timestamp 
} from 'firebase/firestore';
import { db } from './clientApp';
import { User } from './interfaces';

/**
 * Get all users from the system
 * @returns Promise<User[]> Array of all users
 */
export async function getAllUsers(): Promise<User[]> {
  try {
    const userCollection = collection(db, 'users');
    const q = query(userCollection, orderBy('displayName', 'asc'));
    const userSnapshot = await getDocs(q);
    
    return userSnapshot.docs.map(doc => ({
      ...doc.data(),
      uid: doc.id
    } as User));
  } catch (error) {
    console.error("Error fetching all users:", error);
    return [];
  }
}

/**
 * Get users with pagination
 * @param lastDoc Last document for pagination
 * @param pageSize Number of users per page
 * @returns Promise with users and pagination info
 */
export async function getUsersPaginated(lastDoc: any = null, pageSize: number = 10) {
  try {
    let q = query(
      collection(db, 'users'), 
      orderBy('created_date', 'desc'), 
      limit(pageSize)
    );

    if (lastDoc) {
      q = query(
        collection(db, 'users'), 
        orderBy('created_date', 'desc'), 
        startAfter(lastDoc), 
        limit(pageSize)
      );
    }

    const querySnapshot = await getDocs(q);
    const lastVisible = querySnapshot.docs[querySnapshot.docs.length - 1];

    return {
      users: querySnapshot.docs.map((doc) => ({ 
        uid: doc.id, 
        ...doc.data() 
      } as User)),
      lastDoc: lastVisible,
    };
  } catch (error) {
    console.error("Error fetching paginated users:", error);
    return { users: [] as User[], lastDoc: null };
  }
}

/**
 * Get user by UID
 * @param uid User's Firebase UID
 * @returns Promise<User | null>
 */
export async function getUserById(uid: string): Promise<User | null> {
  try {
    const userDoc = await getDoc(doc(db, 'users', uid));
    
    if (userDoc.exists()) {
      return { uid: userDoc.id, ...userDoc.data() } as User;
    }
    
    return null;
  } catch (error) {
    console.error(`Error fetching user by ID ${uid}:`, error);
    return null;
  }
}

/**
 * Get users by role
 * @param role User role to filter by
 * @returns Promise<User[]>
 */
export async function getUsersByRole(role: 'admin' | 'manager' | 'staff'): Promise<User[]> {
  try {
    const q = query(
      collection(db, 'users'),
      where('role', '==', role),
      orderBy('displayName', 'asc')
    );
    
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      uid: doc.id,
      ...doc.data()
    } as User));
  } catch (error) {
    console.error(`Error fetching users by role ${role}:`, error);
    return [];
  }
}

/**
 * Search users by display name or email
 * @param searchTerm Partial name or email to search for
 * @returns Promise<User[]>
 */
export async function searchUsers(searchTerm: string): Promise<User[]> {
  try {
    // Search by display name
    const nameQuery = query(
      collection(db, 'users'),
      orderBy('displayName'),
      where('displayName', '>=', searchTerm),
      where('displayName', '<=', searchTerm + '\uf8ff'),
      limit(10)
    );
    
    // Search by email
    const emailQuery = query(
      collection(db, 'users'),
      orderBy('email'),
      where('email', '>=', searchTerm),
      where('email', '<=', searchTerm + '\uf8ff'),
      limit(10)
    );

    const [nameSnapshot, emailSnapshot] = await Promise.all([
      getDocs(nameQuery),
      getDocs(emailQuery)
    ]);

    // Combine results and remove duplicates
    const userMap = new Map<string, User>();
    
    nameSnapshot.docs.forEach(doc => {
      userMap.set(doc.id, { uid: doc.id, ...doc.data() } as User);
    });
    
    emailSnapshot.docs.forEach(doc => {
      userMap.set(doc.id, { uid: doc.id, ...doc.data() } as User);
    });

    return Array.from(userMap.values()).sort((a, b) => 
      a.displayName.localeCompare(b.displayName)
    );
  } catch (error) {
    console.error("Error searching users:", error);
    return [];
  }
}

/**
 * Get total count of users
 * @returns Promise<number>
 */
export async function getTotalUsersCount(): Promise<number> {
  try {
    const usersCollection = collection(db, 'users');
    const snapshot = await getCountFromServer(usersCollection);
    return snapshot.data().count;
  } catch (error) {
    console.error("Error fetching users count:", error);
    return 0;
  }
}

/**
 * Update user information
 * @param uid User's Firebase UID
 * @param updateData Data to update
 * @returns Promise<User>
 */
export async function updateUser(uid: string, updateData: Partial<User>): Promise<User> {
  try {
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);
    
    if (!userDoc.exists()) {
      throw new Error(`User with UID ${uid} not found`);
    }

    const updatedData = {
      ...updateData,
      updated_date: Timestamp.now()
    };

    await updateDoc(userRef, updatedData);
    
    return {
      uid,
      ...userDoc.data(),
      ...updatedData
    } as User;
  } catch (error) {
    console.error("Error updating user:", error);
    throw error;
  }
}

/**
 * Delete user (soft delete by updating role/status or hard delete)
 * @param uid User's Firebase UID
 * @param hardDelete Whether to permanently delete the document
 * @returns Promise<void>
 */
export async function deleteUser(uid: string, hardDelete: boolean = false): Promise<void> {
  try {
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      throw new Error(`User with UID ${uid} not found`);
    }

    if (hardDelete) {
      await deleteDoc(userRef);
    } else {
      // Soft delete - mark as inactive or change role
      await updateDoc(userRef, {
        role: 'inactive',
        updated_date: Timestamp.now()
      });
    }
  } catch (error) {
    console.error("Error deleting user:", error);
    throw error;
  }
}

/**
 * Get active users (users who have logged in recently)
 * @param daysBack Number of days to look back for activity
 * @returns Promise<User[]>
 */
export async function getActiveUsers(daysBack: number = 30): Promise<User[]> {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysBack);
    
    const q = query(
      collection(db, 'users'),
      where('lastLogin', '>=', Timestamp.fromDate(cutoffDate)),
      orderBy('lastLogin', 'desc')
    );
    
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      uid: doc.id,
      ...doc.data()
    } as User));
  } catch (error) {
    console.error("Error fetching active users:", error);
    return [];
  }
}

/**
 * Get users for dropdown/selection (simplified data)
 * @returns Promise with simplified user data for dropdowns
 */
export async function getUsersForSelection(): Promise<{userId: string, displayName: string, email: string}[]> {
  try {
    const q = query(
      collection(db, 'users'),
      orderBy('displayName', 'asc')
    );
    
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => {
      const userData = doc.data();
      return {
        userId: doc.id,
        displayName: userData.displayName || userData.email || doc.id,
        email: userData.email || ''
      };
    });
  } catch (error) {
    console.error("Error fetching users for selection:", error);
    return [];
  }
}

/**
 * Sanitize user display name for consistent formatting
 * @param displayName Original display name
 * @param email User's email as fallback
 * @param uid User's UID as final fallback
 * @returns Sanitized display name
 */
export function sanitizeUserDisplayName(displayName?: string, email?: string, uid?: string): string {
  if (displayName && displayName.trim().length > 0) {
    return displayName.trim();
  }
  
  if (email) {
    return email.split('@')[0] || email;
  }
  
  return uid || 'Unknown User';
}
