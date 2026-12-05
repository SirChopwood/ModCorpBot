import type { H3Event } from 'h3';

export default defineOAuthTwitchEventHandler({
  // user:read:moderated_channels lets RRM list the channels a DJ moderates.
  config: { scope: ['user:read:moderated_channels'] },

  async onSuccess(requestEvent, { user }) {
    // nuxt-auth-utils types this as its own RequestEvent; at runtime it is the usual H3 event.
    const event = requestEvent as unknown as H3Event;

    const row = await signIn(event, {
      provider: 'twitch',
      providerId: user.id,
      login: user.login,
      displayName: user.display_name ?? user.login,
      avatar: user.profile_image_url ?? null,
    });

    await setUserSession(event, { user: toSessionUser(row) });

    return sendRedirect(event, '/');
  },

  onError(event, error) {
    console.error('Twitch sign-in failed', error);

    return sendRedirect(event as unknown as H3Event, '/?login=failed');
  },
});
