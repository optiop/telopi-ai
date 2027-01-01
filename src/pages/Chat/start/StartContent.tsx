import React, { ReactNode } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2, IconName, locationUtil } from '@grafana/data';
import { config } from '@grafana/runtime';
import { Button, Icon, LinkButton, useStyles2 } from '@grafana/ui';
import { ROUTES } from '../../../constants';
import { findDataSource } from '../../../dataSources';
import { exploreUrl } from '../../../explore';
import { demoUrl, telopiPanelPage, telopiPanelUrl } from '../../../telopiPanel';
import { prefixRoute } from '../../../utils/utils.routing';
import { ButtonLink } from '../../Alerts/parts';
import { Fact, Problem, Site } from './data';
import { System } from './memory';
import { Found, Start } from './useStart';

/** After this long without data the page names the usual reasons. */
export const SILENT_AFTER = 15 * 60 * 1000;
/** For this long after the first data, a page with nothing to say yet says that it is still looking. */
export const STILL_LOOKING = 3 * 60 * 1000;
/** Problems shown as cards; the rest is counted. */
const MAX_PROBLEMS = 3;

const PLACES: Array<{ system: System; icon: IconName; title: string; text: string; size: string; page: string }> = [
  {
    system: 'server',
    icon: 'database',
    title: 'A server',
    text: 'A Linux machine, your own or in the cloud. See its load, memory and disks.',
    size: '1 command',
    page: 'linux',
  },
  {
    system: 'cluster',
    icon: 'cube',
    title: 'A Kubernetes cluster',
    text: 'See every node and pod, and read their logs.',
    size: 'A few commands',
    page: 'kubernetes',
  },
  {
    system: 'docker',
    icon: 'window-grid',
    title: 'Docker',
    text: 'See how busy the machine is that runs it.',
    size: 'A few commands',
    page: 'docker',
  },
];

const NAMES: Record<System, string> = { server: 'server', cluster: 'cluster', docker: 'Docker machine' };

const internal = (path: string) => locationUtil.assureBaseUrl(path);
/** An address inside Connect: `keys`, `linux` or `integrations/mysql`. */
export const connectUrl = (path = '') => internal(prefixRoute(ROUTES.Connect) + (path && `/${path}`));

/**
 * Who may connect a system and change settings in Telopi: owners and admins, who are the Admins
 * of their Grafana. Only what is offered here depends on it; Telopi checks it again.
 */
export function mayConnect(): boolean {
  const user = config.bootData.user;
  return user.isGrafanaAdmin || user.orgRole === 'Admin';
}

function Head({ title, text }: { title: string; text?: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <div>
      <h2 className={s.title}>{title}</h2>
      {text && <p className={s.muted}>{text}</p>}
    </div>
  );
}

/** A button that opens Connect, Telopi or the demo in a new tab, so this page keeps waiting for the data. */
function OutButton({ href, primary, children, onClick }: OutProps & { primary?: boolean }) {
  return (
    <LinkButton
      href={href}
      target="_blank"
      rel="noreferrer"
      variant={primary ? 'primary' : 'secondary'}
      icon="external-link-alt"
      iconPlacement="right"
      onClick={onClick}
    >
      {children}
    </LinkButton>
  );
}

interface OutProps {
  href: string;
  children: ReactNode;
  onClick?: () => void;
}

function OutLink({ href, children, onClick }: OutProps) {
  const s = useStyles2(getStyles);
  return (
    <a className={s.link} href={href} target="_blank" rel="noreferrer" onClick={onClick}>
      {children} <Icon name="external-link-alt" size="sm" />
    </a>
  );
}

function Demo({ alone }: { alone?: boolean }) {
  const s = useStyles2(getStyles);
  const href = demoUrl();
  if (!href) {
    return null;
  }
  if (alone) {
    return (
      <div>
        <OutButton href={href} primary>
          Open the demo
        </OutButton>
      </div>
    );
  }
  return (
    <div className={s.demo}>
      <div>
        <p className={s.strong}>Only looking around?</p>
        <p className={s.muted}>Open our demo. It is full of live data.</p>
      </div>
      <OutButton href={href}>Open the demo</OutButton>
    </div>
  );
}

/** One line for each website Telopi already checks. */
function Sites({ sites, checks }: { sites: Site[]; checks?: string }) {
  const s = useStyles2(getStyles);
  return (
    <>
      {sites.map((site) => (
        <div key={site.url} className={site.up ? s.siteUp : s.siteDown}>
          <Icon name={site.up ? 'check-circle' : 'times-circle'} className={site.up ? s.ok : s.bad} />
          <p className={s.siteText}>
            <span className={s.strong}>
              {site.url} is {site.up ? 'up' : 'down'}.
            </span>{' '}
            {site.up
              ? site.seconds !== undefined &&
                `It answered in ${site.seconds.toFixed(site.seconds < 0.1 ? 2 : 1)} seconds.`
              : 'It did not answer our last check.'}
          </p>
          {checks && (
            <a className={s.link} href={internal(checks)}>
              See the checks <Icon name="arrow-right" size="sm" />
            </a>
          )}
        </div>
      ))}
    </>
  );
}

function HowToStart({ start }: { start: Start }) {
  const s = useStyles2(getStyles);
  // Without an answer about the websites, we do not ask for the first one.
  const hasSites = start.sites.length > 0 || !start.sitesKnown;
  return (
    <>
      <Head
        title={hasSites ? 'Now look inside your systems' : 'Get your first answer in a minute'}
        text={
          hasSites
            ? 'Connect a system to see why something is slow or broken.'
            : 'Your Grafana is ready, but nothing sends to it yet. Start with your website, or connect a system.'
        }
      />
      {!hasSites && (
        <section className={s.website}>
          <h3 className={s.subtitle}>Is your website up right now?</h3>
          <p className={s.muted}>
            Add its address in Telopi. We check it every minute from then on. There is nothing to install.
          </p>
          <div className={s.gapAbove}>
            <OutButton href={telopiPanelPage('uptime')} primary>
              Add your website
            </OutButton>
          </div>
        </section>
      )}
      <div>
        {!hasSites && <h3 className={s.subtitle}>Look inside your systems</h3>}
        <p className={s.muted}>Telopi gives you the commands. You paste them once.</p>
        <div className={s.places}>
          {PLACES.map((p) => (
            <section key={p.system} className={s.place}>
              <Icon name={p.icon} size="lg" className={s.icon} />
              <h4 className={s.placeTitle}>{p.title}</h4>
              <p className={s.placeText}>{p.text}</p>
              <p className={s.small}>{p.size}</p>
              <OutLink href={connectUrl(p.page)} onClick={() => start.wait(p.system)}>
                Show me how<span className="sr-only">: {p.title}</span>
              </OutLink>
            </section>
          ))}
        </div>
        <p className={s.gapAbove}>
          <OutLink href={telopiPanelUrl('connect')}>Windows, Amazon ECS or something else</OutLink>
        </p>
      </div>
      <Demo />
    </>
  );
}

function Waiting({ start, system, since }: { start: Start; system: System; since: number }) {
  const s = useStyles2(getStyles);
  const steps = connectUrl(PLACES.find((p) => p.system === system)!.page);
  const minutes = Math.floor((start.now - since) / 60_000);
  // Not said when we could not look: something may have arrived.
  const silent = !start.failed && start.now - since >= SILENT_AFTER;
  const age =
    minutes < 120 ? `${minutes} minutes` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} hours` : 'some days';
  const other = (
    <Button variant="primary" fill="text" onClick={start.stopWaiting}>
      Connect something else
    </Button>
  );
  if (!silent) {
    return (
      <>
        <Head
          title={`Waiting for your ${NAMES[system]}`}
          text="Leave this page open. It changes by itself when the first data arrives, usually within 2 minutes after the last command."
        />
        <div className={s.buttons}>
          <OutButton href={steps}>Open the steps again</OutButton>
          {other}
        </div>
      </>
    );
  }
  return (
    <>
      <Head
        title={`Nothing has arrived from your ${NAMES[system]} yet`}
        text={`You opened the steps ${age} ago. If you ran them, it is most often one of these two.`}
      />
      <ol className={s.checks}>
        <li>
          <p className={s.strong}>The password</p>
          <p className={s.muted}>
            A wrong password is refused, and nothing arrives. Run the step with the password again, or{' '}
            <a className={s.link} href={connectUrl('keys')} target="_blank" rel="noreferrer">
              make a new key
            </a>
            .
          </p>
        </li>
        <li>
          <p className={s.strong}>The way out</p>
          <p className={s.muted}>
            A firewall may stop your systems from reaching Telopi. Allow HTTPS to the address in the steps.
          </p>
        </li>
      </ol>
      <div className={s.buttons}>
        <OutButton href={steps} primary>
          Open the steps again
        </OutButton>
        <OutButton href={telopiPanelPage('tickets/new')}>Ask us for help</OutButton>
        {other}
      </div>
    </>
  );
}

interface ProblemProps {
  problem: Problem;
  lastLine?: string;
  dashboards: Record<string, string>;
  aiOff: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
}

function ProblemCard({ problem, lastLine, dashboards, aiOff, busy, onAsk }: ProblemProps) {
  const s = useStyles2(getStyles);
  const loki = problem.logs ? findDataSource('loki') : undefined;
  const dashboard = problem.dashboard && dashboards[problem.dashboard];
  return (
    <section className={s.problem}>
      <Icon name="times-circle" size="lg" className={s.bad} />
      <div className={s.problemBody}>
        <h3 className={s.subtitle}>{problem.title}</h3>
        <p className={s.muted}>
          {problem.text}
          {lastLine && ' The last line it wrote:'}
        </p>
        {/* A customer's own log line: shown as plain text. */}
        {lastLine && <pre className={s.line}>{lastLine}</pre>}
        <div className={s.buttons}>
          {!aiOff && (
            <Button icon="ai" disabled={busy} onClick={() => onAsk(problem.question)}>
              Ask Telopi AI why
            </Button>
          )}
          {loki && problem.logs && (
            <ButtonLink variant="secondary" href={internal(exploreUrl(loki.uid, problem.logs))}>
              Read its logs
            </ButtonLink>
          )}
          {!loki && dashboard && (
            <LinkButton variant="secondary" href={internal(dashboard)}>
              See the numbers
            </LinkButton>
          )}
        </div>
      </div>
    </section>
  );
}

function Facts({ facts }: { facts: Fact[] }) {
  const s = useStyles2(getStyles);
  if (!facts.length) {
    return null;
  }
  return (
    <dl className={s.facts}>
      {facts.map((f) => (
        <div key={f.label} className={s.fact}>
          <dt className={s.muted}>{f.label}</dt>
          <dd className={s.number}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function headline(problems: number, complete: boolean, known: boolean): string {
  if (problems > 0) {
    return `Your data is here, and ${problems === 1 ? 'one thing is' : `${problems} things are`} broken`;
  }
  if (!known) {
    return 'Your first data is here';
  }
  return complete ? 'Your data is here, and we found nothing broken' : 'Your data is here';
}

/** Shown when data is there and the first look at it failed. */
const NOTHING_FOUND: Found = { facts: [], problems: [], sites: [], runs: 'other', complete: false };

/** What was looked for, of what can be there: nobody without a cluster reads about its nodes. */
function lookedFor({ runs, sites }: Found): string {
  const things = [
    ...(runs === 'kubernetes' ? ['apps that keep crashing', 'nodes that are not ready'] : []),
    'full disks',
    ...(sites.length ? ['websites that are down'] : []),
  ];
  const last = things.pop();
  return ` We looked for ${things.length ? `${things.join(', ')} and ${last}` : last}.`;
}

function Arrived({ start, aiOff, busy, onAsk }: Props) {
  const s = useStyles2(getStyles);
  const { found = NOTHING_FOUND, dashboards } = start;
  const { problems, facts, runs, environment } = found;
  const known = runs !== 'other';
  const looking = !known && !problems.length && start.now - (start.arrivedAt ?? start.now) < STILL_LOOKING;
  const more = problems.length - MAX_PROBLEMS;
  const inside = environment ? ` in “${environment}”` : '';
  const [overview, seeMore] =
    runs === 'kubernetes'
      ? [dashboards['telopi-kubernetes-clusters'], 'See the whole cluster']
      : runs === 'machines'
        ? [dashboards['telopi-node-exporter'], 'See your servers']
        : [undefined, ''];
  return (
    <>
      <Head
        title={headline(problems.length, found.complete, known)}
        text={
          looking
            ? 'Telopi is looking at what runs there. This takes a minute or two, and the page changes by itself.'
            : problems.length && !start.failed
              ? `Telopi found this just now${inside}.`
              : `This is what Telopi found${inside} so far.${known && found.complete ? lookedFor(found) : ''}`
        }
      />
      {problems.slice(0, MAX_PROBLEMS).map((p, i) => (
        <ProblemCard
          key={p.id}
          problem={p}
          lastLine={i === 0 ? found.lastLine : undefined}
          dashboards={dashboards}
          aiOff={aiOff}
          busy={busy}
          onAsk={onAsk}
        />
      ))}
      {more > 0 && <p className={s.muted}>And {more} more.</p>}
      <Facts facts={facts} />
      <Sites sites={found.sites.filter((site) => site.up)} checks={dashboards['gaas-uptime']} />
      {mayConnect() && !looking && (
        <section className={s.tell}>
          <div>
            <p className={s.strong}>Shall we tell you next time?</p>
            <p className={s.muted}>
              Choose who gets a message when something keeps crashing, a disk fills up or your website is down.
            </p>
          </div>
          <OutButton href={telopiPanelPage('alerts')}>Choose who gets told</OutButton>
        </section>
      )}
      <div className={s.more}>
        <a className={s.link} href={internal(overview ?? '/dashboards')}>
          {overview ? seeMore : 'See your dashboards'} <Icon name="arrow-right" size="sm" />
        </a>
        {mayConnect() && (
          <>
            <OutLink href={connectUrl()}>Connect another system</OutLink>
            <OutLink href={telopiPanelUrl('settings')}>Invite a colleague</OutLink>
          </>
        )}
        <span className={s.space} />
        <Button variant="primary" fill="text" size="sm" onClick={start.hide}>
          Hide this
        </Button>
      </div>
    </>
  );
}

function Nothing({ start }: { start: Start }) {
  if (!mayConnect()) {
    const demo = Boolean(demoUrl());
    return (
      <>
        <Head
          title="Nothing sends to this Grafana yet"
          text={`An owner or admin of your organization connects the first system.${
            demo ? ' Until then, you can look around in the demo.' : ''
          }`}
        />
        <Demo alone />
      </>
    );
  }
  const { waiting } = start;
  return waiting ? <Waiting start={start} system={waiting.system} since={waiting.at} /> : <HowToStart start={start} />;
}

interface Props {
  start: Start;
  aiOff: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
}

/**
 * Under the question box while a Grafana is new (PLT-379): how to connect the first system, then
 * what Telopi found in the first data. A Grafana that already has data never shows it.
 */
export function StartContent(props: Props) {
  const s = useStyles2(getStyles);
  const { start } = props;
  return (
    <div className={s.root}>
      {start.failed && (
        <p role="status" className={s.muted}>
          We could not look for new data just now. We will try again in a few seconds.
        </p>
      )}
      {start.view === 'nothing' && <Sites sites={start.sites} checks="/d/gaas-uptime" />}
      {start.view === 'new' ? <Arrived {...props} /> : <Nothing start={start} />}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => {
  const row = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(2),
    [theme.breakpoints.down('sm')]: { flexDirection: 'column', alignItems: 'stretch' },
  } as const;
  const site = {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1, 1.5),
    padding: theme.spacing(1.5, 2),
    borderRadius: theme.shape.radius.default,
  } as const;
  return {
    root: css({
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(3),
      marginTop: theme.spacing(2),
      paddingTop: theme.spacing(4),
      borderTop: `1px solid ${theme.colors.border.weak}`,
      '& p': { margin: 0 },
    }),
    title: css({ margin: 0, fontSize: theme.typography.lg.fontSize, lineHeight: theme.typography.lg.lineHeight }),
    subtitle: css({
      margin: 0,
      fontSize: theme.typography.md.fontSize,
      lineHeight: theme.typography.md.lineHeight,
      fontWeight: theme.typography.fontWeightMedium,
      overflowWrap: 'anywhere',
    }),
    muted: css({ color: theme.colors.text.secondary }),
    strong: css({ fontWeight: theme.typography.fontWeightMedium, overflowWrap: 'anywhere' }),
    small: css({ color: theme.colors.text.secondary, fontSize: theme.typography.sm.fontSize }),
    icon: css({ color: theme.colors.text.secondary }),
    ok: css({ flexShrink: 0, color: theme.colors.success.text }),
    bad: css({ flexShrink: 0, color: theme.colors.error.text }),
    link: css({
      color: theme.colors.text.link,
      '&:hover': { textDecoration: 'underline' },
    }),
    website: css({
      padding: theme.spacing(2.5),
      borderRadius: theme.shape.radius.default,
      background: theme.colors.background.secondary,
    }),
    gapAbove: css({ '&&': { marginTop: theme.spacing(2) } }),
    places: css({
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gap: theme.spacing(1.5),
      marginTop: theme.spacing(2),
      [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
    }),
    place: css({
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: theme.spacing(0.5),
      padding: theme.spacing(2),
      borderRadius: theme.shape.radius.default,
      border: `1px solid ${theme.colors.border.weak}`,
      background: theme.colors.background.primary,
    }),
    placeTitle: css({
      margin: theme.spacing(1, 0, 0),
      fontSize: theme.typography.base.fontSize,
      fontWeight: theme.typography.fontWeightMedium,
    }),
    placeText: css({ flex: 1, color: theme.colors.text.secondary, paddingBottom: theme.spacing(1) }),
    demo: css({ ...row, paddingTop: theme.spacing(3), borderTop: `1px solid ${theme.colors.border.weak}` }),
    siteUp: css({ ...site, background: theme.colors.success.transparent }),
    siteDown: css({ ...site, background: theme.colors.error.transparent }),
    siteText: css({ flex: '1 1 220px', minWidth: 0 }),
    buttons: css({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1) }),
    checks: css({
      margin: 0,
      padding: theme.spacing(0.5, 2.5),
      listStyle: 'none',
      borderRadius: theme.shape.radius.default,
      border: `1px solid ${theme.colors.border.weak}`,
      '& > li': { padding: theme.spacing(1.5, 0) },
      '& > li + li': { borderTop: `1px solid ${theme.colors.border.weak}` },
    }),
    problem: css({
      display: 'flex',
      alignItems: 'flex-start',
      gap: theme.spacing(1.5),
      padding: theme.spacing(2.5),
      borderRadius: theme.shape.radius.default,
      background: theme.colors.error.transparent,
    }),
    problemBody: css({
      flex: 1,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(0.5),
      '& > div': { marginTop: theme.spacing(1.5) },
    }),
    line: css({
      margin: theme.spacing(1, 0, 0),
      padding: theme.spacing(1, 1.5),
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      fontSize: theme.typography.sm.fontSize,
      background: theme.colors.background.primary,
      border: `1px solid ${theme.colors.border.weak}`,
    }),
    facts: css({
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      gap: theme.spacing(2.5, 3),
      margin: 0,
      padding: theme.spacing(2.5, 0),
      borderTop: `1px solid ${theme.colors.border.weak}`,
      borderBottom: `1px solid ${theme.colors.border.weak}`,
      [theme.breakpoints.down('md')]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    }),
    // The number stands above its name; for a screen reader the name comes first.
    fact: css({ display: 'flex', flexDirection: 'column-reverse', justifyContent: 'flex-end' }),
    number: css({
      margin: 0,
      fontSize: theme.typography.xxl.fontSize,
      lineHeight: theme.typography.xxl.lineHeight,
    }),
    tell: css({
      ...row,
      padding: theme.spacing(2.5),
      borderRadius: theme.shape.radius.default,
      border: `1px solid ${theme.colors.border.weak}`,
    }),
    more: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing(1.5, 3) }),
    space: css({ flex: 1 }),
  };
};
