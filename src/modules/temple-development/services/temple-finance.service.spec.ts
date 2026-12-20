import { percentageOf } from './temple-finance.service';

describe('percentageOf', () => {
  it('uses integer arithmetic with half-up rounding to 2 decimals', () => {
    expect(percentageOf('300.30', '900.00')).toBe('33.37'); // 33.3666...
    expect(percentageOf('0.00', '900.00')).toBe('0.00');
    expect(percentageOf('900.00', '900.00')).toBe('100.00');
    expect(percentageOf('1350.00', '900.00')).toBe('150.00'); // over budget
    expect(percentageOf('0.10', '0.30')).toBe('33.33'); // 0.1 / 0.3 without float error
    expect(percentageOf('1.00', '8.00')).toBe('12.50');
    expect(percentageOf('999999999999.99', '999999999999.99')).toBe('100.00');
  });
});
