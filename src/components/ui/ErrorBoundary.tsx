import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
  onReset?: () => void;
  resetLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * DESIGN.md-compliant ErrorBoundary so no unexpected runtime crash
 * can ever render a silent blank screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error while rendering this screen.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[PillSync ErrorBoundary:${this.props.scope || 'app'}]`, error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex-1 min-h-full bg-[#F7F8F6] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 space-y-4">
          <div className="w-12 h-12 rounded-[16px] bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h2 className="text-[17px] font-semibold text-[#111817]">
              Something interrupted this screen
            </h2>
            <p className="text-[14px] text-[#5A6B68] leading-snug">
              Your saved prescriptions are safe. Tap below to reload this view.
            </p>
            {this.state.errorMessage && (
              <p className="text-[12px] text-[#B91C1C] bg-[#FEE2E2] rounded-[12px] px-3 py-2 mt-2 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="w-full h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[16px] text-[15px] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
            <span>{this.props.resetLabel || 'Reload Screen'}</span>
          </button>
        </div>
      </div>
    );
  }
}
