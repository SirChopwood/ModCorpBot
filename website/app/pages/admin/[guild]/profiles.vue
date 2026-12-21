<script setup lang="ts">
import RewardImport from '~/components/modals/RewardImport.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

useSeoMeta({
  title: 'Achievements and items - ModCorp',
  ogTitle: 'Achievements and items - ModCorp',
});
</script>

<template>
  <section>
    <h1>Achievements and items</h1>
    <div class="page-centered">
      <p>These follow a person across every server. Grant them in Discord with /profile grant, or to many people with the import below.</p>

      <h2>Achievements</h2>
      <CollectableEditor kind="achievements" :guild-id="guildId" />

      <h2>Items</h2>
      <CollectableEditor kind="items" :guild-id="guildId" />

      <h2>Import</h2>
      <RewardImport :guild-id="guildId" />
    </div>
  </section>
</template>
