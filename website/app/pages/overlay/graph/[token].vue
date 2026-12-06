<script setup lang="ts">
/** Points graph overlay for an OBS browser source. Transparent background, updates live. */
const route = useRoute();
const token = route.params.token as string;

const { data, error, refresh } = await useFetch(`/api/overlay/${token}`);

/** A link made for another overlay type opened here by mistake. */
const wrongType = computed(() => !!data.value && data.value.type !== 'graph');

const teams = ref(data.value?.teams ?? []);
const graph = ref(data.value?.graph ?? null);

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();

  teams.value = data.value?.teams ?? [];
  graph.value = data.value?.graph ?? null;
}

useLiveScores(() => (wrongType.value ? null : data.value?.topic), teams, graph, resync);

useHead({ bodyAttrs: { class: 'overlay' }, title: 'Graph Overlay' });
</script>

<template>
  <div class="overlay-root">
    <p v-if="error">{{ error.statusMessage || error.message }}</p>
    <p v-else-if="wrongType">This link is for a {{ data?.type }} overlay.</p>

    <PointsGraph
      v-else-if="graph"
      :teams="teams"
      :graph="graph"
      :height="300"
      :font-size="16"
    />
  </div>
</template>

<style>
body.overlay { background: transparent; margin: 0; }

.overlay-root {
  --graph-surface: transparent;
  color: #fff;
  font: 600 20px/1.2 system-ui, sans-serif;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.7);
}
</style>
