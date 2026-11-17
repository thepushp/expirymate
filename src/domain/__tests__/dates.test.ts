import {
  addDays,
  addMonths,
  daysBetween,
  displayDate,
  isValidDate,
  localDateOf,
  localDateTime,
} from '../dates';

describe('dates', () => {
  it('validates calendar dates', () => {
    expect(isValidDate('2026-10-16')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2100-02-29')).toBe(false);
    expect(isValidDate('2000-02-29')).toBe(true);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('2026-1-1')).toBe(false);
    expect(isValidDate('')).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });

  it('counts days across month, year and leap boundaries', () => {
    expect(daysBetween('2026-01-31', '2026-02-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
    expect(daysBetween('2026-10-16', '2026-10-09')).toBe(-7);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(daysBetween('2028-01-01', '2029-01-01')).toBe(366);
  });

  it('adds days across boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-10-16', -7)).toBe('2026-10-09');
  });

  it('is not affected by DST transitions', () => {
    // Europe/US DST changes happen in March and late Oct/Nov; day arithmetic must stay whole.
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-11-01', '2026-11-02')).toBe(1);
  });

  it('derives the local calendar date and local times', () => {
    expect(localDateOf(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(localDateOf(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
    const d = localDateTime('2026-10-20', 9, 30);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2026, 9, 20, 9, 30,
    ]);
  });

  it('formats for display', () => {
    expect(displayDate('2026-10-06')).toBe('6 Oct 2026');
  });

  it('adds calendar months and clamps to the end of shorter months', () => {
    expect(addMonths('2026-10-16', 1)).toBe('2026-11-16');
    expect(addMonths('2026-10-16', 3)).toBe('2027-01-16');
    expect(addMonths('2026-10-16', 12)).toBe('2027-10-16');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-28');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
  });
});
