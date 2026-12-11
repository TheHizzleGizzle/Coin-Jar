import {
  BookOpen,
  Camera,
  FileSpreadsheet,
  LayoutDashboard,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';

export type ActiveTab = 'portfolio' | 'scanner' | 'match' | 'ledger' | 'guide';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  totalPieces: number;
  sleeperCount: number;
  onPrimaryScanClick: () => void;
  onOpenOptions: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: typeof Camera;
}> = [
  { id: 'portfolio', label: 'Portfolio', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'scanner', label: 'Batch Scanner', mobileLabel: 'Scan', icon: Camera },
  { id: 'match', label: 'Smart Match', mobileLabel: 'Match', icon: Sparkles },
  { id: 'ledger', label: 'Trove Ledger', mobileLabel: 'Ledger', icon: FileSpreadsheet },
  { id: 'guide', label: 'Sleeper Guide', mobileLabel: 'Guide', icon: BookOpen },
];

export function TopNav({
  activeTab,
  onSelectTab,
  totalPieces,
  sleeperCount,
  onPrimaryScanClick,
  onOpenOptions,
}: TopNavProps) {
  return (
    <>
      {/* Desktop & Mobile Top Bar (strict 3-zone contract on desktop, 52px compact on mobile) */}
      <header className="sticky top-0 z-30 console-chrome backdrop-blur-xl border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[52px] md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-element display wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('portfolio')}
            className="font-display text-base md:text-xl font-bold tracking-tight theme-accent-text whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 cursor-pointer"
          >
            Mimi’s Keepsake Co.
          </button>

          {/* Zone 2: 5 concise single-line text navigation links (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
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
                      ? 'theme-accent-text font-semibold'
                      : 'text-[#A8B5C8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Options trigger + primary Scan Coin CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenOptions}
              aria-label="Open themes and options"
              title="Themes & Options"
              className="pixel-btn-ghost min-h-[36px] min-w-[36px] md:min-h-[40px] md:px-3 flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span className="hidden lg:inline">Options</span>
            </button>
            <button
              type="button"
              onClick={onPrimaryScanClick}
              className="pixel-btn-amber min-h-[36px] md:min-h-[40px] px-3.5 md:px-4 py-1.5 font-display text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Scan Coin
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (56px height -> total mobile sticky = 108px / 844px = 12.8% < 15% cap) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 console-chrome backdrop-blur-xl border-t pb-safe"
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
                  isActive ? 'theme-accent-text' : 'text-[#8B9BB2] hover:text-[#F1F5F9]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2px]"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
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
