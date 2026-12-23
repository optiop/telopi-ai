import React, { useState } from 'react';
import { dateTimeFormat } from '@grafana/data';
import { Alert, Button, Field, Input, useStyles2 } from '@grafana/ui';
import { Key, Keys, keyNameError, listKeys } from '../../connect';
import { mayConnect } from '../Chat/start/StartContent';
import { KeyLink, useKeyLink, useLoaded } from './hooks';
import { LinkProblem, Lists, Read, State, TelopiButton, getStyles, whyNoNewKey } from './parts';

/** A change of a key takes up to a minute until it works everywhere. */
export const ASK_EVERY = 5_000;
const beingChanged = (keys?: Keys) => (keys?.items.some((k) => !k.applied) ? ASK_EVERY : 0);

export function IngestKeys() {
  const s = useStyles2(getStyles);
  const keys = useLoaded(listKeys, beingChanged);
  const link = useKeyLink();
  // How many keys there were when the person began to name one. Once there is another, the field goes away.
  const [namingAt, setNamingAt] = useState<number>();
  const may = mayConnect();
  const naming = namingAt !== undefined && namingAt === keys.data?.items.length;
  return (
    <Lists tab="keys">
      <Read from={keys} what="your keys">
        {(data) => {
          const why = may ? whyNoNewKey(data) : undefined;
          return (
            <>
              <div className={s.between}>
                <p className={s.muted}>Each key lets one sender write to this Grafana. Keys cannot read.</p>
                {may && !why && !naming && (
                  <Button variant="primary" onClick={() => setNamingAt(data.items.length)}>
                    Make a key
                  </Button>
                )}
              </div>
              {may && why && <p>{why}</p>}
              {!may && (
                <Alert title="Only owners and admins can change keys" severity="info" bottomSpacing={0}>
                  Ask one of them if you need a new one.
                </Alert>
              )}
              {naming && !why && <NewKey link={link} onCancel={() => setNamingAt(undefined)} />}
              <LinkProblem link={link} />
              {data.items.length > 0 ? (
                <ul className={`${s.box} ${s.plain}`}>
                  {data.items.map((key) => (
                    <KeyRow key={key.id} item={key} link={link} may={may} full={data.items.length >= data.limit} />
                  ))}
                </ul>
              ) : (
                data.supported && <p>There is no key yet.</p>
              )}
            </>
          );
        }}
      </Read>
    </Lists>
  );
}

function NewKey({ link, onCancel }: { link: KeyLink; onCancel: () => void }) {
  const s = useStyles2(getStyles);
  const [name, setName] = useState('');
  const error = keyNameError(name);
  return (
    <section className={`${s.box} ${s.padded}`} aria-label="Make a key">
      <Field
        label="Name"
        description="Name it after what will send with it."
        invalid={name !== '' && Boolean(error)}
        error={name !== '' && error}
      >
        <Input
          id="connect-key-name"
          width={40}
          value={name}
          placeholder="web-1"
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          onChange={(e) => setName(e.currentTarget.value)}
        />
      </Field>
      <div className={s.buttons}>
        <TelopiButton
          link={link}
          variant="primary"
          disabled={Boolean(error)}
          request={{ action: 'key_create', name: name.trim() }}
        >
          Make the key at Telopi
        </TelopiButton>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

/** `full`: there can be no more keys, and replacing one makes a new one. */
function KeyRow({ item: key, link, may, full }: { item: Key; link: KeyLink; may: boolean; full: boolean }) {
  const s = useStyles2(getStyles);
  const off = key.status === 'disabled';
  const button = { link, about: key.name, disabled: !key.applied };
  return (
    <li className={s.row}>
      <div className={s.rowText}>
        <p className={s.strong}>{key.name}</p>
        {/* Two keys can have one name; the page at Telopi asks about a key with its username. */}
        <p className={s.small}>
          Username <span translate="no">{key.username}</span>. Made{' '}
          {dateTimeFormat(key.createdAt, { format: 'D MMMM YYYY' })}
          {key.status === 'replaced' && '. Replaced: switch it off when nothing sends with it any more'}
          {key.byStaff && '. Telopi switched it off: write to us to use it again'}
        </p>
      </div>
      {key.applied ? (
        <State on={!off}>{off ? 'Switched off' : 'On'}</State>
      ) : (
        <State on={false} icon="clock-nine">
          Being changed
        </State>
      )}
      {may && (
        <div className={s.buttons}>
          {key.status === 'active' && !full && (
            <TelopiButton {...button} request={{ action: 'key_replace', key: key.id }}>
              Replace
            </TelopiButton>
          )}
          {off ? (
            !key.byStaff && (
              <TelopiButton {...button} request={{ action: 'key_enable', key: key.id }}>
                Switch on
              </TelopiButton>
            )
          ) : (
            <TelopiButton {...button} fill="outline" request={{ action: 'key_disable', key: key.id }}>
              Switch off
            </TelopiButton>
          )}
          {off && (
            <TelopiButton {...button} fill="text" request={{ action: 'key_delete', key: key.id }}>
              Delete
            </TelopiButton>
          )}
        </div>
      )}
    </li>
  );
}
