import React from 'react';
import { useStyles2 } from '@grafana/ui';
import { getStyles } from './parts';

export function Loading({ what }: { what: string }) {
  const s = useStyles2(getStyles);
  return (
    <div className={s.box} role="status">
      <span className="sr-only">Loading {what}</span>
      {[210, 160, 230].map((width) => (
        <div key={width} className={s.loading}>
          {[0, 90, 180].map((more) => (
            <div key={more} className={s.bar} style={{ width: width + more }} />
          ))}
        </div>
      ))}
    </div>
  );
}
