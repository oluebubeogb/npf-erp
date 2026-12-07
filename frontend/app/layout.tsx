import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'NPF Emergency Response', template: '%s · NPF Emergency Response' },
  description: 'Nigeria Police Force station emergency response: station registry, alert routing and escalation',
  robots: { index: false, follow: false },
  applicationName: 'NPF Emergency Response',
};
export const viewport: Viewport = { themeColor: '#13174B', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
