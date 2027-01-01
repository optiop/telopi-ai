import React, { ReactNode, useCallback } from 'react';
import { Button, Icon, LinkButton, useStyles2 } from '@grafana/ui';
import { Confidence, Finding, TenantAlert, TenantAlerts, readFinding, underWay } from '../../alerts';
import { telopiPanelPage } from '../../telopiPanel';
import { when, whenAlone } from '../../when';
import { Block, readAnswer } from './answer';
import {
  Badge,
  ButtonLink,
  PageLink,
  Say,
  StateBadge,
  Words,
  alertsUrl,
  askUrl,
  getStyles,
  rulesUrl,
  serviceUrl,
} from './parts';
import { Loading } from './Loading';
import { useLoaded } from './useLoaded';
import { about, duration, nextUnits, standsIn } from './words';

const SURE: Record<Confidence, ReactNode> = {
  high: <Badge tone="good">Quite sure</Badge>,
  medium: <Badge tone="plain">Fairly sure</Badge>,
  low: <Badge tone="plain">Not sure</Badge>,
  none: <Badge tone="plain">No cause found</Badge>,
};

/** Telopi AI's own headings in plainer words; the second is for when it found no cause. */
const TITLES: Record<string, [string, string]> = {
  'root cause': ['Likely cause', 'What it can say'],
  evidence: ['What it saw', 'What it checked'],
  'recent deploys': ['New versions before it', 'New versions before it'],
  'what to do': ['What to do', 'What to do'],
  'what is still unknown': ['Still unknown', 'Still unknown'],
};

function Piece({ block }: { block: Block }) {
  if (block.kind === 'code') {
    return <pre>{block.lines.join('\n')}</pre>;
  }
  if (block.kind === 'text') {
    return (
      <p>
        <Words>{block.lines.join(' ')}</Words>
      </p>
    );
  }
  const items = block.lines.map((l, i) => (
    <li key={i}>
      <Words>{l}</Words>
    </li>
  ));
  return block.kind === 'steps' ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
}

function Found({ finding }: { finding: Finding }) {
  const s = useStyles2(getStyles);
  const none = finding.confidence === 'none';
  const parts = readAnswer(finding.answer);
  const looked =
    finding.finishedAt &&
    `Looked at ${when(finding.startedAt, true)}, for ${duration(finding.startedAt, finding.finishedAt)}. `;
  return (
    <section className={s.box} aria-label="What Telopi AI found">
      <div className={s.findingHead}>
        <Icon name="ai-sparkle" size="lg" className={s.info} aria-hidden="true" />
        <h2>What Telopi AI found</h2>
        {finding.confidence && SURE[finding.confidence]}
      </div>
      <div className={s.findingBody}>
        {parts.map((p, i) => {
          const title = TITLES[p.title.toLowerCase()]?.[none ? 1 : 0] ?? p.title;
          return (
            <div key={i}>
              {title && <h3>{title}</h3>}
              {p.blocks.map((b, j) => (
                <Piece key={j} block={b} />
              ))}
            </div>
          );
        })}
        {!parts.length && (
          <p>
            <Words>{finding.cause || 'It gave no answer.'}</Words>
          </p>
        )}
      </div>
      <p className={s.findingFoot}>{looked}Telopi AI can be wrong. Please check before you change anything.</p>
    </section>
  );
}

const GONE = (
  <Say icon="history" title="What Telopi AI found is no longer kept">
    A finding is deleted 30 days after Telopi AI looked.
  </Say>
);

/** Reads the whole answer; the list has only the cause. */
function Answer({ id }: { id: string }) {
  const { data, problem, reload } = useLoaded(useCallback(() => readFinding(id), [id]));
  if (problem === 'not-a-member' || problem === 'not-set-up') {
    return (
      <Say icon="lock" title="You can no longer see this">
        Only members of this organization in Telopi can. Ask an owner or admin.
      </Say>
    );
  }
  if (data?.status === 'gone' || problem === 'gone') {
    return GONE;
  }
  if (data) {
    return <Found finding={data} />;
  }
  if (problem) {
    return (
      <Say
        icon="exclamation-triangle"
        tone="bad"
        title="We could not load what Telopi AI found"
        action={
          <Button variant="secondary" icon="sync" onClick={reload}>
            Try again
          </Button>
        }
      >
        It is still there. Try again in a moment.
      </Say>
    );
  }
  return <Loading what="what Telopi AI found" />;
}

const NOT_LOOKED = 'Telopi AI did not look at this alert';

function Outcome({ alert, list }: { alert: TenantAlert; list: TenantAlerts }) {
  const { finding: f, notInvestigated } = alert;
  if (notInvestigated === 'recent') {
    const first = f && list.alerts.find((a) => a.finding?.id === f.id && !a.notInvestigated);
    const see =
      f && f.status !== 'gone' ? (
        first ? (
          <PageLink href={alertsUrl(first.key)}>See what it found then</PageLink>
        ) : (
          <PageLink out href={telopiPanelPage(`investigations/${f.id}`)}>
            See what it found then
          </PageLink>
        )
      ) : undefined;
    return (
      <Say icon="history" title={NOT_LOOKED} action={see}>
        It looked at an alert of the same rule in the 6 hours before this one. The cause can be the same, but it may be
        about another service.
      </Say>
    );
  }
  const other = standsIn(alert);
  if (f && underWay(f)) {
    return other ? (
      <Say icon="clock-nine" tone="info" title="Telopi AI is looking at another alert of the same rule">
        That one may be about another service. This one is not looked at separately. It started{' '}
        {when(f.startedAt, true)} and needs up to 15 minutes. This page changes by itself when it is done.
      </Say>
    ) : (
      <Say icon="clock-nine" tone="info" title="Telopi AI is still looking">
        It started {when(f.startedAt, true)} and needs up to 15 minutes. This page changes by itself when it is done.
      </Say>
    );
  }
  switch (f?.status) {
    case 'succeeded':
      return <Answer key={f.id} id={f.id} />;
    case 'gone':
      return other ? (
        <Say icon="history" title={NOT_LOOKED}>
          It looked at another alert of the same rule, which may have been about another service. What it found then is
          no longer kept.
        </Say>
      ) : (
        GONE
      );
    case 'failed':
      return (
        <Say
          icon="exclamation-triangle"
          tone="warning"
          title={other ? NOT_LOOKED : 'Telopi AI could not finish'}
          action={
            <LinkButton
              variant="secondary"
              icon="external-link-alt"
              href={telopiPanelPage('investigations')}
              target="_blank"
              rel="noreferrer"
            >
              {other ? 'Ask in Telopi' : 'Ask again in Telopi'}
            </LinkButton>
          }
        >
          {other
            ? 'It was looking at another alert of the same rule, which may be about another service, and could not finish. An owner or admin can ask about this one in Telopi. That takes one AI unit.'
            : 'Something went wrong on the way. An owner or admin can ask it again in Telopi. That takes one AI unit.'}
        </Say>
      );
  }
  switch (notInvestigated) {
    case 'ai_units':
      return (
        <Say
          icon="info-circle"
          title={NOT_LOOKED}
          action={
            <PageLink out href={telopiPanelPage('usage')}>
              See your AI units
            </PageLink>
          }
        >
          Your plan&apos;s AI units were used up when it fired.{nextUnits(alert, list)}
        </Say>
      );
    case 'daily_limit':
      return (
        <Say icon="info-circle" title={NOT_LOOKED}>
          It had already looked at as many alerts as it may in 24 hours.
        </Say>
      );
    case 'under_way':
      return (
        <Say
          icon="info-circle"
          title={NOT_LOOKED}
          action={
            <PageLink out href={telopiPanelPage('investigations')}>
              See the questions in Telopi
            </PageLink>
          }
        >
          When it fired, somebody in your organization was already asking Telopi AI about it.
        </Say>
      );
    case 'off':
      return (
        <Say icon="info-circle" title={NOT_LOOKED}>
          {list.investigations
            ? 'This was switched off when it fired. It is on now, for new alerts.'
            : 'This is switched off. The owner of your organization can switch it on in Telopi.'}
        </Say>
      );
  }
  return (
    <Say icon="info-circle" title="Telopi AI has nothing about this alert">
      We do not know of a time when it looked at this alert.
    </Say>
  );
}

export function AlertDetail({ alert, list }: { alert: TenantAlert; list: TenantAlerts }) {
  const s = useStyles2(getStyles);
  const subject = about(alert.labels);
  const facts: Array<[string, string]> = [
    [alert.firing ? 'Firing since' : 'Started', whenAlone(alert.startsAt)],
    [alert.firing ? 'For' : 'Lasted', duration(alert.startsAt, alert.endsAt)],
    ...(alert.severity
      ? [['How bad', alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1)] as [string, string]]
      : []),
    ...(subject ? [subject] : []),
  ];
  const service = alert.labels.service || alert.labels.service_name;
  const own = alert.finding?.status === 'succeeded' && alert.notInvestigated !== 'recent' ? alert.finding : undefined;
  return (
    <>
      <div className={s.titleRow}>
        <h1 className={s.title}>{alert.name}</h1>
        <StateBadge firing={alert.firing} />
      </div>
      {alert.summary && <p className={s.intro}>{alert.summary}</p>}
      <dl className={s.facts}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className={s.actions}>
        {service && (
          <ButtonLink icon="apps" href={serviceUrl(alert, service)}>
            {`Open ${service} on the dashboard`}
          </ButtonLink>
        )}
        <ButtonLink variant="secondary" icon="ai-sparkle" href={askUrl(alert, subject?.[1])}>
          Ask Telopi AI about this alert
        </ButtonLink>
      </div>
      <div className={s.stack}>
        {own && standsIn(alert) && (
          <Say icon="info-circle" tone="info" title="This is about another alert of the same rule">
            Telopi AI was already looking at that one when this alert fired, so it did not look again. The cause can be
            the same, but it may be about another service.
          </Say>
        )}
        <Outcome alert={alert} list={list} />
        <div className={s.links}>
          {own && (
            <PageLink out href={telopiPanelPage(`investigations/${own.id}`)}>
              See every step in Telopi
            </PageLink>
          )}
          <PageLink href={rulesUrl(alert.name)}>Open the alert rule</PageLink>
          {own && (
            <PageLink out href={telopiPanelPage('tickets/new')}>
              Ask for an engineer
            </PageLink>
          )}
          <PageLink href={alertsUrl()}>All alerts</PageLink>
        </div>
      </div>
    </>
  );
}
