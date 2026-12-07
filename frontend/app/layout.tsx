import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'NPF Station Emergency Response Platform',
  description: 'Pilot dashboards for station registry, dispatch and escalation',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-gray-200 bg-white px-4 py-2 text-center text-xs text-gray-500">
          NPF Station Emergency Response Platform — Pilot
        </footer>
      </body>
    </html>
  );
}
