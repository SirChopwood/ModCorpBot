<script setup lang="ts">
/** OBS Browser Source. Transparent background, no site chrome, updates live. */
import type { RaidOverlay } from '~~/server/database/raid-types';

const route = useRoute();
const token = route.params.token as string;

const { data, error, refresh } = await useFetch(`/api/overlay/${token}`);

/** The raid overlay's state, from the page data or a live message. Missing means hidden. */
const asRaidOverlay = (value: unknown) => (value as RaidOverlay | null | undefined) ?? null;

const teams = ref(data.value?.teams ?? []);
const graph = ref(data.value?.graph ?? null);
const raid = ref<RaidOverlay | null>(asRaidOverlay(data.value?.raid));

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();

  teams.value = data.value?.teams ?? [];
  graph.value = data.value?.graph ?? null;
  raid.value = asRaidOverlay(data.value?.raid);
}

const isRaid = computed(() => data.value?.type === 'raid');

// Score and graph overlays follow the competition's scores; a raid overlay follows the raid.
useLiveScores(() => (isRaid.value ? null : data.value?.topic), teams, graph, resync);

useLive(
  () => (isRaid.value ? data.value?.topic : null),
  (msg) => {
    if (msg.type === 'raid') raid.value = asRaidOverlay(msg.overlay);
  },
  resync,
);

// ───── Raid overlay ─────

/** The current time, ticking, for the timer and for hiding things on time. */
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  now.value = Date.now();
  ticker = setInterval(() => (now.value = Date.now()), 250);
});

onBeforeUnmount(() => clearInterval(ticker));

/** Whether a time (ms) has been reached. Missing or null: never. */
const reached = (at: number | null | undefined) => !!at && now.value >= at;

/**
 * The raid overlay shows while there is something to show: a running raid or an on-screen message.
 * Farewells ("Raid Ending") carry a time to hide at, so it lingers a few seconds and then fades out.
 */
const raidVisible = computed(() => !!raid.value && !reached(raid.value.hideAt));

/** "Raid Starting" shows for a few seconds; other announcements stay until replaced. */
const announcement = computed(() => {
  const message = raid.value?.message;
  if (!message?.announcement || reached(message.announcementUntil)) return '';

  return message.announcement;
});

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

      <Transition v-else-if="isRaid" name="fade">
        <RaidOverlayView
          v-if="raidVisible && raid"
          :overlay="raid"
          :now="now"
          :announcement="announcement"
        />
      </Transition>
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

/* Raid parts fade in and out rather than popping. */
.fade-enter-active, .fade-leave-active { transition: opacity 0.6s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
