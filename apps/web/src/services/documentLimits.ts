/** Shared by the browser and the server. */
export const DOCUMENT_LIMITS = {
  fileBytes: 15 * 1024 * 1024,
  pages: 10,
  /** All pages together: 15 MB of files once encoded. */
  base64Chars: 21_000_000,
};
