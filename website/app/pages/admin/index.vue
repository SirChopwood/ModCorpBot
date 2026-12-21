<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const { data: guilds, error } = await useFetch('/api/admin/guilds');

useSeoMeta({
  title: 'Servers - ModCorp',
  ogTitle: 'Servers - ModCorp',
});
</script>

<template>
  <section class="text-center flex flex-col justify-center items-center">
    <h1>Choose a server</h1>
    <div class="page-centered flex flex-col items-center">
      <p>These are servers you have been granted access to the Admin Panel for.</p>

      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-else-if="!guilds?.length">You cannot manage any server the bot is in yet.</p>

      <div v-else class="flex flex-col justify-center items-center my-4 w-1/2 min-w-96 max-w-full h-full min-h-42 bg-neutral-900">
        <NuxtLink :to="`/admin/${g.id}`" v-for="g in guilds" :key="g.id" class="flex items-center gap-2 bg-neutral-900 hover:bg-neutral-800 border-neutral-700 border p-2">
          <img v-if="g.icon" :src="g.icon" alt="" class="size-8">
          {{ g.name }}
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
