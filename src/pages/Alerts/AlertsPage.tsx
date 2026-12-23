import React from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { PageLayoutType } from '@grafana/data';
import { PluginPage } from '@grafana/runtime';
import { Button, useStyles2 } from '@grafana/ui';
import { AlertsProblem, TenantAlerts, listAlerts, underWay } from '../../alerts';
import { ROUTES } from '../../constants';
import { prefixRoute } from '../../utils/utils.routing';
import { AlertDetail } from './AlertDetail';
import { AlertList } from './AlertList';
import { Loading } from './Loading';
import { PageLink, Say, TITLE, alertsUrl, getStyles } from './parts';
import { useLoaded } from './useLoaded';

/** Alerts come and go while the page is open. Reading takes no AI units, and Telopi allows 60 times a minute. */
const WHILE_LOOKING = 30 * 1000;
const OTHERWISE = 60 * 1000;
const again = (list?: TenantAlerts) => (list?.alerts.some((a) => underWay(a.finding)) ? WHILE_LOOKING : OTHERWISE);

function Problem({ problem, retry }: { problem: AlertsProblem; retry: () => void }) {
  switch (problem) {
    case 'not-a-member':
      return (
        <Say icon="lock" title="You cannot see this page">
          It is for people who are members of this organization in Telopi. Ask an owner or admin to invite you, then
          sign in with your Telopi account.
        </Say>
      );
    case 'not-set-up':
      return (
        <Say icon="info-circle" title="Not available">
          This Grafana is not connected to Telopi.
        </Say>
      );
    case 'gone':
      return (
        <Say icon="info-circle" tone="info" title="This page is not ready yet">
          It will show your alerts after Telopi&apos;s next update.
        </Say>
      );
  }
  return (
    <Say
      icon="exclamation-triangle"
      tone="bad"
      title="We could not load your alerts"
      action={
        <Button variant="secondary" icon="sync" onClick={retry}>
          Try again
        </Button>
      }
    >
      Your alerts still run and still reach you. Try again in a moment.
    </Say>
  );
}

export function AlertsView() {
  const s = useStyles2(getStyles);
  const { pathname } = useLocation();
  const key = matchPath(`${prefixRoute(ROUTES.Alerts)}/:key`, pathname)?.params.key;
  const { data, problem, reload } = useLoaded(listAlerts, again);
  const alert = key ? data?.alerts.find((a) => a.key === key) : undefined;
  // Who may no longer see the alerts does not keep the ones read before.
  const list = problem === 'not-a-member' ? undefined : data;

  const old = list && problem && (
    <Say
      icon="exclamation-triangle"
      tone="warning"
      title="We could not update this page"
      action={
        <Button variant="secondary" icon="sync" onClick={reload}>
          Try again
        </Button>
      }
    >
      What you see may be out of date.
    </Say>
  );

  if (list && alert) {
    return (
      <>
        {old && <div className={s.above}>{old}</div>}
        <AlertDetail key={alert.key} alert={alert} list={list} />
      </>
    );
  }
  return (
    <>
      <h1 className={s.title}>{TITLE}</h1>
      <p className={s.intro}>Your alerts of the last 30 days, and what Telopi AI found out about each.</p>
      <div className={s.stack}>
        {old}
        {!list && !problem && <Loading what="your alerts" />}
        {!list && problem && <Problem problem={problem} retry={reload} />}
        {list && key && (
          <Say
            icon="history"
            title="This alert is no longer here"
            action={<PageLink href={alertsUrl()}>All alerts</PageLink>}
          >
            {list.truncated
              ? 'There are more alerts than this page can show, or it is older than 30 days.'
              : 'This page keeps alerts for 30 days.'}
          </Say>
        )}
        {list && !key && <AlertList list={list} />}
      </div>
    </>
  );
}

/**
 * Alerts and findings (PLT-318, ADR-0092 in optiop/gaas): what fired here and what Telopi AI
 * found out about it. It only shows; what changes something is a link to Telopi. It reads the
 * whole address, not a part a route gives: Grafana may make a route of its own for this page.
 */
export function AlertsPage() {
  const s = useStyles2(getStyles);
  return (
    <PluginPage layout={PageLayoutType.Custom}>
      <div className={s.page}>
        <AlertsView />
      </div>
    </PluginPage>
  );
}
