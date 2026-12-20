import { DevelopmentStatus } from '../temples.enums';
import { statusExplanation } from './temple-status.rules';

const TODAY = '2026-12-17';

describe('statusExplanation', () => {
  it.each([DevelopmentStatus.OnHold, DevelopmentStatus.UnderRenovation])(
    'needs a description and an effective date for %s',
    (status) => {
      expect(() => statusExplanation(status, {}, TODAY)).toThrow(/description/);
      expect(() =>
        statusExplanation(status, { description: 'Monsoon' }, TODAY),
      ).toThrow(/effectiveDate/);
      expect(
        statusExplanation(
          status,
          {
            description: 'Monsoon',
            effectiveDate: '2026-12-01',
            expectedDate: '2027-01-15',
          },
          TODAY,
        ),
      ).toEqual({
        statusDescription: 'Monsoon',
        statusEffectiveDate: '2026-12-01',
        statusExpectedDate: '2027-01-15',
      });
    },
  );

  it('is optional for the other statuses', () => {
    for (const status of [
      DevelopmentStatus.LandPurchased,
      DevelopmentStatus.WorkStarted,
      DevelopmentStatus.Completed,
    ])
      expect(statusExplanation(status, {}, TODAY)).toEqual({
        statusDescription: null,
        statusEffectiveDate: null,
        statusExpectedDate: null,
      });
  });

  it('checks the dates', () => {
    const change = (input: Parameters<typeof statusExplanation>[1]) => () =>
      statusExplanation(DevelopmentStatus.WorkStarted, input, TODAY);
    expect(change({ effectiveDate: '2026-12-18' })).toThrow(/future/);
    expect(
      change({ effectiveDate: '2026-12-10', expectedDate: '2026-12-09' }),
    ).toThrow(/before/);
    expect(() =>
      statusExplanation(
        DevelopmentStatus.Completed,
        { expectedDate: '2027-01-01' },
        TODAY,
      ),
    ).toThrow(/COMPLETED/);
  });
});
