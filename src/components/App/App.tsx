import React from 'react';
import { Navigate, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import { SceneApp, useSceneApp } from '@grafana/scenes';
import { AppRootProps } from '@grafana/data';
import { PluginPropsContext } from '../../utils/utils.plugin';
import { prefixRoute } from '../../utils/utils.routing';
import { MOVED_TO_USAGE, OLD_ROUTES, ROUTES, USAGE_URL } from '../../constants';
import { AlertsPage } from '../../pages/Alerts/AlertsPage';
import { chatPage } from '../../pages/Chat/chatPage';
import { ConnectPage } from '../../pages/Connect/ConnectPage';
import { whatItCanSeePage } from '../../pages/WhatItCanSee/whatItCanSeePage';

function getSceneApp() {
  return new SceneApp({
    pages: [chatPage, whatItCanSeePage],
    urlSyncOptions: {
      updateUrlOnInit: true,
      createBrowserHistorySteps: true,
    },
  });
}

function AppWithScenes() {
  const scene = useSceneApp(getSceneApp);

  return <scene.Component model={scene} />;
}

/**
 * Old links go to the pages that replaced them: Home to Chat, and Usage (and the older
 * Cardinality) to the Usage app, which has its own plugin since PLT-343. The bare app path opens Chat.
 */
export function AppRoutes() {
  return (
    <Routes>
      {Object.entries(OLD_ROUTES).map(([from, to]) => (
        <Route key={from} path={`${from}/*`} element={<Navigate to={prefixRoute(to)} replace />} />
      ))}
      {MOVED_TO_USAGE.map((from) => (
        <Route key={from} path={`${from}/*`} element={<Navigate to={USAGE_URL} replace />} />
      ))}
      <Route index element={<Navigate to={prefixRoute(ROUTES.Chat)} replace />} />
      <Route path="*" element={<AppWithScenes />} />
    </Routes>
  );
}

/** These two stand before the routes: Grafana may give them a route of their own, and then paths below are cut off. */
export function AppPages() {
  const { pathname } = useLocation();
  if (matchPath(`${prefixRoute(ROUTES.Alerts)}/*`, pathname)) {
    return <AlertsPage />;
  }
  return matchPath(`${prefixRoute(ROUTES.Connect)}/*`, pathname) ? <ConnectPage /> : <AppRoutes />;
}

function App(props: AppRootProps) {
  return (
    <PluginPropsContext.Provider value={props}>
      <AppPages />
    </PluginPropsContext.Provider>
  );
}

export default App;
