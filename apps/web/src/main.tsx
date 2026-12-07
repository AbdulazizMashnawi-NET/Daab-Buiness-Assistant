import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { LegalPage, legalDocAt } from './screens/LegalPage';
import './index.css';

// Development only: /?gallery shows the design-system components. Tree-shaken from production builds.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery')) : null;
const showGallery = ComponentGallery && new URLSearchParams(window.location.search).has('gallery');
// /privacy and /terms: the policy pages, without the app (no sign-in, no Firebase).
const legalDoc = legalDocAt(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  legalDoc ? (
    <StrictMode>
      <LanguageProvider>
        <ThemeProvider>
          <LegalPage doc={legalDoc} />
        </ThemeProvider>
      </LanguageProvider>
    </StrictMode>
  ) : showGallery && ComponentGallery ? (
    <StrictMode>
      <LanguageProvider>
        <ThemeProvider>
          <Suspense fallback={null}>
            <ComponentGallery />
          </Suspense>
        </ThemeProvider>
      </LanguageProvider>
    </StrictMode>
  ) : (
    <App />
  ),
);
