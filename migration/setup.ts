import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { OrganizationGrantRequired, spaceClient, verifyPublication } from './bootstrap.ts';
import { validateExport } from './records.ts';
import { importSite } from './management.ts';

// Shell values (including the hidden prompt) take priority over both files.
for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const repository = 'highland-walker/stone-walker-landing';
const options = process.argv.slice(2);
const publish = options.includes('--publish');
const github = options.includes('--github');
if (options.some((o) => !['--publish', '--github'].includes(o)))
  throw Error('Valid options are --publish and --github');
const {
  CONTENTFUL_SPACE_ID: space,
  CONTENTFUL_ENVIRONMENT: environment = 'master',
  CONTENTFUL_REGION: region = 'us',
} = process.env;
const target = { space, environment, region };

function cliToken() {
  const path = join(homedir(), '.contentfulrc.json');
  if (!existsSync(path)) return;
  const rc = JSON.parse(readFileSync(path, 'utf8'));
  if (rc.host === (region === 'eu' ? 'api.eu.contentful.com' : 'api.contentful.com'))
    return rc.managementToken;
}

function gh(args: string[], input?: string) {
  const child = spawnSync('gh', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  if (child.status !== 0)
    throw Error(
      'GitHub CLI failed at ' +
        args.slice(0, 2).join(' ') +
        '. Check administrator access to ' +
        repository +
        ' and GitHub Pages settings.',
    );
  return child.stdout.trim();
}

async function setup() {
  if (!space) throw Error('Set CONTENTFUL_SPACE_ID in the ignored .env file');
  const management = {
    ...target,
    token: process.env.CONTENTFUL_MANAGEMENT_TOKEN || (publish || !github ? cliToken() : undefined),
  };
  let delivery = process.env.CONTENTFUL_DELIVERY_TOKEN;
  if (delivery && delivery === management.token)
    throw Error('Use separate delivery and management tokens');
  if (publish || !github) {
    const client = spaceClient(management);
    console.log('Contentful destination', space, await client.inspect());
    console.log('Local export', await validateExport());
    if (!publish) return;
    if (!delivery) delivery = await client.deliveryKey();
    console.log('Import', await importSite(management, true));
  }
  if (!delivery || delivery === management.token)
    throw Error('Provide a separate Contentful delivery key');
  const config = { ...target, token: delivery };
  console.log('Verified published content', await verifyPublication(config));
  if (!process.env.CONTENTFUL_DELIVERY_TOKEN) {
    if (!/^[A-Za-z0-9_-]+$/.test(delivery)) throw Error('Unexpected delivery key format');
    writeFileSync('.env.local', 'CONTENTFUL_DELIVERY_TOKEN=' + delivery + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    console.log('Saved the read-only key in .env.local');
  }
  if (!github) return;
  delete process.env.CONTENTFUL_MANAGEMENT_TOKEN;
  delete process.env.CONTENTFUL_DELIVERY_TOKEN;
  const repo = JSON.parse(gh(['api', 'repos/' + repository]));
  if (repo.full_name !== repository || !repo.permissions?.admin)
    throw Error('Sign in with administrator access to ' + repository);
  const path = 'repos/' + repository + '/pages';
  const pages = repo.has_pages ? JSON.parse(gh(['api', path])) : null;
  if (pages && pages.build_type !== 'workflow')
    throw Error('Set the Pages source to GitHub Actions before deploying.');
  for (const [name, value] of Object.entries({
    CONTENTFUL_SPACE_ID: space,
    CONTENTFUL_DELIVERY_TOKEN: delivery,
  })) {
    gh(['secret', 'set', name, '--repo', repository], value);
  }
  for (const [name, value] of Object.entries({
    CONTENTFUL_REGION: region,
    CONTENTFUL_ENVIRONMENT: environment,
  })) {
    gh(['variable', 'set', name, '--repo', repository, '--body', value]);
  }
  if (!pages) gh(['api', path, '--method', 'POST', '-f', 'build_type=workflow']);
  gh(['workflow', 'run', 'deploy.yml', '--ref', 'main', '--repo', repository]);
  console.log('Deployment requested. Check https://github.com/' + repository + '/actions');
}
setup().catch((e) => {
  console.error(e.message);
  process.exitCode = e instanceof OrganizationGrantRequired ? 77 : 1;
});
