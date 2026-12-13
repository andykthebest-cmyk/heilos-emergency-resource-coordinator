import { describe, expect, it } from 'vitest';
import { formatNumber, titleCase } from './format';

describe('format helpers', () => {
  it('formats numeric values using Indian grouping', () => {
    expect(formatNumber(123456)).toBe('1,23,456');
  });
  it('converts underscored statuses into labels', () => {
    expect(titleCase('partially_fulfilled')).toBe('Partially Fulfilled');
  });
});
