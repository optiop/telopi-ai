import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { NEVER, of, throwError } from 'rxjs';
import { WhatItCanSeeView } from './WhatItCanSeeView';

const fetch = jest.fn();
jest.mock('@grafana/runtime', () => ({ getBackendSrv: () => ({ fetch }) }));

const answer = (status: string) =>
  of({
    status: 200,
    data: {
      connections: [
        {
          id: 'grafana',
          name: 'Grafana',
          description: 'Your own Grafana.',
          status,
          access: 'read',
          does: ['Read log lines', 'Find dashboards'],
        },
      ],
    },
  });
const fail = (status: number, reason: string) => throwError(() => ({ status, data: { reason } }));

async function show() {
  render(<WhatItCanSeeView />);
  await act(async () => {});
}

describe('WhatItCanSeeView', () => {
  it.each([
    ['on', 'On', 'What it may do'],
    ['ai-off', 'AI is off', 'What it may do when AI is on'],
    ['unavailable', 'Not available', 'What it may do when it is available'],
  ])('shows a source that is %s', async (status, badge, heading) => {
    fetch.mockReturnValue(answer(status));
    await show();
    expect(screen.getByRole('heading', { level: 1, name: 'What Telopi AI can see' })).toBeVisible();
    expect(screen.getByText(badge)).toBeVisible();
    expect(screen.getByText('Can only read')).toBeVisible();
    expect(screen.getByRole('heading', { name: heading })).toBeVisible();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Read log lines', 'Find dashboards']);
  });

  it('shows grey boxes while it loads, and says so to a screen reader', async () => {
    fetch.mockReturnValue(NEVER);
    await show();
    expect(screen.getByRole('status')).toHaveTextContent(/^Loading what Telopi AI can see$/);
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('says it is not available in a Grafana without Telopi', async () => {
    fetch.mockReturnValue(fail(503, 'assistant-not-configured'));
    await show();
    expect(screen.getByText('Not available')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says it is not ready yet where the API is older than this page', async () => {
    fetch.mockReturnValue(fail(404, 'not-found'));
    await show();
    expect(screen.getByText('This page is not ready yet')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('offers to try again when it could not load', async () => {
    fetch.mockReturnValue(fail(502, 'assistant-failed'));
    await show();
    expect(screen.getByText('We could not load this page')).toBeVisible();
    fetch.mockReturnValue(answer('on'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(screen.getByText('On')).toBeVisible();
  });
});
