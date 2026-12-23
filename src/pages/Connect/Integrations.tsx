import React, { useState } from 'react';
import { Alert, Button, ClipboardButton, Combobox, Field, Icon, Input, useStyles2 } from '@grafana/ui';
import { Integration, Keys, listIntegrations, listKeys } from '../../connect';
import { telopiPanelPage } from '../../telopiPanel';
import { Loaded, useKeyLink, useLoaded } from './hooks';
import { connectUrl } from '../Chat/start/StartContent';
import {
  Back,
  Head,
  LinkProblem,
  Lists,
  OutLink,
  Read,
  State,
  Step,
  Steps,
  TelopiButton,
  getStyles,
  internal,
  whyNoNewKey,
} from './parts';

/** Telopi looks at most once a minute whether an integration's data arrives. */
export const CHECK_EVERY = 30_000;

/** The groups of what does not send yet, by the API's categories. Another category comes under "Other". */
const GROUPS: Array<{ title: string; categories: string[] }> = [
  { title: 'Servers and clusters', categories: ['infrastructure'] },
  { title: 'Databases and queues', categories: ['database', 'queue'] },
  { title: 'Web servers and programs', categories: ['web_server', 'runtime'] },
];
const OTHER = 'Other';
const AT_TELOPI = 'Set up at telopi.com';

/** These have their steps under "Add a system". */
const SYSTEMS: Record<string, string> = { kubernetes: 'kubernetes', machines: 'linux' };

interface Row {
  id: string;
  name: string;
  text: string;
  href: string;
  out?: boolean;
  item?: Integration;
}

/** What Telopi sets up itself, in one row for each kind. */
const TELOPI_ROWS = [
  {
    category: 'website',
    name: 'Website and uptime',
    text: 'Speed and errors for your visitors, and whether your site is up',
  },
  { category: 'deploys', name: 'GitHub, GitLab and Argo CD', text: 'Your deploys beside your data' },
];

export function groupsOf(items: Integration[], search: string): Array<{ title: string; rows: Row[] }> {
  const groups = new Map<string, Row[]>(
    ['Connected', ...GROUPS.map((g) => g.title), OTHER, AT_TELOPI].map((title) => [title, []])
  );
  const wanted = search.trim().toLowerCase();
  const add = (title: string, row: Row, words = '') => {
    if (`${row.name} ${row.text} ${words}`.toLowerCase().includes(wanted)) {
      groups.get(title)!.push(row);
    }
  };
  for (const i of items.filter((x) => !x.atTelopi)) {
    const title = i.arrives ? 'Connected' : (GROUPS.find((g) => g.categories.includes(i.category))?.title ?? OTHER);
    add(title, {
      id: i.id,
      name: i.name,
      text: i.description,
      href: connectUrl(SYSTEMS[i.id] ?? `integrations/${i.id}`),
      item: i,
    });
  }
  const telopi = items.filter((x) => x.atTelopi);
  for (const { category, ...row } of TELOPI_ROWS) {
    if (telopi.some((i) => i.category === category)) {
      add(AT_TELOPI, { ...row, id: category, href: telopiPanelPage('integrations'), out: true });
    }
  }
  for (const i of telopi.filter((x) => !TELOPI_ROWS.some((r) => r.category === x.category))) {
    const href = telopiPanelPage(`integrations/${encodeURIComponent(i.id)}`);
    add(AT_TELOPI, { id: i.id, name: i.name, text: i.description, href, out: true });
  }
  return [...groups].map(([title, rows]) => ({ title, rows })).filter((g) => g.rows.length > 0);
}

export function Integrations() {
  const s = useStyles2(getStyles);
  const integrations = useLoaded(listIntegrations);
  const [search, setSearch] = useState('');
  return (
    <Lists tab="integrations">
      <Read from={integrations} what="the integrations">
        {(items) => {
          const groups = groupsOf(items, search);
          return (
            <>
              <div className={s.field}>
                <Input
                  type="search"
                  prefix={<Icon name="search" />}
                  aria-label="Search integrations"
                  placeholder="Search integrations"
                  value={search}
                  onChange={(e) => setSearch(e.currentTarget.value)}
                />
              </div>
              {groups.map((g) => (
                <section key={g.title}>
                  <h2 className={s.subtitle}>{g.title}</h2>
                  <ul className={`${s.box} ${s.plain}`}>
                    {g.rows.map((row) => (
                      <li key={row.id}>
                        <a
                          className={`${s.row} ${s.rowLink}`}
                          href={row.href}
                          {...(row.out && { target: '_blank', rel: 'noreferrer' })}
                        >
                          <div className={s.rowText}>
                            <p className={s.strong}>{row.name}</p>
                            <p className={s.small}>{row.text}</p>
                          </div>
                          {row.item?.arrives && <State on>Data arrives</State>}
                          {row.item && !row.item.checked && <State on={false}>Could not check</State>}
                          <Icon name={row.out ? 'external-link-alt' : 'angle-right'} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <p role="status">{groups.length === 0 && `Nothing is called “${search.trim()}”.`}</p>
            </>
          );
        }}
      </Read>
    </Lists>
  );
}

export function IntegrationSteps({ id }: { id: string }) {
  const integrations = useLoaded(listIntegrations, CHECK_EVERY);
  const keys = useLoaded(listKeys);
  return (
    <>
      <Back to="integrations">Integrations</Back>
      <Read from={integrations} what="the steps">
        {(items) => {
          const item = items.find((i) => i.id === id && !i.atTelopi);
          return item ? (
            <IntegrationPage item={item} keys={keys} />
          ) : (
            <Head title="There is no such integration" text="It may have a new name. Look for it in the list." />
          );
        }}
      </Read>
    </>
  );
}

function IntegrationPage({ item, keys: read }: { item: Integration; keys: Loaded<Keys> }) {
  const s = useStyles2(getStyles);
  const link = useKeyLink();
  const keys = read.data;
  const usable = (keys?.items ?? [])
    .filter((k) => k.status === 'active')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [picked, setPicked] = useState<string>();
  // The newest key, until the person picks another: a key made for this one is then the one used.
  const key = usable.find((k) => k.id === picked) ?? usable[0];
  // By a function, so a $ in a name is never read as a pattern.
  const code = key ? item.alloy.replace(/\$\{USERNAME\}/g, () => key.username) : item.alloy;
  const keyed = item.alloy.includes('${USERNAME}');
  const why = whyNoNewKey(keys);
  const has = [item.dashboard && 'a dashboard', item.alerts && 'alerts when something is wrong'].filter(Boolean);
  return (
    <>
      <Head title={item.name} text={item.description} />
      {item.arrives ? (
        <Alert title="Data arrives" severity="success" bottomSpacing={0} />
      ) : item.checked ? (
        <Alert title="Nothing arrives yet" severity="info" bottomSpacing={0}>
          This changes by itself when the first data is here.
        </Alert>
      ) : (
        <Alert title="We could not check whether data arrives" severity="info" bottomSpacing={0}>
          We will try again in a minute.
        </Alert>
      )}
      <Steps>
        <Step
          n={1}
          title="Have these ready"
          text="Alloy is the program that sends your data, and it needs these. The guide says how to set them."
        >
          <dl className={s.fills}>
            {item.env.map((e) => (
              <React.Fragment key={e.name}>
                <dt>{e.name}</dt>
                <dd>{e.description}</dd>
              </React.Fragment>
            ))}
            <dt>TELOPI_PASSWORD</dt>
            <dd>The password of an ingest key</dd>
          </dl>
          {why ? (
            <p>{why}</p>
          ) : (
            <TelopiButton link={link} request={{ action: 'key_create', name: item.name }}>
              Make a key at Telopi
            </TelopiButton>
          )}
          <LinkProblem link={link} />
        </Step>
        <Step n={2} title="Copy this code and fill it in" text="It is for Alloy, and holds no password.">
          {keyed && !keys && read.problem && (
            <p>
              We could not read your keys, so the username is not filled in.{' '}
              <Button variant="secondary" size="sm" icon="sync" onClick={read.reload}>
                Try again
              </Button>
            </p>
          )}
          {keyed && usable.length === 1 && <p>It sends with your key {key.name}.</p>}
          {keyed && usable.length > 1 && (
            <Field className={s.field} label="The key it sends with">
              <Combobox
                id="connect-key"
                options={usable.map((k) => ({ value: k.id, label: k.name }))}
                value={key.id}
                onChange={(o) => setPicked(o.value)}
              />
            </Field>
          )}
          {(item.settings.length > 0 || (keyed && !key)) && (
            <>
              <p>Put your own values in these places:</p>
              <dl className={s.fills}>
                {keyed && !key && (
                  <>
                    <dt>{'${USERNAME}'}</dt>
                    <dd>The username of your ingest key.{keys && ' It is filled in here once you have a key.'}</dd>
                  </>
                )}
                {item.settings.map((x) => (
                  <React.Fragment key={x.name}>
                    <dt>{`\${${x.name}}`}</dt>
                    <dd>
                      {x.description} {x.example && !x.description.includes(x.example) && `For example: ${x.example}`}
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
            </>
          )}
          <pre className={s.code} role="region" tabIndex={0} aria-label="Code for Alloy">
            {code}
          </pre>
          <ClipboardButton icon="copy" variant="secondary" getText={() => code}>
            Copy
          </ClipboardButton>
        </Step>
        {/* Never where: Kafka's code in the Alloy that sends the rest stops all of it while Kafka is away (PLT-261). */}
        <Step
          n={3}
          title="Follow the guide"
          text="It says where the code goes and how to start it, which differs between integrations. The first data usually arrives within a few minutes after that."
        >
          <OutLink href={telopiPanelPage(`integrations/${encodeURIComponent(item.id)}`)}>
            The guide for {item.name}
          </OutLink>
        </Step>
      </Steps>
      {has.length > 0 && (
        <section className={`${s.box} ${s.padded} ${s.between}`}>
          <div>
            <h2 className={s.strong}>What you get</h2>
            <p className={s.muted}>{(has.join(', and ') + '.').replace(/^./, (c) => c.toUpperCase())}</p>
          </div>
          {item.dashboard && (
            <a className={s.link} href={internal(`/d/${encodeURIComponent(item.dashboard)}`)}>
              Open the dashboard <Icon name="arrow-right" size="sm" />
            </a>
          )}
        </section>
      )}
    </>
  );
}
