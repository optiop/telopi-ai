import React, { useCallback, useEffect, useState } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Alert, Button, Icon, useStyles2 } from '@grafana/ui';
import { HistoryError, Source, SourceStatus, listSources } from '../../history';

/** What each state says: its badge, a sentence when Telopi AI reads nothing, and the list's heading. */
const STATE: Record<SourceStatus, { badge: string; text?: string; heading: string }> = {
  on: { badge: 'On', heading: 'What it may do' },
  'ai-off': {
    badge: 'AI is off',
    text: 'Telopi AI reads nothing now. The owner of your organization can switch AI on in Telopi.',
    heading: 'What it may do when AI is on',
  },
  unavailable: {
    badge: 'Not available',
    text: 'Telopi AI cannot use this Grafana now, so it reads nothing.',
    heading: 'What it may do when it is available',
  },
};

/** A Grafana that is not connected to Telopi: nothing can be read, and nobody can say what could be. */
const NOT_SET_UP: Source = {
  id: 'grafana',
  name: 'Grafana',
  description: 'Your own Grafana.',
  status: 'unavailable',
  readOnly: true,
  does: [],
};

function SourceCard({ source }: { source: Source }) {
  const s = useStyles2(getStyles);
  const state = STATE[source.status];
  const badge = { on: s.badgeOn, 'ai-off': s.badgeOff, unavailable: s.badgeNeutral }[source.status];
  return (
    <section className={s.card} aria-label={source.name}>
      <div className={s.head}>
        <span className={s.logo} aria-hidden="true">
          <Icon name={source.id === 'grafana' ? 'grafana' : 'plug'} size="xl" />
        </span>
        <div className={s.headText}>
          <div className={s.titleRow}>
            <h2 className={s.name}>{source.name}</h2>
            <span className={cx(s.badge, badge)}>{state.badge}</span>
            {source.readOnly && <span className={cx(s.badge, s.badgeNeutral)}>Can only read</span>}
          </div>
          <p className={s.description}>{source.description}</p>
          {state.text && <p className={s.stateText}>{state.text}</p>}
        </div>
      </div>
      {source.does.length > 0 && (
        <div className={s.does}>
          <h3 className={s.heading}>{state.heading}</h3>
          <ul className={s.list}>
            {source.does.map((does) => (
              <li key={does} className={s.item}>
                <Icon
                  name={does.startsWith('Read') ? 'eye' : 'search'}
                  className={source.status === 'on' ? s.iconOn : s.iconOff}
                  aria-hidden="true"
                />
                <span>{does}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function WhatItCanSeeView() {
  const s = useStyles2(getStyles);
  const [sources, setSources] = useState<Source[] | 'loading' | 'failed' | 'not-yet'>('loading');

  const load = useCallback(() => {
    listSources().then(setSources, (err) => {
      const problem = err instanceof HistoryError ? err.problem : 'failed';
      setSources(problem === 'not-set-up' ? [NOT_SET_UP] : problem === 'gone' ? 'not-yet' : 'failed');
    });
  }, []);
  useEffect(load, [load]);

  return (
    <div className={s.page}>
      <h1 className={s.title}>What Telopi AI can see</h1>
      <p className={s.intro}>
        What Telopi AI may look at to answer your questions. This is how it is set up, not a live check.
      </p>
      <div className={s.cards} aria-busy={sources === 'loading'}>
        {sources === 'loading' && (
          <div className={cx(s.card, s.head)} role="status">
            <span className="sr-only">Loading what Telopi AI can see</span>
            <div className={s.greySquare} />
            <div className={s.headText}>
              <div className={s.greyBar} />
              <div className={cx(s.greyBar, s.greyBarLong)} />
            </div>
          </div>
        )}
        {sources === 'not-yet' && (
          // Telopi's API is older than this page. Trying again would not help.
          <Alert title="This page is not ready yet" severity="info" bottomSpacing={0}>
            It will show what Telopi AI can see after Telopi&apos;s next update. You can use the chat as usual.
          </Alert>
        )}
        {sources === 'failed' && (
          <Alert title="We could not load this page" severity="error" bottomSpacing={0}>
            <Button
              variant="secondary"
              icon="sync"
              onClick={() => {
                setSources('loading');
                load();
              }}
            >
              Try again
            </Button>
          </Alert>
        )}
        {Array.isArray(sources) && sources.map((source) => <SourceCard key={source.id} source={source} />)}
      </div>
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  page: css({
    width: '100%',
    maxWidth: 1000,
    padding: theme.spacing(3, 4),
    [theme.breakpoints.down('md')]: { padding: theme.spacing(3, 2) },
  }),
  title: css({ margin: 0, fontSize: theme.typography.xxl.fontSize, lineHeight: theme.typography.xxl.lineHeight }),
  intro: css({ margin: theme.spacing(1, 0, 0), color: theme.colors.text.secondary }),
  cards: css({ marginTop: theme.spacing(3), display: 'flex', flexDirection: 'column', gap: theme.spacing(2) }),
  card: css({
    borderRadius: theme.shape.radius.default,
    border: `1px solid ${theme.colors.border.weak}`,
    background: theme.colors.background.primary,
  }),
  head: css({ display: 'flex', alignItems: 'flex-start', gap: theme.spacing(2), padding: theme.spacing(2.5) }),
  logo: css({
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 40,
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.secondary,
    color: theme.colors.warning.text,
  }),
  greySquare: css({
    flexShrink: 0,
    width: 40,
    height: 40,
    borderRadius: theme.shape.radius.default,
    background: theme.colors.secondary.main,
  }),
  greyBar: css({
    width: '25%',
    height: 16,
    borderRadius: theme.shape.radius.default,
    background: theme.colors.secondary.main,
  }),
  greyBarLong: css({ width: '66%', height: 12, marginTop: theme.spacing(1.5) }),
  headText: css({ flex: 1, minWidth: 0 }),
  titleRow: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing(1) }),
  name: css({ margin: 0, fontSize: theme.typography.md.fontSize, fontWeight: theme.typography.fontWeightMedium }),
  badge: css({
    padding: theme.spacing(0.25, 1),
    borderRadius: theme.shape.radius.default,
    fontSize: theme.typography.sm.fontSize,
    lineHeight: theme.typography.sm.lineHeight,
    fontWeight: theme.typography.fontWeightMedium,
  }),
  badgeOn: css({ background: theme.colors.success.transparent, color: theme.colors.success.text }),
  badgeOff: css({ background: theme.colors.warning.transparent, color: theme.colors.warning.text }),
  badgeNeutral: css({ background: theme.colors.secondary.main, color: theme.colors.text.primary }),
  description: css({ margin: theme.spacing(0.75, 0, 0), color: theme.colors.text.secondary }),
  stateText: css({ margin: theme.spacing(1, 0, 0), fontWeight: theme.typography.fontWeightMedium }),
  does: css({ padding: theme.spacing(2.5), borderTop: `1px solid ${theme.colors.border.weak}` }),
  heading: css({
    margin: 0,
    fontSize: theme.typography.base.fontSize,
    fontWeight: theme.typography.fontWeightMedium,
  }),
  list: css({
    margin: theme.spacing(1.5, 0, 0),
    padding: 0,
    listStyle: 'none',
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: theme.spacing(1.25, 4),
    [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  }),
  item: css({ display: 'flex', alignItems: 'flex-start', gap: theme.spacing(1.25), '& svg': { marginTop: 3 } }),
  iconOn: css({ flexShrink: 0, color: theme.colors.success.text }),
  iconOff: css({ flexShrink: 0, color: theme.colors.text.secondary }),
});
