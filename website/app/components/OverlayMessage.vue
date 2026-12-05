<script setup lang="ts">
/**
 * Puts a title and subtitle on the server's raid overlays while no raid is running,
 * for a number of seconds or until cleared.
 */
const props = defineProps<{ guildId: string }>();

const url = `/api/admin/guilds/${props.guildId}/overlay-message`;

// The path is written out in useFetch (not passed as `url`) so its response type is known.
const { data, error, refresh } = await useFetch(`/api/admin/guilds/${props.guildId}/overlay-message`);
const { message, busy, run } = useAction(refresh);

const draft = reactive({ title: '', subtitle: '', seconds: 10 });

/** The form needs a title or a subtitle (the server ignores spaces, and says so). */
const canShow = computed(() => !!(draft.title || draft.subtitle));

// ───── Actions ─────

const show = () => run(
  () => $fetch(url, { method: 'POST', body: draft }),
  'Showing on the raid overlays.',
);

const clear = () => run(
  () => $fetch(url, { method: 'DELETE' }),
  'Message cleared.',
);

// ───── Expiry ─────

/*
 * A message shown for some seconds hides itself on the overlays, but this page would keep saying
 * "Showing now" until reloaded. Refresh just after it hides, so the line goes away on time.
 */
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

function refreshWhenItHides() {
  clearTimeout(expiryTimer);

  const hideAt = data.value?.message?.hideAt;
  if (!hideAt) return;

  const wait = Math.max(0, hideAt - Date.now()) + 500;
  expiryTimer = setTimeout(refresh, wait);
}

if (import.meta.client) watch(data, refreshWhenItHides, { immediate: true });

onBeforeUnmount(() => clearTimeout(expiryTimer));

function until(hideAt: number | null) {
  return hideAt ? `until ${new Date(hideAt).toLocaleTimeString()}` : 'until cleared';
}
</script>

<template>
  <section>
    <h2>On-screen message</h2>
    <p>Shows a message on your raid overlay links while no raid is running. Starting a raid replaces it.</p>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <template v-if="data">
      <p v-if="data.message">
        Showing now: <strong>{{ data.message.title }}</strong> {{ data.message.subtitle }}
        ({{ until(data.message.hideAt) }})
        <button type="button" :disabled="busy" @click="clear">Clear message</button>
      </p>

      <p v-if="data.raidRunning">A raid is running, so it has the overlay until it ends.</p>
      <p v-else-if="!data.hasCompetition">Overlays follow the active competition, so start one first.</p>

      <form v-else @submit.prevent="show">
        <label for="overlay-title">Title</label>
        <input id="overlay-title" v-model="draft.title" maxlength="100">

        <label for="overlay-subtitle">Subtitle</label>
        <input id="overlay-subtitle" v-model="draft.subtitle" maxlength="200">

        <label for="overlay-seconds">Seconds to show it (0 keeps it until cleared)</label>
        <input id="overlay-seconds" v-model.number="draft.seconds" type="number" min="0" max="86400">

        <button type="submit" :disabled="busy || !canShow">Show on overlays</button>
      </form>
    </template>
  </section>
</template>
