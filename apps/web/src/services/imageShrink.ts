// Phone photos are several megabytes: they are scaled down in the browser before they are sent or kept.

/** Longest side and JPEG quality, tried in order until the picture fits. */
const STEPS: [number, number][] = [[2200, 0.85], [1600, 0.75], [1280, 0.7], [1000, 0.65], [800, 0.55]];

export function fitSize(width: number, height: number, longest: number): [number, number] {
  const scale = Math.min(1, longest / Math.max(width, height, 1));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** The picture as a JPEG data URL of at most `maxChars`, or null when the browser cannot make one. */
export async function shrinkImage(file: Blob, maxChars: number): Promise<string | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) return null;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    for (const [longest, quality] of STEPS) {
      [canvas.width, canvas.height] = fitSize(bitmap.width, bitmap.height, longest);
      // JPEG has no transparency: a transparent PNG would turn black.
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= maxChars) return url;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
