'use client';

import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { Shell } from '@/components/Shell';
import { Logo } from '@/components/Logo';

function Gate({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  if (loading || !me) return (
    <div className="grid h-[100dvh] place-items-center bg-gray-50">
      <div className="flex flex-col items-center gap-4 animate-fade-in"><Logo size={64} className="animate-[pulse2_1.6s_ease-in-out_infinite]" /><span className="text-sm text-gray-500">Securing your session…</span></div>
    </div>
  );
  return <Shell>{children}</Shell>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider><Gate>{children}</Gate></AuthProvider>;
}
