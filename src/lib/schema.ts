import { z } from 'zod';
import { validateRichTextDocument, type Document } from '@contentful/rich-text-types';

const str = z.string().trim().min(1);
const https = z.url({ protocol: /^https$/ });
const slug = str.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const richText = z.custom<Document>(
  (v) => !!v && typeof v === 'object' && validateRichTextDocument(v as Document).length === 0,
  'Invalid Contentful Rich Text document',
);
const date = z.iso.datetime({ offset: true });
const assetSchema = z.object({
  id: str,
  alt: str,
  url: z.union([https, z.string().regex(/^\/images\/[a-z0-9-]+\.webp$/)]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
const postSchema = z.object({
  wpId: z.number().int().optional(),
  title: str,
  slug,
  publishDate: date,
  updatedDate: date.optional(),
  excerpt: str,
  content: richText,
  featuredImage: str.optional(),
});
const schema = z.object({
  settings: z.object({
    title: str,
    email: z.email(),
    facebook: https,
    youtube: https,
    crest: str,
    tartan: str,
  }),
  homepage: z.object({
    title: str,
    welcome: str,
    quote: str,
    intro: str,
    heroImages: z.array(str).min(1),
    teamImage: str,
    trainingTitle: str,
    trainingText: str,
  }),
  activities: z
    .array(
      z.object({
        title: str,
        order: z.number().int(),
        description: str,
        image: str,
        url: https,
        label: str,
      }),
    )
    .min(1),
  gallery: z.object({ title: str, images: z.array(str).min(1) }),
  legal: z
    .array(z.object({ title: str, slug: z.enum(['impressum', 'datenschutz']), content: richText }))
    .min(1),
  posts: z.array(postSchema),
  assets: z.array(assetSchema),
});

export type Site = z.infer<typeof schema>;
export type Post = Site['posts'][number];
export type Photo = Site['assets'][number];
export function validate(data: unknown): Site {
  const site = schema.parse(data);
  const { homepage, settings, activities, posts, legal, gallery } = site;
  const assets = new Set(site.assets.map((a) => a.id));
  for (const id of [
    settings.crest,
    settings.tartan,
    homepage.teamImage,
    ...homepage.heroImages,
    ...gallery.images,
    ...activities.map((a) => a.image),
    ...posts.flatMap((p) => (p.featuredImage ? [p.featuredImage] : [])),
  ]) {
    if (!assets.has(id)) throw Error('Missing published image ' + id);
  }
  if (!legal.some((p) => p.slug === 'impressum')) throw Error('Impressum missing');
  const routes = [
    'blog',
    'intro',
    'elementor-7',
    '404',
    'impressum',
    'datenschutz',
    ...posts.map((p) => p.slug),
  ];
  if (new Set(routes).size !== routes.length || new Set(legal.map((p) => p.slug)).size !== legal.length)
    throw Error('Duplicate or reserved route');
  posts.sort((a, b) => Date.parse(b.publishDate) - Date.parse(a.publishDate));
  activities.sort((a, b) => a.order - b.order);
  return site;
}
