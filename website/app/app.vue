<script setup lang="ts">
const { loggedIn, user, clear } = useUserSession();
const route = useRoute();

/** Overlays render without the site header. */
const bare = computed(() => route.path.startsWith('/overlay/'));

async function signOut() {
  await clear();
  await navigateTo('/');
}
</script>

<template>
  <NuxtPage v-if="bare" />

  <div v-else>
    <header>
      <nav>
        <NuxtLink to="/">Home</NuxtLink>
        <template v-if="loggedIn">
          · <NuxtLink to="/admin">Admin</NuxtLink>
          · <NuxtLink to="/groups">Groups</NuxtLink>
          · <span>{{ user?.displayName }}</span>
          · <button type="button" @click="signOut">Sign out</button>
        </template>
      </nav>
    </header>

    <main>
      <NuxtPage />
    </main>
  </div>
</template>
