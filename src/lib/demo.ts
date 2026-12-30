import { validate } from './schema.ts';
import settings from '../data/demo/settings.json' with { type: 'json' };
import homepage from '../data/demo/homepage.json' with { type: 'json' };
import activities from '../data/demo/activities.json' with { type: 'json' };
import gallery from '../data/demo/gallery.json' with { type: 'json' };
import impressum from '../data/demo/impressum.json' with { type: 'json' };
import posts from '../data/demo/posts.json' with { type: 'json' };
import assets from '../data/demo/assets.json' with { type: 'json' };

export const demo = validate({
  settings,
  homepage,
  activities,
  gallery,
  legal: [impressum],
  posts,
  assets,
});
