import React, { ReactNode } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, IconName, locationUtil } from '@grafana/data';
import { Alert, Button, ButtonVariant, Icon, LinkButton, Tab, TabsBar, useStyles2 } from '@grafana/ui';
import { ConnectProblem, Keys, LinkRequest } from '../../connect';
import { ROUTES } from '../../constants';
import { telopiPanelUrl } from '../../telopiPanel';
import { prefixRoute } from '../../utils/utils.routing';
import { mayConnect } from '../Chat/start/StartContent';
import { KeyLink, Loaded } from './hooks';

export const internal = (path: string) => locationUtil.assureBaseUrl(path);
/** An address inside Connect: `keys`, `linux` or `integrations/mysql`. */
export const connectUrl = (path = '') => internal(prefixRoute(ROUTES.Connect) + (path && `/${path}`));

export type TabId = 'add' | 'integrations' | 'keys';
const TABS: Array<{ id: TabId; label: string; path: string }> = [
  { id: 'add', label: 'Add a system', path: '' },
  { id: 'integrations', label: 'Integrations', path: 'integrations' },
  { id: 'keys', label: 'Ingest keys', path: 'keys' },
];

/** The heading and the tabs of Connect's three lists. */
export function Lists({ tab, children }: { tab: TabId; children: ReactNode }) {
  return (
    <>
      <Head title="Connect" text="Send data from your servers, clusters and websites to this Grafana." />
      <TabsBar>
        {TABS.map((t) => (
          <Tab key={t.id} label={t.label} href={connectUrl(t.path)} active={t.id === tab} />
        ))}
      </TabsBar>
      {children}
    </>
  );
}

export function Head({ title, text }: { title: string; text?: string }) {
  const s = useStyles2(getStyles);
  return (
    <div>
      <h1 className={s.title}>{title}</h1>
      {text && <p className={s.muted}>{text}</p>}
    </div>
  );
}

/** A page one step below a list. */
export function Back({ to, children }: { to: string; children: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <a className={s.link} href={connectUrl(to)}>
      <Icon name="arrow-left" size="sm" /> {children}
    </a>
  );
}

export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <a className={s.link} href={href} target="_blank" rel="noreferrer">
      {children} <Icon name="external-link-alt" size="sm" />
    </a>
  );
}

export function Step({ n, title, text, children }: { n: number; title: string; text: string; children?: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <li className={s.step}>
      <span className={s.number} aria-hidden="true">
        {n}
      </span>
      <div className={s.stepBody}>
        <h2 className={s.strong}>{title}</h2>
        <p className={s.muted}>{text}</p>
        {children && <div className={s.stepMore}>{children}</div>}
      </div>
    </li>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  const s = useStyles2(getStyles);
  return <ol className={cx(s.box, s.plain)}>{children}</ol>;
}

/** Whether something arrives, in words and with an icon: never by color alone. */
export function State({ on, icon, children }: { on: boolean; icon?: IconName; children: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <span className={on ? s.ok : s.state}>
      <Icon name={icon ?? (on ? 'check-circle' : 'minus-circle')} /> {children}
    </span>
  );
}

const TRY_AGAIN: Record<Exclude<ConnectProblem, 'off' | 'not-a-member'>, string> = {
  gone: 'This key is no longer there.',
  'not-valid': 'Telopi does not take this name. Please choose another one.',
  'too-often': 'That was too many times in a short time. Please try again in a minute.',
  failed: 'We could not reach Telopi. Please try again.',
};

/** Shown instead of a list or steps that could not be read. */
export function Problem({ problem, retry }: { problem: ConnectProblem; retry: () => void }) {
  if (problem === 'off') {
    return (
      <Alert title="This page is not ready yet" severity="info" bottomSpacing={0}>
        <p>Until it is, you connect your systems at Telopi.</p>
        <LinkButton
          href={telopiPanelUrl('connect')}
          target="_blank"
          rel="noreferrer"
          icon="external-link-alt"
          iconPlacement="right"
        >
          Connect at Telopi
        </LinkButton>
      </Alert>
    );
  }
  if (problem === 'not-a-member') {
    return (
      <Alert title="Only members of your organization can use this page" severity="info" bottomSpacing={0}>
        Sign in to this Grafana with your Telopi account. If you did, ask an owner or admin to invite you.
      </Alert>
    );
  }
  return (
    <Alert title="We could not load this" severity="error" bottomSpacing={0}>
      <p>{TRY_AGAIN[problem]}</p>
      <Button variant="secondary" icon="sync" onClick={retry}>
        Try again
      </Button>
    </Alert>
  );
}

/** What was read, or why it was not, or that it is still on its way. */
export function Read<T>({ from, what, children }: { from: Loaded<T>; what: string; children: (data: T) => ReactNode }) {
  const s = useStyles2(getStyles);
  if (from.problem === 'off' || from.problem === 'not-a-member' || (from.problem && !from.data)) {
    return <Problem problem={from.problem} retry={from.reload} />;
  }
  if (!from.data) {
    return (
      <div role="status" className={s.grey}>
        <span className="sr-only">Loading {what}</span>
      </div>
    );
  }
  return <>{children(from.data)}</>;
}

export function LinkProblem({ link }: { link: KeyLink }) {
  const s = useStyles2(getStyles);
  if (link.blocked) {
    return (
      <p role="status">
        Your browser did not open a new tab. <OutLink href={link.blocked}>Open the page at Telopi</OutLink>
      </p>
    );
  }
  if (!link.problem) {
    return null;
  }
  return (
    <p role="alert" className={s.bad}>
      {link.problem === 'off'
        ? 'This is switched off just now. You can change keys at Telopi.'
        : link.problem === 'not-a-member'
          ? 'Only members of your organization can do this.'
          : TRY_AGAIN[link.problem]}
    </p>
  );
}

interface TelopiButtonProps {
  link: KeyLink;
  request: LinkRequest;
  variant?: ButtonVariant;
  fill?: 'solid' | 'outline' | 'text';
  /** Said to a screen reader only, where the same button stands in each row. */
  about?: string;
  disabled?: boolean;
  children: string;
}

/** A button that opens the page at Telopi where the person confirms a change of a key. */
export function TelopiButton({ link, request, about, disabled, children, ...look }: TelopiButtonProps) {
  return (
    <Button
      variant="secondary"
      {...look}
      icon="external-link-alt"
      iconPlacement="right"
      disabled={disabled || link.busy}
      aria-label={about ? `${children} ${about}` : undefined}
      onClick={() => link.open(request)}
    >
      {children}
    </Button>
  );
}

/** Why this person or this Grafana cannot make another key; undefined when they can. */
export function whyNoNewKey(keys?: Keys): ReactNode {
  if (!mayConnect()) {
    return 'Only owners and admins can make a key. Ask one of them.';
  }
  if (keys && !keys.supported) {
    return (
      <>
        This Grafana has one login instead of keys. <OutLink href={telopiPanelUrl('connect')}>See it at Telopi</OutLink>
      </>
    );
  }
  if (keys && keys.items.length >= keys.limit) {
    return (
      <>
        You have {keys.items.length} keys, and there can be no more.{' '}
        <a href={connectUrl('keys')} style={{ textDecoration: 'underline' }}>
          Switch off one you no longer use, then delete it
        </a>
      </>
    );
  }
  return undefined;
}

export const getStyles = (theme: GrafanaTheme2) => {
  const box = {
    margin: 0,
    borderRadius: theme.shape.radius.default,
    border: `1px solid ${theme.colors.border.weak}`,
    background: theme.colors.background.primary,
  };
  const state = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(0.75),
    whiteSpace: 'nowrap',
  } as const;
  return {
    page: css({
      width: '100%',
      maxWidth: 1000,
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(3),
      padding: theme.spacing(3, 4),
      '& p': { margin: 0 },
      [theme.breakpoints.down('md')]: { padding: theme.spacing(3, 2) },
    }),
    title: css({ margin: 0, fontSize: theme.typography.lg.fontSize, lineHeight: theme.typography.lg.lineHeight }),
    subtitle: css({
      margin: theme.spacing(0, 0, 1.5),
      fontSize: theme.typography.md.fontSize,
      lineHeight: theme.typography.md.lineHeight,
      fontWeight: theme.typography.fontWeightMedium,
    }),
    muted: css({ color: theme.colors.text.secondary }),
    small: css({ color: theme.colors.text.secondary, fontSize: theme.typography.sm.fontSize }),
    strong: css({
      margin: 0,
      fontSize: theme.typography.base.fontSize,
      fontWeight: theme.typography.fontWeightMedium,
      overflowWrap: 'anywhere',
    }),
    bad: css({ color: theme.colors.error.text }),
    link: css({ color: theme.colors.text.link, '&:hover': { textDecoration: 'underline' } }),
    box: css(box),
    plain: css({
      padding: 0,
      listStyle: 'none',
      '& > li + li': { borderTop: `1px solid ${theme.colors.border.weak}` },
    }),
    padded: css({ padding: theme.spacing(2) }),
    between: css({
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(1.5),
    }),
    row: css({
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: theme.spacing(1, 2),
      padding: theme.spacing(1.5, 2),
    }),
    rowText: css({ flex: '1 1 200px', minWidth: 0 }),
    rowLink: css({
      flexWrap: 'nowrap',
      color: 'inherit',
      '&:hover': { background: theme.colors.action.hover },
      '& > svg': { flexShrink: 0, color: theme.colors.text.secondary },
    }),
    buttons: css({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1) }),
    state: css({ ...state, color: theme.colors.text.secondary }),
    ok: css({ ...state, color: theme.colors.success.text }),
    places: css({
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gap: theme.spacing(1.5),
      [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
    }),
    place: css({
      ...box,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: theme.spacing(0.5),
      padding: theme.spacing(2),
      '& > h2': { marginTop: theme.spacing(1) },
    }),
    placeText: css({ flex: 1, color: theme.colors.text.secondary, paddingBottom: theme.spacing(1) }),
    icon: css({ color: theme.colors.text.secondary }),
    step: css({ display: 'flex', gap: theme.spacing(2), padding: theme.spacing(2.5) }),
    number: css({
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      width: 28,
      height: 28,
      borderRadius: theme.shape.radius.circle,
      background: theme.colors.secondary.main,
      fontSize: theme.typography.sm.fontSize,
      fontWeight: theme.typography.fontWeightMedium,
    }),
    stepBody: css({ flex: 1, minWidth: 0, '& > p': { marginTop: theme.spacing(0.5) } }),
    stepMore: css({
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: theme.spacing(1.5),
      marginTop: theme.spacing(1.5),
    }),
    field: css({ width: '100%', maxWidth: 360, '&&': { marginBottom: 0 } }),
    fills: css({
      margin: 0,
      '& > dt': { fontFamily: theme.typography.fontFamilyMonospace, fontWeight: 'normal', overflowWrap: 'anywhere' },
      '& > dd': { margin: theme.spacing(0, 0, 1), color: theme.colors.text.secondary, overflowWrap: 'anywhere' },
    }),
    code: css({
      width: '100%',
      maxHeight: 360,
      margin: 0,
      padding: theme.spacing(1.5),
      overflow: 'auto',
      whiteSpace: 'pre',
      wordBreak: 'normal',
      fontSize: theme.typography.sm.fontSize,
      background: theme.colors.background.canvas,
      border: `1px solid ${theme.colors.border.weak}`,
    }),
    grey: css({ height: 120, borderRadius: theme.shape.radius.default, background: theme.colors.background.secondary }),
  };
};
