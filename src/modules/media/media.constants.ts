/** Storage disk names (see MediaModule). */
export const PUBLIC_DISK = 'public';
export const PRIVATE_DISK = 'private';

export const IMAGE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];
export const DOCUMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

/** Public website documents: PDF only. */
export const PUBLIC_DOCUMENT_CONTENT_TYPES = ['application/pdf'];

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

/** Website videos: MP4 (H.264/H.265), WebM and QuickTime (iPhone .mov). */
export const VIDEO_CONTENT_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
];
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
/** How long a video upload may take end to end (slow connections, 200 MB). */
export const VIDEO_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;

const ascii = (bytes: Buffer, start: number, end: number): string =>
  bytes.subarray(start, end).toString('latin1');

/**
 * Recognises a video from its first bytes (the storage package's built-in
 * signatures cover images and PDF only). ISO base media files (MP4, MOV) start
 * with a box size then "ftyp" and a brand; WebM is an EBML file whose DocType
 * is "webm". Image brands (AVIF, HEIC) are left to the built-in detection.
 */
export function detectVideoContentType(bytes: Buffer): string | undefined {
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12);
    if (brand === 'qt  ') return 'video/quicktime';
    if (
      ['avif', 'avis', 'heic', 'heix', 'heim', 'heis', 'mif1', 'msf1'].includes(
        brand,
      )
    )
      return undefined;
    return 'video/mp4';
  }
  if (
    bytes.length >= 4 &&
    bytes.readUInt32BE(0) === 0x1a45dfa3 &&
    bytes.includes('webm', 4, 'latin1')
  ) {
    return 'video/webm';
  }
  return undefined;
}
