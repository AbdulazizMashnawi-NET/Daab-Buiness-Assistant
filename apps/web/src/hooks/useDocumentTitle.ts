import { useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

/** Sets the browser tab title to «دأب — {page}» / «Daab — {page}» while the screen is shown. */
export function useDocumentTitle(page?: string) {
  const { t } = useLanguage();
  useEffect(() => {
    document.title = t.ui.pageTitle(page);
  }, [t, page]);
}
