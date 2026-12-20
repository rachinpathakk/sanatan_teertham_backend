/** Resolves the URL of a public media file, or null when there is none (MediaService.urlOf). */
export type MediaUrl = (
  media: { id: string; storageKey: string } | null | undefined,
) => string | null;
