<script setup lang="ts">
const { loggedIn, user } = useUserSession();
const route = useRoute();

const loginFailed = computed(() => route.query.login === 'failed');
</script>

<template>
  <section>
    <h1>ModCorpBot</h1>

    <p v-if="loginFailed" role="alert">Sign-in did not work. Please try again.</p>

    <!-- ───── Signed out ───── -->
    <template v-if="!loggedIn">
      <p>Sign in to manage servers, groups and requests.</p>
      <p>
        <a href="/auth/discord">Sign in with Discord</a>
        ·
        <a href="/auth/twitch">Sign in with Twitch</a>
      </p>
    </template>

    <!-- ───── Signed in ───── -->
    <template v-else>
      <p>Signed in as {{ user?.displayName }}.</p>

      <h2>Linked accounts</h2>
      <ul>
        <li>
          Discord:
          <span v-if="user?.discordId">linked</span>
          <a v-else href="/auth/discord">Link Discord</a>
        </li>
        <li>
          Twitch:
          <span v-if="user?.twitchLogin">{{ user.twitchLogin }}</span>
          <a v-else href="/auth/twitch">Link Twitch</a>
        </li>
      </ul>
    </template>
  </section>
</template>
