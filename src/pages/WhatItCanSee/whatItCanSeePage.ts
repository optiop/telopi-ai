import { EmbeddedScene, SceneAppPage, SceneReactObject } from '@grafana/scenes';
import { PageLayoutType } from '@grafana/data';
import { WhatItCanSeeView } from './WhatItCanSeeView';
import { prefixRoute } from '../../utils/utils.routing';
import { ROUTES } from '../../constants';

/** Named as in the menu; the view draws its own, longer heading. */
export const whatItCanSeePage = new SceneAppPage({
  title: 'What it can see',
  url: prefixRoute(ROUTES.WhatItCanSee),
  routePath: ROUTES.WhatItCanSee,
  layout: PageLayoutType.Custom,
  getScene: () => new EmbeddedScene({ body: new SceneReactObject({ component: WhatItCanSeeView }) }),
});
