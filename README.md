# Stone Walker e.V.

German Astro website for the Fürstenwalde Highland sports club. The local demo uses a portable snapshot of the public WordPress content. The original backup, an installed WordPress site and API credentials are unnecessary for everyday development.

## Run locally

Use Node.js 24 LTS or another supported Node version from 22.18 onwards.

```sh
npm ci
npm run dev
```

Open [localhost:4321](http://localhost:4321/). The default is `CONTENT_SOURCE=demo`. If you change environment variables, restart Astro. Build and inspect the static output with `npm run build` and `npm run preview`.

## Verify the demo

- `npm run check` checks TypeScript and Astro templates.
- `npm test` checks the export, verifies a simulated paginated Contentful response and tests repeat imports using a simulated management API.
- `npm run test:browser` runs Chrome against the local demo. Set `TEST_URL` to test a different URL ending in a slash. Playback requests are intercepted in this test.
- `npm run migrate:validate` verifies the snapshot and image files offline.
- `npm run migrate:contentful -- --dry-run` prints counts with no external requests or writes.

## Recreate the local snapshot

Run `npm run migrate:extract` with Python 3.10+ and the npm dependencies installed. The operation reads the original ZIP and uploads folder and replaces the generated files in `src/data/demo` and the selected WebP images in `public/images`. It never executes SQL. The ZIP is parsed in memory using the row format of the supplied phpMyAdmin dump.

Override these paths with shell environment variables when moving the extraction to another machine.

| Variable | Default |
| --- | --- |
| `WP_SQL_ZIP` | `~/Downloads/dbs12514818.sql.zip` |
| `WP_UPLOADS` | `~/Documents/wordpress/NEW/StoneWalker/wp-content/uploads` |

The extractor targets this specific backup. It selects only published, unprotected posts from the live `wp_posts` table. It retains all 12 original post slugs and dates, bold text, the competition table and seven video links. The 27 private posts, draft privacy template, old `_wp_posts` data, revisions, user records, unused media and plugin configuration stay out of the site. The three historical landing page aliases direct visitors to the home page.

The homepage uses the Elementor text, club motto, activity descriptions, contact details and gallery. The introductory paragraph and a video-only post excerpt were written for the redesign. The 15 selected images include the crest, tartan, team and competition photos. Re-extraction checks the expected public post IDs. Review the extractor and checks before using a different database dump.

## Connect Contentful

Copy `.env.example` to `.env` and select a dedicated space/environment. Set `CONTENTFUL_SPACE_ID`, `CONTENTFUL_ENVIRONMENT`, and `CONTENTFUL_REGION` (`us` or `eu` for EU data residency). The six content types are described in [content-model.json](content-model.json). The importer uses the target environment's default locale for German content.

1. Provide a local `CONTENTFUL_MANAGEMENT_TOKEN` for model creation, asset uploads and entry writes. Run the offline dry run first.
2. Run `npm run migrate:contentful` to create and activate missing types and write asset and entry drafts. Expect 19 entries and 15 assets on a fresh target. The script processes uploaded images and creates linked entries. It uses stable IDs, skips published records and stops on conflicting edited entry drafts. Review changes in the CMS.
3. Publish approved content in Contentful. Alternatively, `npm run migrate:contentful -- --publish` processes the same import and publishes matching drafts, assets first. Avoid using this switch on edited drafts. Remove the management token from the local environment after migration.
4. Set `CONTENT_SOURCE=contentful` and a read-only `CONTENTFUL_DELIVERY_TOKEN`. Run `npm run build` and check `npm run preview`. Missing settings or incomplete required content will fail the build.

Publish one site settings entry, one homepage, one gallery, the activities and an Impressum. To enable the privacy page and footer link, publish an approved `legalPage` with the slug `datenschutz`. Review the original Impressum and contact details before launch. The backup's generic draft privacy text has not been published.

Contentful references are documented in the [management API overview](https://www.contentful.com/developers/docs/references/content-management-api/overview/) and [asset upload guide](https://www.contentful.com/developers/docs/references/content-management-api/uploads/).

## Deploy later

When the destination repository is known, enable GitHub Pages with GitHub Actions. Add `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` as Actions secrets. Set the repository variables `CONTENTFUL_ENVIRONMENT` and `CONTENTFUL_REGION` as needed. Keep management credentials local.

The workflow builds published content on pushes to main and manual dispatch. Run it again after CMS changes. It derives the site origin and base path from [GitHub Pages configuration](https://github.com/actions/configure-pages). Locally the defaults are `https://www.stone-walker.de` and `/`. No DNS or custom-domain change is performed by this project.
