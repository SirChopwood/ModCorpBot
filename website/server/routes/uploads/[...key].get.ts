const UPLOAD_KEY = /^g\/\d+\/[\w-]+\.(png|jpg|gif|webp)$/;

/** Serves uploaded images from R2. Keys are random and never reused, so they can be cached forever. */
export default defineEventHandler(async (event) => {
  const key = getRouterParam(event, 'key') ?? '';
  if (!UPLOAD_KEY.test(key)) throw createError({ statusCode: 404 });

  const object = await cloudflareEnv(event).UPLOADS.get(key);
  if (!object) throw createError({ statusCode: 404 });

  setHeader(event, 'content-type', object.httpMetadata?.contentType ?? 'application/octet-stream');
  setHeader(event, 'cache-control', 'public, max-age=31536000, immutable');

  return object.body;
});
