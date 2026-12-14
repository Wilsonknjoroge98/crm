/* global describe, test, expect */

const { etDayBoundary } = require('../shared/et_day_range');

describe('etDayBoundary', () => {
  test('a winter day runs midnight to midnight Eastern (UTC-5)', () => {
    expect(etDayBoundary('2026-12-09', false).toISOString()).toBe(
      '2026-12-09T05:00:00.000Z',
    );
    expect(etDayBoundary('2026-12-09', true).toISOString()).toBe(
      '2026-12-10T04:59:59.999Z',
    );
  });

  test('a summer day uses daylight time (UTC-4)', () => {
    expect(etDayBoundary('2026-07-04', false).toISOString()).toBe(
      '2026-07-04T04:00:00.000Z',
    );
    expect(etDayBoundary('2026-07-04', true).toISOString()).toBe(
      '2026-07-05T03:59:59.999Z',
    );
  });

  test('the spring-forward day is 23 hours long', () => {
    const start = etDayBoundary('2026-03-08', false);
    const end = etDayBoundary('2026-03-08', true);
    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-09T03:59:59.999Z');
    expect(end - start + 1).toBe(23 * 3600 * 1000);
  });

  test('the fall-back day is 25 hours long', () => {
    const start = etDayBoundary('2026-11-01', false);
    const end = etDayBoundary('2026-11-01', true);
    expect(end - start + 1).toBe(25 * 3600 * 1000);
  });

  test('an order at 9pm Eastern lands on that Eastern day, not the next', () => {
    // 2026-12-09 21:00 ET = 2026-12-10 02:00 UTC. The old UTC cut put it on Dec 10.
    const order = new Date('2026-12-10T02:00:00.000Z');
    expect(order >= etDayBoundary('2026-12-09', false)).toBe(true);
    expect(order <= etDayBoundary('2026-12-09', true)).toBe(true);
    expect(order >= etDayBoundary('2026-12-10', false)).toBe(false);
  });

  test('no date is null, a bad date is undefined', () => {
    expect(etDayBoundary(undefined, false)).toBeNull();
    expect(etDayBoundary('', true)).toBeNull();
    expect(etDayBoundary('2026-13-01', false)).toBeUndefined();
    expect(etDayBoundary('2026-02-30', false)).toBeUndefined();
    expect(etDayBoundary('Dec 9', true)).toBeUndefined();
    expect(etDayBoundary(['2026-12-09'], true)).toBeUndefined();
  });
});
