import { describe, expect, it } from 'vitest';
import { validateBackup, toCsv } from './db';
import { createDemoState } from './demo';

describe('local backup validation', () => {
  it('accepts the supported schema', () => {
    expect(validateBackup(createDemoState()).schemaVersion).toBe(1);
  });
  it('rejects unsupported schema versions', () => {
    expect(() => validateBackup({ schemaVersion: 99 })).toThrow('Unsupported backup version');
  });
  it('rejects inventory quantities exceeding total stock', () => {
    const backup = createDemoState();
    backup.resources[0].availableQuantity = backup.resources[0].quantity + 1;
    expect(() => validateBackup(backup)).toThrow('Invalid quantity');
  });
  it('rejects duplicate resource IDs', () => {
    const backup = createDemoState();
    backup.resources[1].id = backup.resources[0].id;
    expect(() => validateBackup(backup)).toThrow('Duplicate resource IDs');
  });
  it('rejects coordinates outside geographic bounds', () => {
    const backup = createDemoState();
    backup.resources[0].coordinates = { lat: 95, lon: 78 };
    expect(() => validateBackup(backup)).toThrow('Invalid coordinates');
  });
});

describe('CSV export', () => {
  it('quotes values and escapes embedded quotes', () => {
    expect(toCsv([{ name: 'Water "A"', count: 3 }], ['name', 'count'])).toBe('"name","count"\r\n"Water ""A""","3"');
  });
  it('preserves empty values as quoted empty fields', () => {
    expect(toCsv([{ name: null }], ['name'])).toBe('"name"\r\n""');
  });
  it('neutralises spreadsheet formula prefixes in text fields', () => {
    expect(toCsv([{ name: '=SUM(1,2)' }], ['name'])).toBe("\"name\"\r\n\"'=SUM(1,2)\"");
  });
});
