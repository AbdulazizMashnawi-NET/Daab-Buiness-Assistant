import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../firebase';
import { TRANSLATIONS } from '../i18n/translations';
import { BrandMarkSvg } from '../ui/BrandMark';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestoreInfo: FirestoreErrorInfo | null;
}

function tryParseFirestoreError(message: string): FirestoreErrorInfo | null {
  try {
    const parsed = JSON.parse(message) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && 'operationType' in parsed) {
      return parsed as FirestoreErrorInfo;
    }
    return null;
  } catch {
    return null;
  }
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestoreInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const firestoreInfo = tryParseFirestoreError(error.message);
    return {
      hasError: true,
      errorMessage: firestoreInfo ? firestoreInfo.error : error.message,
      firestoreInfo,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      firestoreInfo: null,
    });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { errorMessage, firestoreInfo } = this.state;
    // Read the language from <html>, not from context: the boundary must render even when a provider is what failed.
    const E = TRANSLATIONS[document.documentElement.lang === 'en' ? 'en' : 'ar'].errorPage;

    return (
      <div className="daab-page min-h-dvh bg-surface text-ink flex items-center justify-center px-[var(--space-4)] py-[var(--space-12)]">
        <section role="alert" className="flex w-full max-w-lg flex-col items-start gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-8)] text-start">
          <BrandMarkSvg width={64} label="دأب" className="text-ink dark:text-logo-cream" />
          <h1 className="font-display text-[24px] font-bold leading-tight">{E.title}</h1>
          <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{E.body}</p>

          {/* Raw details are for developers; people get the plain message above. */}
          {import.meta.env.DEV && (errorMessage || firestoreInfo) && (
            <div dir="ltr" className="w-full break-words rounded-field bg-surface p-[var(--space-3)] text-start font-mono text-[12px] text-ink-muted">
              {errorMessage && <div>{errorMessage}</div>}
              {firestoreInfo && <div>Operation: {firestoreInfo.operationType}</div>}
              {firestoreInfo?.path && <div>Collection path: {firestoreInfo.path}</div>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <button
              type="button"
              onClick={this.handleReset}
              className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center gap-[var(--space-2)] rounded-pill bg-brand px-[var(--space-6)] font-body text-[15px] font-medium text-on-brand"
            >
              <RotateCcw className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              {E.retry}
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill border border-ink px-[var(--space-6)] font-body text-[15px] font-medium text-ink"
            >
              {E.reload}
            </button>
          </div>
        </section>
      </div>
    );
  }
}
