import './globals.css';
import '../public/select-menu.css';
import type { Metadata, Viewport } from 'next';
import ToastHost from '@/components/ToastHost';
import SplashScreen from '@/components/SplashScreen';

export const metadata: Metadata = {
  title: { default: 'Tashmak Design & Print', template: '%s · Tashmak' },
  description: 'Quotes, jobs and production for Tashmak Design & Print',
  icons: {
    icon: [
      { url: '/favicon.ico?v=20261217-logo-tile', sizes: 'any', type: 'image/x-icon' },
      { url: '/icon.png?v=20261217-logo-tile', sizes: '512x512', type: 'image/png' },
      { url: '/brand/icon-192.png?v=20261217-logo-tile', sizes: '192x192', type: 'image/png' },
      { url: '/brand/app-icon-64.png?v=20261217-logo-tile', sizes: '64x64', type: 'image/png' }
    ],
    shortcut: '/favicon.ico?v=20261217-logo-tile',
    apple: [{ url: '/apple-icon.png?v=20261217-logo-tile', sizes: '180x180', type: 'image/png' }]
  },
  applicationName: 'Tashmak',
  appleWebApp: { capable: true, title: 'Tashmak', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0b0c'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body><SplashScreen />{children}<ToastHost /><script src="/select-menu.js" defer /></body>
    </html>
  );
}
