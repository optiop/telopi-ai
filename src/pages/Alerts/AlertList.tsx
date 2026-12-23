import React from 'react';
import { Icon, LinkButton, useStyles2 } from '@grafana/ui';
import { IconName } from '@grafana/data';
import { TenantAlert, TenantAlerts } from '../../alerts';
import { telopiPanelPage } from '../../telopiPanel';
import { when } from '../../when';
import { PageLink, Say, StateBadge, Words, alertsUrl, getStyles, rulesUrl } from './parts';
import { Tone, duration, inShort } from './words';

const ICONS: Record<Tone, IconName> = {
  found: 'ai-sparkle',
  busy: 'clock-nine',
  unknown: 'question-circle',
  none: 'minus',
};

function Row({ alert, sayOff }: { alert: TenantAlert; sayOff: boolean }) {
  const s = useStyles2(getStyles);
  const short = inShort(alert);
  const lasted = duration(alert.startsAt, alert.endsAt);
  return (
    <li>
      <a className={s.row} href={alertsUrl(alert.key)}>
        <div className={s.grow}>
          <div className={s.rowHead}>
            <span className={s.name}>{alert.name}</span>
            <StateBadge firing={alert.firing} />
            <span className={s.small}>
              {alert.firing ? `for ${lasted}` : `${when(alert.startsAt, true)}, for ${lasted}`}
            </span>
          </div>
          {alert.summary && <p className={s.muted}>{alert.summary}</p>}
          {(sayOff || alert.finding || alert.notInvestigated !== 'off') && (
            <p className={s.short}>
              <Icon name={ICONS[short.tone]} className={short.tone === 'found' ? s.info : s.plain} aria-hidden="true" />
              <span className={short.tone === 'found' ? s.clamp : s.small}>
                <Words>{short.text}</Words>
              </span>
            </p>
          )}
        </div>
        <Icon name="angle-right" className={s.plain} aria-hidden="true" />
      </a>
    </li>
  );
}

function Group({ title, alerts, sayOff }: { title: string; alerts: TenantAlert[]; sayOff: boolean }) {
  const s = useStyles2(getStyles);
  if (!alerts.length) {
    return null;
  }
  return (
    <section aria-label={title}>
      <h2 className={s.heading}>{title}</h2>
      <ul className={`${s.box} ${s.list}`}>
        {alerts.map((a) => (
          <Row key={a.key} alert={a} sayOff={sayOff} />
        ))}
      </ul>
    </section>
  );
}

export function AlertList({ list }: { list: TenantAlerts }) {
  const s = useStyles2(getStyles);
  const { alerts, investigations } = list;
  if (!list.receiving) {
    return (
      <Say
        icon="info-circle"
        tone="info"
        title="This page is not ready yet"
        action={<PageLink href={rulesUrl()}>See your alert rules</PageLink>}
      >
        Telopi does not get this Grafana&apos;s alerts yet. Your alert rules still run.
      </Say>
    );
  }
  return (
    <>
      {!investigations && (
        <Say
          icon="info-circle"
          tone="info"
          title="Telopi AI does not look at your alerts"
          action={
            <LinkButton
              variant="secondary"
              icon="external-link-alt"
              href={telopiPanelPage('investigations')}
              target="_blank"
              rel="noreferrer"
            >
              Open Telopi
            </LinkButton>
          }
        >
          You see your alerts, but nobody looks for their cause. The owner of your organization can switch this on in
          Telopi. Each alert it looks at takes one AI unit.
        </Say>
      )}
      {!alerts.length && (
        <Say
          icon="check-circle"
          tone="good"
          title="No alerts in the last 30 days"
          action={<PageLink href={rulesUrl()}>See your alert rules</PageLink>}
        >
          {investigations
            ? 'When an alert fires, it shows here with what Telopi AI found out about it.'
            : 'When an alert fires, it shows here.'}
        </Say>
      )}
      <Group title="Firing now" alerts={alerts.filter((a) => a.firing)} sayOff={investigations} />
      <Group title="Last 30 days" alerts={alerts.filter((a) => !a.firing)} sayOff={investigations} />
      {list.truncated && <p className={s.small}>These are {alerts.length} of your alerts. Older ones are not shown.</p>}
    </>
  );
}
