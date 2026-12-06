<script setup lang="ts">
/** Team scores overlay for an OBS browser source. Transparent background, updates live. */
import TeamScores from "~/components/overlays/TeamScores.vue";

const route = useRoute();
const token = route.params.token as string;

const { data, error, refresh } = await useFetch(`/api/overlay/${token}`);

/** A link made for another overlay type opened here by mistake. */
const wrongType = computed(() => !!data.value && data.value.type !== 'score');

const teams = ref(data.value?.teams ?? []);

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();

  teams.value = data.value?.teams ?? [];
}

useLiveScores(() => (wrongType.value ? null : data.value?.topic), teams, undefined, resync);

useHead({ bodyAttrs: { class: 'overlay' }, title: 'Score Overlay' });
</script>

<template>
  <div class="overlay-root">
    <p v-if="error">{{ error.statusMessage || error.message }}</p>
    <p v-else-if="wrongType">This link is for a {{ data?.type }} overlay.</p>
    <TeamScores v-else :teams="teams" />
  </div>
</template>

<style>
body.overlay { background: transparent; margin: 0; }
</style>
