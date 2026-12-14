import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { AuthProvider } from '@/contexts/auth-context';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'InteFlow',
    template: '%s · InteFlow',
  },
  description:
    'InteFlow by Intenext Solutions. One Team. Every Project. Complete Workflow.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0c1a36',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${inter.variable} h-full`}>
      <body className="min-h-full">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
