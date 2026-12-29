import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Something unexpected happened.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Chapterly ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen surface-app flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl surface-card border p-6 text-center">
            <h1 className="text-lg font-bold mb-2">Unable to display this view</h1>
            <p className="text-sm text-muted mb-5 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2 rounded-full bg-accent text-sm font-semibold transition-colors"
            >
              Reload Chapterly
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
