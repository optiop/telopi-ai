import React from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Alert, Button, Drawer, IconButton, useStyles2 } from '@grafana/ui';
import { Conversation, Conversations, MAX_CHATS } from '../../history';
import { when } from '../../when';

export type PanelNotice = 'deleted' | 'not-deleted';

interface Props {
  data?: Conversations;
  failed: boolean;
  aiOff: boolean;
  openId?: string;
  notice?: PanelNotice;
  onClose: () => void;
  onRetry: () => void;
  onOpen: (c: Conversation) => void;
  onDelete: (c: Conversation) => void;
  onDeleteAll: () => void;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Grafana's side panel with the person's own conversations: open one, delete one or all. */
export function HistoryPanel(p: Props) {
  const s = useStyles2(getStyles);
  const list = p.data?.list;
  const days = p.data?.days;
  return (
    <Drawer
      title="Your conversations"
      subtitle={`Only you can see them in Telopi.${days ? ` Messages are deleted after ${count(days, 'day')}.` : ''}`}
      size="sm"
      onClose={p.onClose}
    >
      <div className={s.body}>
        {p.notice === 'deleted' && <Alert title="Conversation deleted" severity="success" bottomSpacing={0} />}
        {p.notice === 'not-deleted' && (
          <Alert title="We could not delete it" severity="error" bottomSpacing={0}>
            Please try again.
          </Alert>
        )}
        {p.failed ? (
          <Alert title="We could not load your conversations" severity="error" bottomSpacing={0}>
            <Button variant="secondary" icon="sync" onClick={p.onRetry}>
              Try again
            </Button>
          </Alert>
        ) : (
          <>
            {p.aiOff && (
              <Alert title="AI is off for your organization" severity="info" bottomSpacing={0}>
                New questions are not kept. You can still open and delete earlier conversations.
              </Alert>
            )}
            {!list && <Loading />}
            {list?.length === 0 && (
              <div className={s.empty}>
                <p className={s.emptyTitle}>No conversations yet</p>
                {!p.aiOff && <p className={s.muted}>Ask Telopi AI something. You will find it here later.</p>}
              </div>
            )}
            {list && list.length > 0 && (
              <>
                <ul className={s.list} aria-label="Your conversations">
                  {list.map((c) => (
                    <li key={c.id} className={cx(s.row, c.id === p.openId && s.rowOpen)}>
                      <button
                        type="button"
                        className={s.open}
                        aria-current={c.id === p.openId || undefined}
                        onClick={() => p.onOpen(c)}
                      >
                        <span className={cx(s.title, c.id === p.openId && s.titleOpen)}>{c.title}</span>
                        <span className={s.small}>
                          {count(c.questions, 'question')} · {when(c.lastAt)}
                          {c.id === p.openId && ' · open now'}
                        </span>
                      </button>
                      <IconButton
                        name="trash-alt"
                        size="lg"
                        className={s.delete}
                        aria-label={`Delete “${c.title}”`}
                        onClick={() => p.onDelete(c)}
                      />
                    </li>
                  ))}
                </ul>
                {list.length >= MAX_CHATS && (
                  <p className={s.small}>Only your latest {MAX_CHATS} conversations are listed.</p>
                )}
                <div className={s.foot}>
                  <p className={s.small}>
                    Not kept: questions Telopi AI does not answer, and answers given while AI is off.
                  </p>
                  <Button variant="destructive" fill="outline" icon="trash-alt" onClick={p.onDeleteAll}>
                    Delete all conversations
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}

function Loading() {
  const s = useStyles2(getStyles);
  return (
    <div role="status" className={s.skeleton}>
      <span className="sr-only">Loading your conversations</span>
      {[70, 45, 85, 40].map((width) => (
        <div key={width}>
          <div className={s.bar} style={{ width: `${width}%` }} />
          <div className={cx(s.bar, s.barSmall)} />
        </div>
      ))}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  body: css({ display: 'flex', flexDirection: 'column', gap: theme.spacing(1.5) }),
  list: css({
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
  }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    paddingRight: theme.spacing(1),
    borderRadius: theme.shape.radius.default,
    '&:hover': { background: theme.colors.action.hover },
  }),
  rowOpen: css({ background: theme.colors.action.selected }),
  open: css({
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    padding: theme.spacing(1, 1.5),
    border: 'none',
    borderRadius: theme.shape.radius.default,
    background: 'transparent',
    color: theme.colors.text.primary,
    textAlign: 'left',
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.border}`, outlineOffset: -2 },
  }),
  title: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  titleOpen: css({ fontWeight: theme.typography.fontWeightMedium }),
  delete: css({ flexShrink: 0, margin: 0 }),
  small: css({ margin: 0, color: theme.colors.text.secondary, fontSize: theme.typography.sm.fontSize }),
  muted: css({ margin: theme.spacing(0.5, 0, 0), color: theme.colors.text.secondary }),
  empty: css({ padding: theme.spacing(4, 2), textAlign: 'center' }),
  emptyTitle: css({ margin: 0, fontWeight: theme.typography.fontWeightMedium }),
  foot: css({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(0.5),
    paddingTop: theme.spacing(2),
    borderTop: `1px solid ${theme.colors.border.weak}`,
  }),
  skeleton: css({ display: 'flex', flexDirection: 'column', gap: theme.spacing(2), padding: theme.spacing(0, 1.5) }),
  bar: css({ height: 14, borderRadius: theme.shape.radius.default, background: theme.colors.secondary.main }),
  barSmall: css({ height: 10, width: '33%', marginTop: theme.spacing(1) }),
});
