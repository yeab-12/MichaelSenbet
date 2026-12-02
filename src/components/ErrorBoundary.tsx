import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error) {
    console.error('[UI ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F7FB] dark:bg-[#0C1425] p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm">
            <div className="mx-auto mb-4 w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              ችግር አጋጥሟል / Something went wrong
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-sm font-semibold hover:opacity-90 transition"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Page / ገጹን አድስ
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
