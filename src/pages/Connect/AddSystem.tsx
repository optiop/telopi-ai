import React, { useState } from 'react';
import { IconName } from '@grafana/data';
import { Field, Icon, Input, useStyles2 } from '@grafana/ui';
import { Keys, Platform, clusterNameError, keyNameError, listKeys, listPlatforms } from '../../connect';
import { telopiPanelUrl } from '../../telopiPanel';
import { System, readConnected } from './connected';
import { useKeyLink, useLoaded } from './hooks';
import { connectUrl } from '../Chat/start/StartContent';
import {
  Back,
  Head,
  LinkProblem,
  Lists,
  OutLink,
  Problem,
  Read,
  State,
  Step,
  Steps,
  TelopiButton,
  getStyles,
  whyNoNewKey,
} from './parts';

/** How often the page looks for new data while somebody waits for it. */
export const LOOK_EVERY = 15_000;
/** Connected systems shown; the rest is counted. */
const MAX_SYSTEMS = 20;

interface Place {
  icon: IconName;
  title: string;
  text: string;
  size: string;
  /** The page with its steps. */
  heading: string;
  gives: string;
  example: string;
  nameText: string;
  commands: string;
  run: string;
}

/** The places drawn as tiles, by the API's id. Everything else is set up at Telopi. */
export const PLACES: Record<string, Place> = {
  linux: {
    icon: 'database',
    title: 'A server',
    text: 'See a Linux server’s load, memory and disks.',
    size: '1 command',
    heading: 'A Linux server',
    gives: 'Its load, memory and disks, in this Grafana.',
    example: 'web-1',
    nameText: 'The key gets the same name, so you can switch off this one server later.',
    commands: 'the command',
    run: 'Run the command on the server',
  },
  kubernetes: {
    icon: 'cube',
    title: 'A Kubernetes cluster',
    text: 'See every node and pod, and read their logs.',
    size: 'A few commands',
    heading: 'A Kubernetes cluster',
    gives: 'Its nodes and pods, and their logs, in this Grafana.',
    example: 'production',
    nameText:
      'Your dashboards show the cluster by this name. The key gets it too, so you can switch off this one later.',
    commands: 'the commands',
    run: 'Run the commands where you use kubectl',
  },
  docker: {
    icon: 'apps',
    title: 'Docker',
    text: 'See how busy the machine that runs it is.',
    size: '2 files',
    heading: 'A machine that runs Docker',
    gives: 'Its load, memory and disks, in this Grafana.',
    example: 'docker-1',
    nameText: 'The key gets the same name, so you can switch off this one machine later.',
    commands: 'the commands',
    run: 'Run the commands on the machine',
  },
};

export function AddSystem() {
  const s = useStyles2(getStyles);
  const platforms = useLoaded(listPlatforms);
  const connected = useLoaded(readConnected);
  const systems = connected.data ?? [];
  return (
    <Lists tab="add">
      <Read from={platforms} what="what you can connect">
        {(data) => (
          <>
            <div className={s.places}>
              {Object.entries(PLACES)
                .filter(([id]) => data.some((p) => p.id === id))
                .map(([id, p]) => (
                  <section key={id} className={s.place}>
                    <Icon name={p.icon} size="lg" className={s.icon} />
                    <h2 className={s.strong}>{p.title}</h2>
                    <p className={s.placeText}>{p.text}</p>
                    <p className={s.small}>{p.size}</p>
                    <a className={s.link} href={connectUrl(id)}>
                      Show me how<span className="sr-only">: {p.title}</span> <Icon name="arrow-right" size="sm" />
                    </a>
                  </section>
                ))}
            </div>
            <p>
              <OutLink href={telopiPanelUrl('connect')}>Windows, Amazon ECS or something else</OutLink>
            </p>
          </>
        )}
      </Read>
      {systems.length > 0 && (
        <section>
          <h2 className={s.subtitle}>Connected</h2>
          <ul className={`${s.box} ${s.plain}`}>
            {systems.slice(0, MAX_SYSTEMS).map((system) => (
              <li key={system.id} className={s.row}>
                <div className={s.rowText}>
                  <p className={s.strong}>{system.name}</p>
                  <p className={s.small}>{system.text}</p>
                </div>
                <State on>Data arrives</State>
              </li>
            ))}
            {systems.length > MAX_SYSTEMS && <li className={s.row}>And {systems.length - MAX_SYSTEMS} more.</li>}
          </ul>
        </section>
      )}
    </Lists>
  );
}

export function PlatformSteps({ id }: { id: string }) {
  const platforms = useLoaded(listPlatforms);
  const keys = useLoaded(listKeys);
  return (
    <>
      <Back to="">Connect</Back>
      <Head title={PLACES[id].heading} text={PLACES[id].gives} />
      <Read from={platforms} what="the steps">
        {(data) => {
          const platform = data.find((p) => p.id === id);
          return platform ? (
            <PlatformForm platform={platform} keys={keys.data} />
          ) : (
            <Problem problem="off" retry={platforms.reload} />
          );
        }}
      </Read>
    </>
  );
}

function PlatformForm({ platform, keys }: { platform: Platform; keys?: Keys }) {
  const s = useStyles2(getStyles);
  const place = PLACES[platform.id];
  const cluster = platform.id === 'kubernetes';
  const [name, setName] = useState(cluster ? 'production' : '');
  const [touched, setTouched] = useState(false);
  const link = useKeyLink();
  const error = cluster ? clusterNameError(name) : keyNameError(name);
  const why = whyNoNewKey(keys);
  return (
    <>
      <Steps>
        <Step n={1} title="Give it a name" text={place.nameText}>
          <Field className={s.field} label="Name" invalid={touched && Boolean(error)} error={touched && error}>
            <Input
              id="connect-name"
              value={name}
              placeholder={place.example}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setName(e.currentTarget.value)}
              onBlur={() => setTouched(name !== '')}
            />
          </Field>
        </Step>
        <Step
          n={2}
          title={`Make the key and get ${place.commands}`}
          text="This opens telopi.com. A password is never shown in Grafana."
        >
          {why ? (
            <p>{why}</p>
          ) : (
            <TelopiButton
              link={link}
              variant="primary"
              disabled={Boolean(error)}
              request={{
                action: 'key_create',
                name: name.trim(),
                platform: platform.id,
                environment: cluster ? name : undefined,
              }}
            >
              Make the key at Telopi
            </TelopiButton>
          )}
          <LinkProblem link={link} />
        </Step>
        <Step n={3} title={place.run} text="Then come back here. The first data usually arrives within a few minutes.">
          <Waiting name={name.trim()} />
        </Step>
      </Steps>
      {platform.guideUrl && (
        <p>
          <OutLink href={platform.guideUrl}>The full guide</OutLink>
        </p>
      )}
    </>
  );
}

/** Says when a system that was not there when the page was opened begins to send. */
function Waiting({ name }: { name: string }) {
  const s = useStyles2(getStyles);
  const connected = useLoaded(readConnected, LOOK_EVERY);
  const [before, setBefore] = useState<Set<string>>();
  if (connected.data && !before) {
    setBefore(new Set(connected.data.map((system) => system.id)));
  }
  const arrived: System[] = connected.data?.filter((x) => before && !before.has(x.id)) ?? [];
  // Not news: it was there before the person began, for example a cluster of the same name.
  const known = connected.data?.find((x) => x.name === name);
  return (
    <div role="status">
      {arrived.length > 0 ? (
        <>
          <State on>
            Data arrives from {arrived[0].name}
            {arrived.length > 1 && ` and ${arrived.length - 1} more`}
          </State>{' '}
          <a className={s.link} href={connectUrl()}>
            See what is connected
          </a>
        </>
      ) : known ? (
        <State on>{known.name} already sends data. Nothing new has arrived yet</State>
      ) : (
        <State on={false} icon="clock-nine">
          {connected.problem ? 'We could not look for new data just now' : 'Nothing new has arrived yet'}
        </State>
      )}
    </div>
  );
}
