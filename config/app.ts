// Application configuration constants
export const APP_CONFIG = {
  // Site metadata
  site: {
    name: "Arum Inventory",
    description: "Arum Store Inventory Management System - Employee Only",
    type: "employee-only" as const,
  },
  
  // Security settings
  security: {
    preventIndexing: true,
    requireAuth: true,
    sessionTimeout: 30 * 60 * 1000, // 30 minutes
  },
  
  // Firebase configuration
  firebase: {
    storageDomain: "firebasestorage.googleapis.com",
    allowedDomains: [
      "*.googleapis.com",
      "*.firebaseio.com",
    ],
  },
  
  // Development settings
  development: {
    showErrors: process.env.NODE_ENV === "development",
    enableDebugRoutes: process.env.NODE_ENV === "development",
  },
} as const;

export type AppConfig = typeof APP_CONFIG;
