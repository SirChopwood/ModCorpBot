<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const { data: guilds, error } = await useFetch('/api/admin/guilds');
</script>

<template>
  <section>
    <h1>Admin</h1>
    <h2>Choose a server</h2>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-else-if="!guilds?.length">You cannot manage any server the bot is in yet.</p>

    <ul v-else>
      <li v-for="g in guilds" :key="g.id">
        <img v-if="g.icon" :src="g.icon" alt="" width="24" height="24">
        <NuxtLink :to="`/admin/${g.id}`">{{ g.name }}</NuxtLink>
      </li>
    </ul>
  </section>
</template>
