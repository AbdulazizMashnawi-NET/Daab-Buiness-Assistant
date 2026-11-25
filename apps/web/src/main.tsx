import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import './index.css';

// Development only: /?gallery shows the design-system components. Tree-shaken from production builds.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery')) : null;
const showGallery = ComponentGallery && new URLSearchParams(window.location.search).has('gallery');

createRoot(document.getElementById('root')!).render(
  showGallery && ComponentGallery ? (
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
