import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'lovmiback',
  manifest: '/manifest.webmanifest',
  icons: '/icon.svg',
  description: 'Design a character, chat, and video call them. Sometimes they text you first.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, interactiveWidget: 'resizes-content' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
