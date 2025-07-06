/**
 * Firebase Firestore Operations Index
 * 
 * This file exports all Firestore operations organized by category
 */

// User operations
export * from './firestoreUsers';

// General operations (products, transactions, etc.)
export * from './firestore';

// Activity cache operations
export * from './firestoreActivityCache';

// Stats operations  
export * from './firestoreStats';
export * from './firestoreStatsRevised';

// Client app and interfaces
export { db } from './clientApp';
export * from './interfaces';
