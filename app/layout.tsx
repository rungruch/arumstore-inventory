import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AdminPanelLayout from "@/components/admin-panel/admin-panel-layout";
import { ClientThemeProvider } from "@/components/providers/theme-provider";
import { AuthProvider } from "@/app/contexts/AuthContext";
import { ContentLayout } from "@/components/admin-panel/content-layout";
import { NavigationLoadingProvider } from "@/components/providers/navigation-loading-provider";
import { NavigationLoadingIndicator } from "@/components/providers/navigation-loading-indicator";

// Use consistent naming for font variables
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Arum Inventory",
  description: "Arum Store Inventory Management System",
  // Prevent search engine indexing for employee-only site
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      'max-video-preview': -1,
      'max-image-preview': 'none',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Use string literals to ensure consistent class names between server and client
  const fontClasses = `${geistSans.variable} ${geistMono.variable}`;
  
  return (
    <html lang="en" className={fontClasses} 
      // Suppress hydration warnings caused by theme switching between server and client render
    suppressHydrationWarning>
      <head>
        {/* Additional security and privacy meta tags */}
        <meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex, nocache" />
        <meta name="googlebot" content="noindex, nofollow, noarchive, nosnippet, noimageindex" />
        <meta name="bingbot" content="noindex, nofollow, noarchive, nosnippet, noimageindex" />
        <meta name="referrer" content="no-referrer" />
        <meta httpEquiv="cache-control" content="no-cache, no-store, must-revalidate" />
        <meta httpEquiv="pragma" content="no-cache" />
        <meta httpEquiv="expires" content="0" />
      </head>
      <body>
        <AuthProvider>
          <ClientThemeProvider>
            <NavigationLoadingProvider>
              <NavigationLoadingIndicator />
              <AdminPanelLayout>
                <ContentLayout>{children}</ContentLayout>
              </AdminPanelLayout>
            </NavigationLoadingProvider>
          </ClientThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}