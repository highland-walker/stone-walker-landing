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

## Connect the Stone Walker space

On this Mac the ignored `.env` already selects the Stone Walker space and the `master` environment. On a fresh checkout, copy `.env.example` to `.env`, set `CONTENTFUL_SPACE_ID`, and check the environment and region. Use `us` for standard Contentful accounts or `eu` for EU data residency. Leave `CONTENT_SOURCE=demo` for local development.

Run **`npm run cms:connect`** in a terminal on macOS or Linux. In the Stone Walker space, open **Settings → CMA tokens** and create a [personal access token](https://www.contentful.com/developers/docs/references/authentication/). Paste it into the hidden prompt only. The command keeps this credential in memory and leaves the global CLI login unchanged.

If you see `OrganizationAccessGrantRequired`, open [your account’s CMA tokens](https://app.contentful.com/account/profile/cma_tokens), find the token you entered and choose **Authorize access** for the organization that owns the space. Press Enter at the retry prompt. Only the read-only check repeats. If the organization is missing, check which Contentful account is signed in and ask the organization administrator to confirm membership. The setup creates `.env.local` only after verifying published content.

1. Check the printed space name and environment. The command checks for incompatible types and duplicate single-page entries before requesting publication.
2. Approve the import to create the six types, 15 assets and 19 entries in a fresh space. Published records are skipped and conflicting entry drafts are preserved. The importer uses the default locale for the German content. The [model](content-model.json) includes a homepage, site settings, three activities, a gallery, the Impressum and 12 blog posts.
3. The command creates or reuses a dedicated [delivery key](https://www.contentful.com/developers/docs/references/content-management-api/api-keys/) for the selected environment, verifies the original slugs through the Delivery API and saves the read-only key in the ignored `.env.local` with private file permissions. It then builds the published site locally. Use `npm run build:cms` and `npm run preview` to repeat that check.
4. Choose whether to deploy through GitHub Pages. You can resume **only this step** with `npm run cms:connect -- --github-only` after the import. Revoke any temporary setup credentials when finished. Keep the delivery key active.

The CMS renders new articles based on their slug and publication date. Enter dates with a time and timezone. Provide image descriptions for alt text. Publish linked assets before publishing an entry. Keep exactly one published homepage, settings entry, gallery and Impressum. Publish a `legalPage` with slug `datenschutz` when approved privacy text is ready.

### Other setup options

- `npm run cms:setup` checks the target without remote writes using a local management token or the saved Contentful CLI login.
- `npm run migrate:contentful` creates drafts when you supply a local `CONTENTFUL_MANAGEMENT_TOKEN`. Review the drafts in Contentful. `npm run cms:setup -- --publish` imports and publishes matching drafts.
- `npm run cms:setup -- --github` verifies published content using the delivery token and configures GitHub. No management token is required for this step.

## GitHub Pages

The setup uses the GitHub CLI to configure `highland-walker/stone-walker-landing`. The current GitHub user needs repository admin access. A Git SSH deploy key alone cannot manage repository settings. If the CLI account lacks access, the terminal can accept a temporary fine-grained GitHub token restricted to that repository. Give it Actions, Secrets and Variables read/write permissions and Pages read access. Creating a new Pages site also requires [Pages and Administration write permissions](https://docs.github.com/en/rest/pages/pages). You can instead enable Pages with GitHub Actions under repository settings before setup.

The setup sets the repository secrets `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` through standard input. It sets `CONTENTFUL_ENVIRONMENT` and `CONTENTFUL_REGION` as variables and dispatches [the deployment workflow](https://github.com/highland-walker/stone-walker-landing/actions/workflows/deploy.yml). Management credentials stay local. Existing Pages sites using a different publishing source require an explicit change to GitHub Actions.

### Updating the live site

GitHub Pages serves a static build of published Contentful entries. Changes go live only on a push to `main` or a manual deployment. After publishing content, open [Build and deploy Stone Walker](https://github.com/highland-walker/stone-walker-landing/actions/workflows/deploy.yml), choose **Run workflow**, select **main**, and confirm. There is no timer or webhook.

The workflow runs `npm run build:cms` and verifies the output before uploading it. It checks canonical URLs, site-relative paths, referenced Contentful images, and exclusion of the delivery token and local demo assets. The demo remains available via `npm run dev`. For a local check of the GitHub project URL use these commands.

```sh
export SITE_URL=https://highland-walker.github.io BASE_PATH=/stone-walker-landing/
npm run build:cms
node --env-file=.env --env-file=.env.local tests/pages.mjs
```

Site origin and base path come from [GitHub Pages configuration](https://github.com/actions/configure-pages). No DNS changes are required for local testing.
