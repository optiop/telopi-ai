import pluginJson from './plugin.json';

export const PLUGIN_BASE_URL = `/a/${pluginJson.id}`;

export enum ROUTES {
  Chat = 'chat',
  Alerts = 'alerts',
  WhatItCanSee = 'what-it-can-see',
  Connect = 'connect',
}

/** Paths of earlier versions inside this app, sent on to the page that replaced them. */
export const OLD_ROUTES: Record<string, ROUTES> = {
  home: ROUTES.Chat,
};

/** The Usage app (optiop/telopi-usage), split out of this one in PLT-343. */
export const USAGE_APP_ID = 'optiop-telopiusage-app';
export const USAGE_URL = `/a/${USAGE_APP_ID}/usage`;

/** Paths of this app that moved to the Usage app; old links are sent there. */
export const MOVED_TO_USAGE = ['usage', 'cardinality'];

/** The Real User Monitoring app (optiop/telopi-rum), linked to when it is installed. */
export const RUM_APP_ID = 'optiop-telopirum-app';
