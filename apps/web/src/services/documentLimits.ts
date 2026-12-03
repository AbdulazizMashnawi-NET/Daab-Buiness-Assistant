/** Shared by the browser and the server. */
export const DOCUMENT_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  /** The same file once encoded. */
  base64Chars: 13_981_016,
  /** A picture that unpacks into more pixels than this is refused before it is opened. */
  imagePixels: 50_000_000,
};
