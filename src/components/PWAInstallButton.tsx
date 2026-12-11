import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'ghost' | 'compact';
  showGuideFallback?: boolean;
  className?: string;
}

export function PWAInstallButton({
  variant = 'ghost',
  showGuideFallback = false,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Automatically suppress install prompt once running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Ignore clipboard error in restricted frames
    }
  };

  // Hide compact ambient buttons unless install prompt or iOS is active (unless fallback requested)
  if (!isInstallable && !isIOS && !showGuideFallback) {
    return null;
  }

  const buttonClasses =
    variant === 'primary'
      ? `pixel-btn-amber min-h-[42px] px-4 py-2 font-display text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${className}`
      : variant === 'compact'
        ? `pixel-btn-ghost min-h-[36px] md:min-h-[40px] px-3 py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${className}`
        : `pixel-btn-ghost min-h-[40px] px-3.5 py-2 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${className}`;

  const label = isInstallable
    ? 'Install App'
    : isIOS
      ? 'Install on iPhone'
      : 'Install on Phone';

  return (
    <>
      <button type="button" onClick={handleAction} className={buttonClasses}>
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="pixel-panel w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Mimi’s Keepsake Co. app icon"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl border border-[var(--border-main)] object-cover shrink-0"
                />
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-display text-lg font-bold theme-accent-text"
                  >
                    Install Mimi’s Keepsake Co.
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    Full-screen phone app with offline vault &amp; live rear camera
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuideModal(false)}
                className="pixel-btn-ghost min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#CBD5E1] leading-relaxed">
              <div className="pixel-inset p-3.5 space-y-1.5">
                <div className="font-display text-xs font-bold text-[#F1F5F9] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  Android (Chrome)
                </div>
                <p>
                  1. Open this app URL in Chrome on your phone.
                  <br />
                  2. Tap the menu (<strong>⋮</strong>) and choose{' '}
                  <strong className="text-[#F1F5F9]">Install app</strong> (or tap the native banner)
                  to create a home-screen WebAPK.
                </p>
              </div>

              <div className="pixel-inset p-3.5 space-y-1.5">
                <div className="font-display text-xs font-bold text-[#F1F5F9] flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                  iPhone / iPad (Safari)
                </div>
                <p>
                  1. Open this app URL in Safari.
                  <br />
                  2. Tap the <strong className="text-[#F1F5F9]">Share</strong> icon at the bottom
                  bar, scroll down, and tap{' '}
                  <strong className="text-[#F1F5F9]">Add to Home Screen</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="pixel-btn-ghost min-h-[40px] px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    App Link Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy App Link
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="pixel-btn-amber min-h-[40px] px-5 py-2 font-display text-xs font-bold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
