import React, { Fragment, ReactNode } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, IconName, dateTimeFormat, locationUtil } from '@grafana/data';
import { Icon, useStyles2 } from '@grafana/ui';
import { TenantAlert } from '../../alerts';
import { ROUTES } from '../../constants';
import { prefixRoute } from '../../utils/utils.routing';

export const TITLE = 'Alerts and findings';

const internal = (path: string) => locationUtil.assureBaseUrl(path);
export const alertsUrl = (key = '') => internal(prefixRoute(ROUTES.Alerts) + (key && `/${key}`));

/** Grafana's list of alert rules, with the one of this name when given. */
export function rulesUrl(name?: string): string {
  const search = name ? `?search=${encodeURIComponent(`rule:"${name.replace(/"/g, '')}"`)}` : '';
  return internal(`/alerting/list${search}`);
}

/** The Services dashboard with one service, from an hour before the alert until it was over. */
export function serviceUrl({ startsAt, endsAt }: TenantAlert, service: string): string {
  const q = new URLSearchParams({
    'var-service': service,
    from: String(Date.parse(startsAt) - 60 * 60 * 1000),
    to: endsAt ? String(Date.parse(endsAt)) : 'now',
  });
  return internal(`/d/telopi-services?${q}`);
}

/** The chat with a question about the alert filled in, for the person to send. Telopi AI does not know their time zone. */
export function askUrl({ name, firing, startsAt }: TenantAlert, subject?: string): string {
  const at = dateTimeFormat(startsAt, { timeZone: 'utc', format: 'D MMMM, HH:mm' });
  // Both fit in the chat's 300 characters with the time after them.
  const short = (t: string) => (t.length > 100 ? `${t.slice(0, 99)}…` : t);
  const about = subject ? ` for ${short(subject)}` : '';
  const q = firing
    ? `Why is the alert "${short(name)}" firing${about}? It started on ${at} UTC.`
    : `Why did the alert "${short(name)}" fire${about} on ${at} UTC?`;
  return internal(`${prefixRoute(ROUTES.Chat)}?${new URLSearchParams({ q })}`);
}

export function Badge({
  tone,
  icon,
  children,
}: {
  tone: 'bad' | 'good' | 'plain';
  icon?: IconName;
  children: ReactNode;
}) {
  const s = useStyles2(getStyles);
  return (
    <span className={cx(s.badge, { bad: s.badgeBad, good: s.badgeGood, plain: s.badgePlain }[tone])}>
      {icon && <Icon name={icon} size="sm" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function StateBadge({ firing }: { firing: boolean }) {
  return firing ? (
    <Badge tone="bad" icon="exclamation-circle">
      Firing
    </Badge>
  ) : (
    <Badge tone="plain" icon="check-circle">
      Over
    </Badge>
  );
}

export function PageLink({ href, out, children }: { href: string; out?: boolean; children: ReactNode }) {
  const s = useStyles2(getStyles);
  return (
    <a className={s.link} href={href} {...(out && { target: '_blank', rel: 'noreferrer' })}>
      {children}
      <Icon name={out ? 'external-link-alt' : 'arrow-right'} size="sm" aria-hidden="true" />
      {out && <span className="sr-only">(opens in a new tab)</span>}
    </a>
  );
}

/**
 * A link that looks like a button. Not Grafana's LinkButton: that one decodes the whole address,
 * so a name with & or # in it would be cut there.
 */
export function ButtonLink({
  href,
  icon,
  variant = 'primary',
  children,
}: {
  href: string;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
  children: string;
}) {
  const s = useStyles2(getButtonStyles);
  return (
    <a className={cx(s.button, s[variant])} href={href}>
      {icon && <Icon name={icon} aria-hidden="true" />}
      {children}
    </a>
  );
}

const getButtonStyles = (theme: GrafanaTheme2) => ({
  button: css({
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    minHeight: theme.spacing(theme.components.height.md),
    padding: theme.spacing(0.5, 2),
    borderRadius: theme.shape.radius.default,
    fontWeight: theme.typography.fontWeightMedium,
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}`, outlineOffset: '2px' },
  }),
  primary: css({
    background: theme.colors.primary.main,
    color: theme.colors.primary.contrastText,
    '&:hover': { background: theme.colors.primary.shade, color: theme.colors.primary.contrastText },
  }),
  secondary: css({
    background: theme.colors.secondary.main,
    color: theme.colors.secondary.contrastText,
    '&:hover': { background: theme.colors.secondary.shade, color: theme.colors.secondary.contrastText },
  }),
});

/** Plain text, but for `code` and **bold**. */
export function Words({ children }: { children: string }) {
  return children.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((t, i) => {
    if (i % 2 === 0) {
      return <Fragment key={i}>{t}</Fragment>;
    }
    return t.startsWith('`') ? <code key={i}>{t.slice(1, -1)}</code> : <strong key={i}>{t.slice(2, -2)}</strong>;
  });
}

const TONES = { info: 'info', good: 'success', warning: 'warning', bad: 'error', plain: 'secondary' } as const;

/** One thing to say instead of, or above, a list or a finding. */
export function Say({
  icon,
  tone = 'plain',
  title,
  children,
  action,
}: {
  icon: IconName;
  tone?: keyof typeof TONES;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const s = useStyles2(getStyles);
  return (
    <section className={cx(s.box, s.say)} role="status">
      <Icon name={icon} className={s[tone]} aria-hidden="true" />
      <div className={s.grow}>
        <h2 className={s.sayTitle}>{title}</h2>
        <p className={s.sayText}>{children}</p>
        {action && <div className={s.sayAction}>{action}</div>}
      </div>
    </section>
  );
}

export const getStyles = (theme: GrafanaTheme2) => ({
  page: css({
    width: '100%',
    maxWidth: 1174,
    padding: theme.spacing(3, 4),
    [theme.breakpoints.down('md')]: { padding: theme.spacing(3, 2) },
  }),
  title: css({
    margin: 0,
    fontSize: theme.typography.xxl.fontSize,
    lineHeight: theme.typography.xxl.lineHeight,
    overflowWrap: 'anywhere',
  }),
  titleRow: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing(1.5) }),
  intro: css({ margin: theme.spacing(1, 0, 0), color: theme.colors.text.secondary, overflowWrap: 'anywhere' }),
  stack: css({ marginTop: theme.spacing(3), display: 'flex', flexDirection: 'column', gap: theme.spacing(4) }),
  above: css({ marginBottom: theme.spacing(3) }),
  heading: css({ margin: theme.spacing(0, 0, 1.5), fontSize: theme.typography.md.fontSize }),
  box: css({
    borderRadius: theme.shape.radius.default,
    border: `1px solid ${theme.colors.border.weak}`,
    background: theme.colors.background.primary,
  }),
  list: css({ margin: 0, padding: 0, listStyle: 'none', overflow: 'hidden' }),
  row: css({
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1.5),
    padding: theme.spacing(2, 2.5),
    color: theme.colors.text.primary,
    'li + li > &': { borderTop: `1px solid ${theme.colors.border.weak}` },
    '&:hover': { background: theme.colors.action.hover },
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}`, outlineOffset: -2 },
  }),
  rowHead: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing(0.5, 1.5) }),
  name: css({ fontWeight: theme.typography.fontWeightMedium, overflowWrap: 'anywhere' }),
  small: css({ color: theme.colors.text.secondary, fontSize: theme.typography.sm.fontSize }),
  muted: css({ margin: theme.spacing(0.5, 0, 0), color: theme.colors.text.secondary, overflowWrap: 'anywhere' }),
  short: css({
    margin: theme.spacing(1, 0, 0),
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1),
    overflowWrap: 'anywhere',
    '& > svg, & > div': { flexShrink: 0, marginTop: 3 },
  }),
  clamp: css({ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
  grow: css({ flex: 1, minWidth: 0 }),
  badge: css({
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    padding: theme.spacing(0.25, 1),
    borderRadius: theme.shape.radius.default,
    fontSize: theme.typography.sm.fontSize,
    fontWeight: theme.typography.fontWeightMedium,
    whiteSpace: 'nowrap',
  }),
  badgeBad: css({ background: theme.colors.error.transparent, color: theme.colors.error.text }),
  badgeGood: css({ background: theme.colors.success.transparent, color: theme.colors.success.text }),
  badgePlain: css({ background: theme.colors.secondary.main, color: theme.colors.text.primary }),
  link: css({
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    color: theme.colors.text.link,
    '&:hover': { textDecoration: 'underline' },
  }),
  actions: css({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1), marginTop: theme.spacing(2) }),
  links: css({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1.5, 3) }),
  say: css({ display: 'flex', alignItems: 'flex-start', gap: theme.spacing(1.5), padding: theme.spacing(2.5) }),
  sayTitle: css({ margin: 0, fontSize: theme.typography.base.fontSize, lineHeight: theme.typography.base.lineHeight }),
  sayText: css({ margin: theme.spacing(0.5, 0, 0), color: theme.colors.text.secondary }),
  sayAction: css({ marginTop: theme.spacing(2) }),
  info: css({ flexShrink: 0, marginTop: 3, color: theme.colors.info.text }),
  good: css({ flexShrink: 0, marginTop: 3, color: theme.colors.success.text }),
  warning: css({ flexShrink: 0, marginTop: 3, color: theme.colors.warning.text }),
  bad: css({ flexShrink: 0, marginTop: 3, color: theme.colors.error.text }),
  plain: css({ flexShrink: 0, marginTop: 3, color: theme.colors.text.secondary }),
  facts: css({
    margin: theme.spacing(2.5, 0, 0),
    padding: theme.spacing(2),
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: theme.spacing(1.5, 4),
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.secondary,
    [theme.breakpoints.down('md')]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    '& dt': {
      color: theme.colors.text.secondary,
      fontSize: theme.typography.sm.fontSize,
      fontWeight: theme.typography.fontWeightRegular,
    },
    '& dd': { margin: 0, overflowWrap: 'anywhere' },
  }),
  findingHead: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1, 1.5),
    padding: theme.spacing(2, 2.5),
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    '& h2': { margin: 0, fontSize: theme.typography.md.fontSize },
  }),
  findingBody: css({
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(3),
    padding: theme.spacing(2.5),
    overflowWrap: 'anywhere',
    '& h3': { margin: theme.spacing(0, 0, 0.75), fontSize: theme.typography.base.fontSize },
    '& p': { margin: 0 },
    '& p + p': { marginTop: theme.spacing(1) },
    '& ul, & ol': { margin: 0, paddingLeft: theme.spacing(2.5) },
    '& li + li': { marginTop: theme.spacing(1) },
    '& pre': { margin: theme.spacing(1, 0), whiteSpace: 'pre-wrap' },
  }),
  findingFoot: css({
    margin: 0,
    padding: theme.spacing(2, 2.5),
    borderTop: `1px solid ${theme.colors.border.weak}`,
    color: theme.colors.text.secondary,
    fontSize: theme.typography.sm.fontSize,
  }),
  loading: css({ padding: theme.spacing(2, 2.5), display: 'flex', flexDirection: 'column', gap: theme.spacing(1.25) }),
  bar: css({ height: 12, maxWidth: '100%', borderRadius: 2, background: theme.colors.secondary.main }),
});
