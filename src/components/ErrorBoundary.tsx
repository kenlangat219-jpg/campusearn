import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        readable = `${parsed.operationType || 'Operation'} failed on ${parsed.path || 'record'}: ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white border border-[#E5E7EB] rounded p-6">
            <h2 className="font-display text-[20px] font-bold text-[#0A2540]">
              Hitilafu imetokea kwenye ukurasa huu
            </h2>
            <p className="mt-2 text-[14px] text-gray-600 leading-snug break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-5 h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] transition-colors cursor-pointer"
            >
              Retry View
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
