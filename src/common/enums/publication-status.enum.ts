/**
 * Whether a record is on the website. There are no drafts: a record is
 * PUBLISHED when it is created. ARCHIVED is a hidden record from before that
 * (unfinished or archived then); an administrator can restore or delete it.
 * Public APIs only ever return PUBLISHED records.
 */
export enum PublicationStatus {
  Published = 'PUBLISHED',
  Archived = 'ARCHIVED',
}
