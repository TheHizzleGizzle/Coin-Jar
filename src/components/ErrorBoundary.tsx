import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('Assay Ledger caught boundary error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6">
          <div className="max-w-lg w-full pixel-panel p-6 space-y-4">
            <h1 className="font-display text-xl font-bold text-[#FBBF24]">
              Archive Session Interrupted
            </h1>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Your local catalog records remain safe. Reload the console to continue sorting.
            </p>
            {this.state.message && (
              <p className="text-xs font-mono text-[#94A3B8] pixel-inset p-3 break-words">
                {this.state.message.slice(0, 240)}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pixel-btn-amber px-4 py-2.5 font-display text-xs font-bold cursor-pointer"
            >
              Reload Console
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
