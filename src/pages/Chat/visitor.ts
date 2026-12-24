import { useEffect, useState } from 'react';
import { lastValueFrom } from 'rxjs';
import { config, getBackendSrv } from '@grafana/runtime';

/**
 * What Telopi's live demo gives its visitors to ask, written by the demo itself: the same
 * questions as on its first screen. Any other Grafana answers 404.
 */
export const QUESTIONS_URL = '/start/questions.json';

export const DEMO_LINE = {
  en: 'This is a live demo. Ask about the data you see here.',
  de: 'Das ist eine Live-Demo. Fragen Sie nach den Daten, die Sie hier sehen.',
};

export interface Demo {
  line: string;
  questions: string[];
}

/** Somebody without a login: a visitor of the demo, or of a Grafana open to everyone. */
export const isVisitor = () => config.bootData?.user?.isSignedIn === false;

/** The demo's line and questions in Grafana's language, or undefined for anything unexpected. */
export function toDemo(v: unknown, language = ''): Demo | undefined {
  if (!v || typeof v !== 'object') {
    return undefined;
  }
  const read = (list: unknown) =>
    (Array.isArray(list) ? list : [])
      .filter((q): q is string => typeof q === 'string')
      .map((q) => q.trim())
      .filter(Boolean)
      .slice(0, 4);
  const { en, de } = v as { en?: unknown; de?: unknown };
  const german = /^de\b/i.test(language) ? read(de) : [];
  if (german.length) {
    return { line: DEMO_LINE.de, questions: german };
  }
  const english = read(en);
  return english.length ? { line: DEMO_LINE.en, questions: english } : undefined;
}

/** `checking` until the demo answered; without a demo a visitor gets no examples. */
export function useDemo(visitor: boolean): { checking: boolean; demo?: Demo } {
  const [state, setState] = useState<{ checking: boolean; demo?: Demo }>({ checking: visitor });
  useEffect(() => {
    if (!visitor) {
      return;
    }
    let live = true;
    lastValueFrom(
      getBackendSrv().fetch<unknown>({ url: QUESTIONS_URL, showErrorAlert: false, showSuccessAlert: false })
    ).then(
      (res) => live && setState({ checking: false, demo: toDemo(res.data, config.bootData.user.language) }),
      () => live && setState({ checking: false })
    );
    return () => {
      live = false;
    };
  }, [visitor]);
  return state;
}
