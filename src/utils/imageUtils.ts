export const MAX_IMAGE_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_DATA_URL_CHARS = 28_000_000; // Covers 20 MB base64-encoded data URLs

/**
 * Resizes and compresses an HTMLCanvasElement or HTMLImageElement into a JPEG
 * data URL. Defaults target ~380KB for instant mobile uploads; accepts up to 20MB
 * when higher limits are passed (automatically stored on server disk).
 */
export function compressSourceToDataUrl(
  source: HTMLImageElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  maxDimension = 1280,
  quality = 0.8,
  maxDataUrlChars = MAX_DATA_URL_CHARS
): { dataUrl: string; mimeType: string } {
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const scale = Math.min(1, maxDimension / Math.max(safeW, safeH));
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable.');
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);

  let currentQuality = quality;
  let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  const softTarget = Math.min(maxDataUrlChars, 445_000);
  while (dataUrl.length > softTarget && currentQuality > 0.5) {
    currentQuality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  }

  if (dataUrl.length > maxDataUrlChars) {
    throw new Error('Image exceeds the 20MB data limit. Please choose a smaller image.');
  }

  return { dataUrl, mimeType: 'image/jpeg' };
}

/**
 * Validates and compresses an image File up to 20MB into a JPEG data URL.
 * Larger images (>450KB) are automatically uploaded to server media storage.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.8
): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error('Image file exceeds the 20MB limit. Please choose a smaller photo.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        try {
          resolve(
            compressSourceToDataUrl(
              img,
              img.width,
              img.height,
              maxDimension,
              quality,
              MAX_DATA_URL_CHARS
            )
          );
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
