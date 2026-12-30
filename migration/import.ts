import { importSite } from './management.ts';
import { validateExport } from './records.ts';

const args = process.argv.slice(2);
if (args.some((a) => !['--dry-run', '--publish'].includes(a))) throw Error('Use --dry-run or --publish');
const summary = await validateExport();
if (args.includes('--dry-run')) {
  console.log('Offline import preview. No API requests.', summary);
} else {
  const {
    CONTENTFUL_SPACE_ID: space,
    CONTENTFUL_ENVIRONMENT: environment,
    CONTENTFUL_MANAGEMENT_TOKEN: token,
    CONTENTFUL_REGION: region,
  } = process.env;
  console.log('Contentful import', space, environment || 'master', summary);
  console.log(await importSite({ space, environment, token, region }, args.includes('--publish')));
}
