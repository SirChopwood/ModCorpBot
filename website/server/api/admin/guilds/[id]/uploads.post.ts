/** Image upload for team art, achievement and item icons, and raid class images. Stored in R2, served from /uploads/<key>. */
const TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};
const MAX_BYTES = 2 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const { user } = await requireUserSession(event);

  const allowed = await Promise.all(
    [TEAMS_MANAGE, PROFILE_MANAGE, RAIDS_MANAGE].map((k) => hasPermission(event, user, guildId, k)),
  );
  if (!allowed.some(Boolean)) throw createError({ statusCode: 403, message: 'You cannot upload images in this server' });

  const parts = await readMultipartFormData(event);
  const file = parts?.find((p) => p.name === 'file');
  if (!file?.data?.length) throw createError({ statusCode: 400, message: 'Choose an image to upload' });

  const ext = TYPES[file.type ?? ''];
  if (!ext) throw createError({ statusCode: 400, message: 'Images must be PNG, JPEG, GIF or WebP' });
  if (file.data.length > MAX_BYTES) throw createError({ statusCode: 400, message: 'Images must be 2 MB or smaller' });

  const key = `g/${guildId}/${crypto.randomUUID()}.${ext}`;
  await cloudflareEnv(event).UPLOADS.put(key, file.data, { httpMetadata: { contentType: file.type } });

  return { key, url: uploadUrl(event, key) };
});
