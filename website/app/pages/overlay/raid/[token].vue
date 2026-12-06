<script setup lang="ts">
/** Raid overlay for an OBS browser source. Transparent background, updates live. */
import type { RaidOverlay } from '~~/server/database/raid-types';

const route = useRoute();
const token = route.params.token as string;

const { data, error, refresh } = await useFetch(`/api/overlay/${token}`);

/** A link made for another overlay type opened here by mistake. */
const wrongType = computed(() => !!data.value && data.value.type !== 'raid');

/** The overlay's state, from the page data or a live message. Missing means hidden. */
const asRaidOverlay = (value: unknown) => (value as RaidOverlay | null | undefined) ?? null;

const raid = ref<RaidOverlay | null>(asRaidOverlay(data.value?.raid));

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();
  raid.value = asRaidOverlay(data.value?.raid);
}

useLive(
  () => (wrongType.value ? null : data.value?.topic),
  (msg) => {
    if (msg.type === 'raid') raid.value = asRaidOverlay(msg.overlay);
  },
  resync,
);

// ───── Timing ─────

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
 * The overlay shows while there is something to show: a running raid or an on-screen message.
 * Farewells ("Raid Ending") carry a time to hide at, so they linger a few seconds and then fade out.
 */
const visible = computed(() => !!raid.value && !reached(raid.value.hideAt));

/** "Raid Starting" shows for a few seconds; other announcements stay until replaced. */
const announcement = computed(() => {
  const message = raid.value?.message;
  if (!message?.announcement || reached(message.announcementUntil)) return '';

  return message.announcement;
});

useHead({ bodyAttrs: { class: 'overlay' }, title: 'Raid Overlay' });
</script>

<template>
  <div class="overlay-root">
    <p v-if="error">{{ error.statusMessage || error.message }}</p>
    <p v-else-if="wrongType">This link is for a {{ data?.type }} overlay.</p>

    <Transition v-else name="fade">
      <RaidOverlayView
        v-if="visible && raid"
        :overlay="raid"
        :now="now"
        :announcement="announcement"
      />
    </Transition>
  </div>
</template>

<style>
body.overlay { background: transparent; margin: 0; }

.overlay-root {
  color: #fff;
  font: 600 20px/1.2 system-ui, sans-serif;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.7);
}

/* The overlay fades in and out rather than popping. */
.fade-enter-active, .fade-leave-active { transition: opacity 0.6s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
