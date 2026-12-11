import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 pixel-panel px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-[#FDE68A] border-[#F59E0B]/50"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
      <span>Offline Mode — Local vault &amp; cached data active</span>
    </div>
  );
}
