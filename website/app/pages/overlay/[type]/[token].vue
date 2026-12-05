<script setup lang="ts">
/** OBS Browser Source. Transparent background, no site chrome, updates live. */
const route = useRoute();
const token = route.params.token as string;

const { data, error, refresh } = await useFetch(`/api/overlay/${token}`);

const teams = ref(data.value?.teams ?? []);
const graph = ref(data.value?.graph ?? null);

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();
  teams.value = data.value?.teams ?? [];
  graph.value = data.value?.graph ?? null;
}

useLiveScores(() => data.value?.topic, teams, graph, resync);

useHead({ bodyAttrs: { class: 'overlay' }, title: 'Overlay' });

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

const layoutClass = computed(() => (data.value?.options.layout === 'column' ? 'column' : 'row'));

/** The large image when there is one, otherwise the small one. */
const teamImage = (t: { imageLarge?: string | null; imageSmall?: string | null }) => t.imageLarge || t.imageSmall;
</script>

<template>
  <div class="overlay-root">
    <p v-if="error">{{ error.statusMessage || error.message }}</p>

    <template v-else-if="data">
      <ol v-if="data.type === 'score'" class="scores" :class="layoutClass">
        <li v-for="t in teams" :key="t.id" :style="{ '--team': hex(t.colour) }">
          <img v-if="teamImage(t)" :src="teamImage(t)!" alt="">
          <span class="name">{{ t.name }}</span>
          <span class="points">{{ t.points }}</span>
        </li>
      </ol>

      <PointsGraph
        v-else-if="data.type === 'graph' && graph"
        :teams="teams"
        :graph="graph"
        :height="300"
        :font-size="16"
      />
    </template>
  </div>
</template>

<style>
body.overlay { background: transparent; margin: 0; }
.overlay-root { color: #fff; font: 600 20px/1.2 system-ui, sans-serif; text-shadow: 0 1px 3px rgb(0 0 0 / 0.7); --graph-surface: transparent; }
.scores { list-style: none; margin: 0; padding: 0; display: flex; gap: 12px; }
.scores.column { flex-direction: column; }
.scores li { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-left: 4px solid var(--team); background: rgb(0 0 0 / 0.45); border-radius: 4px; }
.scores img { width: 36px; height: 36px; object-fit: contain; }
.scores .points { font-variant-numeric: tabular-nums; margin-left: auto; padding-left: 8px; }
</style>
