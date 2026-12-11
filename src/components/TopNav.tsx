import { BookOpen, Camera, FileSpreadsheet, PieChart, Sparkles } from 'lucide-react';

export type ActiveTab = 'scanner' | 'match' | 'ledger' | 'guide' | 'summary';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  totalPieces: number;
  sleeperCount: number;
  onPrimaryScanClick: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: typeof Camera;
}> = [
  { id: 'scanner', label: 'Batch Scanner', mobileLabel: 'Scan', icon: Camera },
  { id: 'match', label: 'Smart Match', mobileLabel: 'Match', icon: Sparkles },
  { id: 'ledger', label: 'Trove Ledger', mobileLabel: 'Ledger', icon: FileSpreadsheet },
  { id: 'guide', label: 'Sleeper Guide', mobileLabel: 'Guide', icon: BookOpen },
  { id: 'summary', label: 'Estate Summary', mobileLabel: 'Summary', icon: PieChart },
];

export function TopNav({
  activeTab,
  onSelectTab,
  totalPieces,
  sleeperCount,
  onPrimaryScanClick,
}: TopNavProps) {
  return (
    <>
      {/* Desktop & Mobile Top Bar (strict 3-zone contract on desktop, 52px compact on mobile) */}
      <header className="sticky top-0 z-30 bg-[#0F141E]/95 backdrop-blur-md border-b-2 border-[#2A3548]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[52px] md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element pixel wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('scanner')}
            className="font-display text-base md:text-lg font-bold tracking-tight text-[#FBBF24] whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 cursor-pointer"
          >
            Assay Ledger
          </button>

          {/* Zone 2: 4 concise single-line text navigation links (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold tracking-wide"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[#FBBF24]'
                      : 'text-[#A8B5C8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px] bg-[#F59E0B]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onPrimaryScanClick}
              className="pixel-btn-amber min-h-[36px] md:min-h-[40px] px-4 py-1.5 font-display text-[11px] md:text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Scan Coin
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (56px height -> total mobile sticky = 108px / 844px = 12.8% < 15% cap) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0F141E]/95 backdrop-blur-md border-t-2 border-[#2A3548] pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeText =
              item.id === 'ledger' && totalPieces > 0
                ? String(totalPieces)
                : item.id === 'guide' && sleeperCount > 0
                  ? `${sleeperCount}`
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  isActive ? 'text-[#FBBF24]' : 'text-[#8B9BB2] hover:text-[#F1F5F9]'
                }`}
              >
                {isActive && (
                  <span aria-hidden="true" className="absolute top-0 inset-x-3 h-[2px] bg-[#F59E0B]" />
                )}
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                <span className="text-[11px] font-semibold mt-0.5 leading-none whitespace-nowrap">
                  {item.mobileLabel}
                  {badgeText ? ` (${badgeText})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
