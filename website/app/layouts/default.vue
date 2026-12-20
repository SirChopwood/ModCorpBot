<script setup lang="ts">
const { loggedIn, user, clear } = useUserSession();

async function signOut() {
  await clear();
  await navigateTo('/');
}

// The layout stays mounted between pages, so the server id has to follow the route.
const route = useRoute();
const guildId = computed(() => route.params.guild as string | undefined);

const { data, execute, clear: clearGuild } = await useFetch(() => `/api/admin/guilds/${guildId.value}`, {
  immediate: !!guildId.value,
  watch: false,
});

watch(guildId, (id) => {
  if (id) {
    execute();
  } else {
    clearGuild();
  }
});
</script>

<template>
  <header class="w-full flex flex-col bg-neutral-700 stripes text-base sm:text-xl border-b border-b-primary">
    <nav class="flex flex-col sm:flex-row items-center md:px-4 pb-1 flex-nowrap sm:h-12 border-b-2 border-b-neutral-950">
      <div id="nav-main" class="flex items-center px-4 py-2 gap-8 justify-between w-full sm:w-fit sm:text-nowrap">
        <NuxtLink to="/" class="btn-text">Home</NuxtLink>
        <NuxtLink to="/admin" v-if="loggedIn" class="btn-text">Servers</NuxtLink>
        <NuxtLink to="/groups" v-if="loggedIn" class="btn-text">User Groups</NuxtLink>
      </div>
      <div id="nav-account" class="flex items-center px-4 py-2 gap-8 ml-auto justify-between w-full sm:w-fit sm:text-nowrap">
        <NuxtLink v-if="loggedIn" :to="'/profile/' + user?.id" class="flex gap-2 items-center">
            <img :src="user?.avatar ?? undefined" class="size-6 sm:size-8">
            {{ user?.displayName }}
        </NuxtLink>
        <button v-if="loggedIn" type="button" @click="signOut" class="btn-text">Sign out</button>
        <NuxtLink v-else to="/" class="btn-text">Sign In</NuxtLink>
      </div>
    </nav>
    <nav :class="guildId ? 'flex' : 'hidden has-[#nav-sub:not(:empty)]:flex'" class="flex-col md:flex-row items-center md:px-4 py-2 md:h-8 gap-2 flex-wrap sm:flex-nowrap bg-neutral-900 text-base">
      <NuxtLink v-if="guildId" :to="`/admin/${guildId}`" class="mx-4 font-bold !text-primary">{{ data?.guild.name ?? 'Server' }}</NuxtLink>
      <div id="nav-sub" class="md:ml-auto flex items-center px-4 gap-8 justify-between w-full sm:w-fit empty:hidden sm:text-nowrap overflow-x-auto text-center">
      </div>
    </nav>
  </header>

  <main class="p-4 relative">
    <slot />
  </main>
</template>

<style scoped>

</style>