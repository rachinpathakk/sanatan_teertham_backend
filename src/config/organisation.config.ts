import { registerAs } from '@nestjs/config';

/**
 * Organisation-wide settings used by finance, numbering and reporting.
 *   - timezone: calendar boundaries for monthly/yearly reports and the year in
 *     document numbers (DON-2026-000001).
 *   - currency: the single accounting currency. Donations, expenses and ticket
 *     prices are accepted in this currency only, so totals are never summed
 *     across currencies.
 */
export const organisationConfig = registerAs('organisation', () => ({
  timezone: process.env.ORG_TIMEZONE ?? 'Asia/Kolkata',
  currency: process.env.ORG_CURRENCY ?? 'INR',
}));

export type OrganisationConfig = ReturnType<typeof organisationConfig>;
