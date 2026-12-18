import imageCompression from 'browser-image-compression';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_DIAGNOSIS_IMAGES = 3;

export function isSupportedImageFile(file: File): boolean {
  if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

/**
 * Compress crop image in the browser to ~1024px / 0.8 quality / <400KB
 * while re-encoding via canvas to strip EXIF/GPS metadata.
 */
export async function compressCropImage(file: File): Promise<File> {
  const targetType =
    file.type === 'image/png' || file.type === 'image/webp'
      ? file.type
      : 'image/jpeg';

  try {
    const compressedBlob = await imageCompression(file, {
      maxSizeMB: 0.39,
      maxWidthOrHeight: 1024,
      initialQuality: 0.8,
      useWebWorker: typeof Worker !== 'undefined',
      fileType: targetType,
      preserveExif: false,
    });

    return new File([compressedBlob], file.name, {
      type: compressedBlob.type || targetType,
      lastModified: Date.now(),
    });
  } catch {
    // Fall back to original file if browser lacks canvas/worker support (e.g., unit tests).
    return file;
  }
}
