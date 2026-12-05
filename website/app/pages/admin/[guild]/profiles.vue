<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;
</script>

<template>
  <section>
    <p><NuxtLink :to="`/admin/${guildId}`">← Server</NuxtLink></p>
    <h1>Achievements and items</h1>
    <p>These follow a person across every server. Grant them in Discord with /profile grant.</p>

    <h2>Achievements</h2>
    <CollectableEditor kind="achievements" :guild-id="guildId" />

    <h2>Items</h2>
    <CollectableEditor kind="items" :guild-id="guildId" />
  </section>
</template>
