import React from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { PageLayoutType } from '@grafana/data';
import { PluginPage } from '@grafana/runtime';
import { useStyles2 } from '@grafana/ui';
import { AddSystem, PLACES, PlatformSteps } from './AddSystem';
import { IntegrationSteps, Integrations } from './Integrations';
import { IngestKeys } from './Keys';
import { getStyles } from './parts';
import { ROUTES } from '../../constants';
import { prefixRoute } from '../../utils/utils.routing';

function Content() {
  const { pathname } = useLocation();
  const path = `${prefixRoute(ROUTES.Connect)}/:first?/:second?`;
  const { first = '', second } = matchPath(path, pathname)?.params ?? {};
  if (first === 'integrations') {
    return second ? <IntegrationSteps key={second} id={second} /> : <Integrations />;
  }
  if (first === 'keys') {
    return <IngestKeys />;
  }
  return Object.hasOwn(PLACES, first) ? <PlatformSteps key={first} id={first} /> : <AddSystem />;
}

/**
 * Connect (PLT-382): how to send data to this Grafana. It shows what Telopi's API gives and
 * changes nothing itself: a change of a key is confirmed on a page at Telopi, and a password is
 * never shown here. It reads the whole address, not a part a route gives: Grafana makes a route
 * of its own for this page when its settings put it at the top of the menu.
 */
export function ConnectPage() {
  const s = useStyles2(getStyles);
  return (
    <PluginPage layout={PageLayoutType.Custom}>
      <div className={s.page}>
        <Content />
      </div>
    </PluginPage>
  );
}
