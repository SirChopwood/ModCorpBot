<script setup lang="ts">
const { loggedIn, user, clear } = useUserSession();

async function signOut() {
  await clear();
  await navigateTo('/');
}

const route = useRoute();
const guildId = route.params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}`);
</script>

<template>
  <header class="w-full flex flex-col bg-neutral-700 stripes text-xl border-b border-b-primary">
    <nav class="flex items-center px-4 gap-8 flex-wrap sm:flex-nowrap">
      <div id="nav-main" class="flex items-center px-4 gap-8 justify-between w-full sm:w-fit sm:text-nowrap">
        <NuxtLink to="/" class="btn-text">Home</NuxtLink>
        <NuxtLink to="/admin" v-if="loggedIn" class="btn-text">Servers</NuxtLink>
        <NuxtLink to="/groups" v-if="loggedIn" class="btn-text">User Groups</NuxtLink>
      </div>
      <div id="nav-account" class="flex items-center px-4 gap-8 ml-auto justify-between w-full sm:w-fit sm:text-nowrap">
        <div v-if="loggedIn" class="flex gap-2">
            <img :src="user?.avatar" class="size-8">
            {{ user?.displayName }}
        </div>
        <button v-if="loggedIn" type="button" @click="signOut" class="btn-text">Sign out</button>
      </div>
    </nav>
    <nav v-if="data" class="flex items-center px-4 py-2 gap-8 flex-wrap sm:flex-nowrap bg-neutral-900 text-base">
      <NuxtLink :to="`/admin/${guildId}`" class="mx-4">{{ data.guild.name }}</NuxtLink>
      <div id="nav-sub" class="ml-auto flex items-center px-4 gap-8 justify-between w-full sm:w-fit empty:hidden sm:text-nowrap">
      </div>
    </nav>
  </header>

  <main class="p-4 relative">
    <slot />
  </main>
</template>

<style scoped>

</style>