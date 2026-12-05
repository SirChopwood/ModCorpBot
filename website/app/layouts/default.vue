<script setup lang="ts">
const { loggedIn, user, clear } = useUserSession();

async function signOut() {
  await clear();
  await navigateTo('/');
}
</script>

<template>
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
    <slot />
  </main>
</template>

<style scoped>

</style>