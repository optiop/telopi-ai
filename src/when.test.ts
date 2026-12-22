import { when, whenAlone } from './when';

// Local times: the test runs in whatever zone the machine is in.
const at = (y: number, m: number, d: number, h = 10, min = 42) => new Date(y, m - 1, d, h, min).toISOString();
const now = new Date(2026, 11, 22, 12, 0).getTime();

describe('when', () => {
  it.each([
    [at(2026, 12, 22), false, 'today, 10:42'],
    [at(2026, 12, 21, 23, 59), false, 'yesterday, 23:59'],
    [at(2026, 12, 18), false, '18 December'],
    [at(2026, 12, 18), true, '18 December, 10:42'],
    [at(2025, 12, 2), false, '2 December 2025'],
    ['nonsense', false, ''],
  ])('%s', (iso, withTime, text) => {
    expect(when(iso, withTime, now)).toBe(text);
  });

  it('starts with a capital letter when it stands alone', () => {
    expect(whenAlone(new Date().toISOString())).toMatch(/^Today, \d\d:\d\d$/);
  });
});
