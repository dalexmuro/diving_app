/**
 * Client-side QR code decoder from an image File (screenshot or photo).
 * Runs 100% locally in the browser canvas — the image is NEVER uploaded or saved.
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image'));
      el.src = objectUrl;
    });

    const { default: jsQR } = await import('jsqr');

    // Try multiple resolutions so both huge phone screenshots and small crops decode reliably
    const maxDims = [Math.max(img.naturalWidth, img.naturalHeight), 1200, 720];
    const tried = new Set<number>();

    for (const maxDim of maxDims) {
      const scale =
        maxDim > 0 && Math.max(img.naturalWidth, img.naturalHeight) > maxDim
          ? maxDim / Math.max(img.naturalWidth, img.naturalHeight)
          : 1;
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      if (tried.has(width)) continue;
      tried.add(width);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const imageData = ctx.getImageData(0, 0, width, height);
      const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
      if (result?.data?.trim()) {
        return result.data.trim();
      }
    }

    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isValidFfessmUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'licence.ffessm.fr' || u.hostname.endsWith('.ffessm.fr'))
    );
  } catch {
    return false;
  }
}
