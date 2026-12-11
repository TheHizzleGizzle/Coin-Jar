import { useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import type { DemoInventorySummary } from '../utils/vaultHierarchy';

interface DemoDataBannerProps {
  demoSummary: DemoInventorySummary;
  onClearDemoData: () => void;
  compact?: boolean;
}

export function DemoDataBanner({
  demoSummary,
  onClearDemoData,
  compact = false,
}: DemoDataBannerProps) {
  const [confirming, setConfirming] = useState(false);

  if (!demoSummary.hasAny) return null;

  return (
    <section
      aria-label="Sample demo data notice"
      className={`rounded-2xl border border-[#F59E0B]/45 bg-[#1C160C]/90 backdrop-blur-md shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        compact ? 'px-4 py-3' : 'px-5 py-3.5'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-[#F59E0B]/18 border border-[#F59E0B]/40 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <Sparkles className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-display font-bold text-[#FEF3C7]">
            Sample Demo Vault Active
          </div>
          <p className="text-xs text-[#E2E8F0]/85 leading-snug mt-0.5">
            {demoSummary.coinPieceCount.toLocaleString()} demo coins across{' '}
            {demoSummary.batchCount} sample {demoSummary.batchCount === 1 ? 'box' : 'boxes'} are
            pre-loaded for preview. Clear them anytime to start your real archive (your own coins
            stay safe).
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => {
                onClearDemoData();
                setConfirming(false);
              }}
              className="min-h-[38px] rounded-xl px-3.5 py-1.5 bg-[#EF4444] hover:bg-[#DC2626] text-white font-display text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Confirm Clear Demo
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[38px] rounded-xl px-3 py-1.5 bg-white/10 hover:bg-white/18 text-xs font-semibold text-[#E2E8F0] whitespace-nowrap transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-[38px] rounded-xl px-3.5 py-1.5 bg-[#F59E0B]/20 hover:bg-[#EF4444] border border-[#F59E0B]/60 hover:border-[#EF4444] text-[#FEF3C7] hover:text-white font-display text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear All Demo Data
          </button>
        )}
      </div>
    </section>
  );
}
