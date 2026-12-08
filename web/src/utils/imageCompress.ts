/**
 * Browser-side image compression and thumbnail generation using <canvas>.
 * Keeps R2 storage and mobile uploads fast (~250-350 KB full + ~25 KB thumb)
 * while preserving crisp detail for underwater species identification.
 */
async function renderResizedBlob(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number,
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const maxSide = Math.max(srcW, srcH, 1);
  const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0, width, height);

  const webpBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', quality),
  );
  if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
    return { blob: webpBlob, mimeType: 'image/webp', ext: 'webp' };
  }

  const jpegBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );
  if (jpegBlob && jpegBlob.size > 0) {
    return { blob: jpegBlob, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  throw new Error('Failed to encode compressed image');
}

export async function compressDivePhoto(
  file: File,
): Promise<{ mainFile: File; thumbFile: File }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image file'));
      el.src = objectUrl;
    });

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'dive-photo';
    const [main, thumb] = await Promise.all([
      renderResizedBlob(img, 1600, 0.82),
      renderResizedBlob(img, 360, 0.75),
    ]);

    return {
      mainFile: new File([main.blob], `${baseName}.${main.ext}`, { type: main.mimeType }),
      thumbFile: new File([thumb.blob], `${baseName}.thumb.${thumb.ext}`, { type: thumb.mimeType }),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
