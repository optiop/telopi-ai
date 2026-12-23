import { dateTimeFormat } from '@grafana/data';

const day = (at: string | number) => dateTimeFormat(at, { format: 'YYYY-MM-DD' });
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When something was asked, in plain words and in the time zone the person chose in Grafana:
 * "today, 10:42", "yesterday, 16:30", "18 December", or "18 December 2025" in another year.
 * `withTime` adds the time to the older ones too.
 */
export function when(at: string, withTime = false, now = Date.now()): string {
  if (Number.isNaN(Date.parse(at))) {
    return '';
  }
  const time = dateTimeFormat(at, { format: 'HH:mm' });
  if (day(at) === day(now)) {
    return `today, ${time}`;
  }
  if (day(at) === day(now - DAY_MS)) {
    return `yesterday, ${time}`;
  }
  const sameYear = day(at).slice(0, 4) === day(now).slice(0, 4);
  const date = dateTimeFormat(at, { format: sameYear ? 'D MMMM' : 'D MMMM YYYY' });
  return withTime ? `${date}, ${time}` : date;
}

/** The same with a capital letter, to stand alone. */
export function whenAlone(at: string): string {
  const text = when(at, true);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
