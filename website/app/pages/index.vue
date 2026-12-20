<script setup lang="ts">
import ThemeButton from "~/components/generic/ThemeButton.vue";

const { loggedIn, user, clear } = useUserSession();
const route = useRoute();

const loginFailed = computed(() => route.query.login === 'failed');

async function signOut() {
  await clear();
  await navigateTo('/');
}
</script>

<template>
  <section class="text-center flex flex-col justify-center items-center">
    <h1>Welcome to ModCorp</h1>

    <p v-if="loginFailed" role="alert" class="stripes-warning">Sign-in did not work. Please try again.</p>

    <template v-if="!loggedIn">
      <h2>Sign in</h2>
      <div class="flex flex-col items-center gap-2">
        <ThemeButton link="/auth/discord"
                     left-icon="lineicons:discord"
                     style="--theme: #E0E3FF; --theme-dark: #5865F2;">
          Sign in via Discord
        </ThemeButton>
        <ThemeButton link="/auth/twitch"
                     left-icon="lineicons:twitch"
                     style="--theme: #ffffff; --theme-dark: #9146FF;">
          Sign in via Twitch
        </ThemeButton>
      </div>
    </template>

    <template v-else>
      <h2>Signed in as {{ user?.displayName }}</h2>
      <div class="flex flex-col items-center gap-2">
        <p class="italic">Click below to sign out.</p>
        <p class="italic">You will be automatically logged out after 30 days.</p>
        <ThemeButton v-if="user?.discordId"
                     @click="signOut"
                     left-icon="lineicons:discord"
                     style="--theme: #E0E3FF; --theme-dark: #5865F2;">
          ID: {{ user?.discordId }}
        </ThemeButton>
        <ThemeButton v-else
                     link="/auth/discord"
                     left-icon="lineicons:discord"
                     style="--theme: #E0E3FF; --theme-dark: #5865F2;">
          Link Discord
        </ThemeButton>

        <ThemeButton v-if="user?.twitchLogin"
                     @click="signOut"
                     left-icon="lineicons:twitch"
                     style="--theme: #ffffff; --theme-dark: #9146FF;">
          ID: {{ user?.twitchId }}
        </ThemeButton>
        <ThemeButton v-else
                     link="/auth/twitch"
                     left-icon="lineicons:twitch"
                     style="--theme: #ffffff; --theme-dark: #9146FF;">
          Link Twitch
        </ThemeButton>
      </div>
    </template>
  </section>
</template>
