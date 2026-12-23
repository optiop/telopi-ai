import { TenantAlert, TenantAlerts, underWay } from '../../alerts';
import { when } from '../../when';

const MINUTE = 60 * 1000;
const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** How long, in one unit or two: "4 minutes", "1 hour 20 minutes", "3 days"; until now without `to`. */
export function duration(from: string, to?: string): string {
  const minutes = Math.floor(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / MINUTE);
  if (!(minutes >= 1)) {
    return 'less than a minute';
  }
  if (minutes < 60) {
    return many(minutes, 'minute');
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return many(hours, 'hour') + (minutes % 60 ? ` ${many(minutes % 60, 'minute')}` : '');
  }
  return many(Math.floor(hours / 24), 'day');
}

export type Tone = 'found' | 'busy' | 'unknown' | 'none';

/**
 * When it fired, Telopi AI was looking at another alert of the same rule, which may be about
 * another service: what it found then is not to be shown as this alert's own.
 */
export const standsIn = (alert: TenantAlert) => alert.notInvestigated === 'under_way' && Boolean(alert.finding);

/** The line below an alert in the list: what Telopi AI found, or why there is nothing. */
export function inShort(alert: TenantAlert): { tone: Tone; text: string } {
  const { finding: f, notInvestigated } = alert;
  if (notInvestigated === 'recent') {
    // Skipped by its rule: what was looked at may be about another service.
    return {
      tone: 'none',
      text: 'Not looked at: Telopi AI looked at an alert of the same rule in the 6 hours before.',
    };
  }
  const other = standsIn(alert);
  if (underWay(f)) {
    return other
      ? {
          tone: 'busy',
          text: 'Telopi AI is looking at another alert of the same rule, maybe about another service. This one is not looked at separately.',
        }
      : { tone: 'busy', text: 'Telopi AI is still looking.' };
  }
  switch (f?.status) {
    case 'succeeded':
      if (f.confidence === 'none') {
        return {
          tone: 'unknown',
          text: other
            ? 'Telopi AI looked at another alert of the same rule and did not find the cause.'
            : 'Telopi AI looked and did not find the cause.',
        };
      }
      return {
        tone: 'found',
        text: (other ? 'About another alert of the same rule: ' : '') + (f.cause || 'Telopi AI looked at it.'),
      };
    case 'failed':
      return {
        tone: 'unknown',
        text: other
          ? 'Not looked at: Telopi AI was looking at another alert of the same rule and could not finish.'
          : 'Telopi AI could not finish.',
      };
    case 'gone':
      return {
        tone: 'none',
        text: other
          ? 'Not looked at: what Telopi AI found about another alert of the same rule is no longer kept.'
          : 'What Telopi AI found is no longer kept.',
      };
  }
  switch (notInvestigated) {
    case 'off':
      return { tone: 'none', text: 'Not looked at: AI was off.' };
    case 'daily_limit':
      return { tone: 'none', text: 'Not looked at: there were too many alerts that day.' };
    case 'ai_units':
      return { tone: 'none', text: 'Not looked at: your AI units were used up.' };
    case 'under_way':
      return { tone: 'none', text: 'Not looked at: somebody was asking Telopi AI about it.' };
  }
  return { tone: 'none', text: 'Telopi AI has nothing about this alert.' };
}

/** The labels that say best what an alert is about, the best first, and what the page calls them. */
const ABOUT: Array<[string, string]> = [
  ['service', 'Service'],
  ['service_name', 'Service'],
  ['site', 'Website'],
  ['website', 'Website'],
  ['container', 'Program'],
  ['deployment', 'Program'],
  ['pod', 'Program'],
  ['node', 'Server'],
  ['host', 'Server'],
  ['instance', 'Address'],
];

export function about(labels: Record<string, string>): [string, string] | undefined {
  const found = ABOUT.find(([label]) => Object.hasOwn(labels, label) && labels[label]);
  return found && [found[1], labels[found[0]]];
}

/** "New ones come on 1 January.", only where that is still ahead for the month the alert fired in. */
export function nextUnits(alert: TenantAlert, { nextMonth }: TenantAlerts): string {
  const next = new Date(nextMonth);
  if (Number.isNaN(next.getTime()) || next.getTime() < Date.now()) {
    return '';
  }
  const began = new Date(next);
  began.setUTCMonth(began.getUTCMonth() - 1);
  return Date.parse(alert.startsAt) >= began.getTime() ? ` New ones come on ${when(nextMonth)}.` : '';
}
