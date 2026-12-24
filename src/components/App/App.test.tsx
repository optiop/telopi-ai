import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppPages } from './App';

// The real pages would load all of Grafana; only the redirects are under test here.
jest.mock('@grafana/scenes', () => ({
  SceneApp: jest.fn(),
  useSceneApp: () => ({ Component: () => <div>scenes</div> }),
}));
jest.mock('../../pages/Alerts/AlertsPage', () => ({ AlertsPage: () => <div>alerts</div> }));
jest.mock('../../pages/Chat/chatPage', () => ({ chatPage: {} }));
jest.mock('../../pages/Connect/ConnectPage', () => ({ ConnectPage: () => <div>connect</div> }));
jest.mock('../../pages/WhatItCanSee/whatItCanSeePage', () => ({ whatItCanSeePage: {} }));

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function at(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/a/optiop-telopi-app/*" element={<AppPages />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>
  );
  return screen.getByTestId('where').textContent;
}

describe('AppPages', () => {
  it.each([
    ['/a/optiop-telopi-app/home', '/a/optiop-telopi-app/chat'],
    ['/a/optiop-telopi-app/cardinality', '/a/optiop-telopiusage-app/usage'],
    ['/a/optiop-telopi-app', '/a/optiop-telopi-app/chat'],
    ['/a/optiop-telopi-app/usage', '/a/optiop-telopiusage-app/usage'],
    ['/a/optiop-telopi-app/chat', '/a/optiop-telopi-app/chat'],
    ['/a/optiop-telopi-app/what-it-can-see', '/a/optiop-telopi-app/what-it-can-see'],
  ])('sends %s to %s', (from, to) => {
    expect(at(from)).toBe(to);
  });

  it.each(['', '/ab12-1766484540'])('shows Alerts%s, also where Grafana gives it its own route', (rest) => {
    for (const route of ['/a/optiop-telopi-app/*', '/a/optiop-telopi-app/alerts/*']) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[`/a/optiop-telopi-app/alerts${rest}`]}>
          <Routes>
            <Route path={route} element={<AppPages />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByText('alerts')).toBeVisible();
      unmount();
    }
  });

  it.each(['', '/keys', '/integrations/mysql'])(
    'shows Connect%s, also where Grafana gives it its own route',
    (rest) => {
      for (const route of ['/a/optiop-telopi-app/*', '/a/optiop-telopi-app/connect/*']) {
        const { unmount } = render(
          <MemoryRouter initialEntries={[`/a/optiop-telopi-app/connect${rest}`]}>
            <Routes>
              <Route path={route} element={<AppPages />} />
            </Routes>
          </MemoryRouter>
        );
        expect(screen.getByText('connect')).toBeVisible();
        unmount();
      }
    }
  );
});
