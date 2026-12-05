import type { H3Event } from 'h3';

export default defineOAuthDiscordEventHandler({
  config: { scope: ['identify'] },

  async onSuccess(requestEvent, { user }) {
    // nuxt-auth-utils types this as its own RequestEvent; at runtime it is the usual H3 event.
    const event = requestEvent as unknown as H3Event;

    const avatar = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
      : null;

    const row = await signIn(event, {
      provider: 'discord',
      providerId: user.id,
      login: user.username,
      displayName: user.global_name ?? user.username,
      avatar,
    });

    await setUserSession(event, { user: toSessionUser(row) });

    return sendRedirect(event, '/');
  },

  onError(event, error) {
    console.error('Discord sign-in failed', error);

    return sendRedirect(event as unknown as H3Event, '/?login=failed');
  },
});
