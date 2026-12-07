'use client';

import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { Shell } from '@/components/Shell';

function Gate({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  if (loading || !me) return <div className="p-8 text-sm text-gray-500">Loading…</div>;
  return <Shell>{children}</Shell>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider><Gate>{children}</Gate></AuthProvider>;
}
