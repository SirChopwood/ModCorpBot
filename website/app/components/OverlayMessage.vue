<script setup lang="ts">
/**
 * Puts a title and subtitle on the server's raid overlays while no raid is running,
 * for a number of seconds or until cleared.
 */
import ThemeButton from '~/components/generic/ThemeButton.vue';
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{ guildId: string }>();

const url = `/api/admin/guilds/${props.guildId}/overlay-message`;

// The path is written out in useFetch (not passed as `url`) so its response type is known.
const { data, error, refresh } = await useFetch(`/api/admin/guilds/${props.guildId}/overlay-message`);
const { message, busy, run, saved } = useAction(refresh);

/** The last message shown, so showing it again or changing a word does not mean retyping it. */
const last = ref({ title: '', subtitle: '', seconds: 10 });

// ───── Actions ─────

async function show(draft: typeof last.value) {
  await $fetch(url, { method: 'POST', body: draft });
  last.value = { ...draft };
}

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
        <ThemeButton class="btn-negative mt-1" left-icon="material-symbols:close" :disabled="busy" @click="clear">Clear message</ThemeButton>
      </p>

      <p v-if="data.raidRunning">A raid is running, so it has the overlay until it ends.</p>
      <p v-else-if="!data.hasCompetition">Overlays follow the active competition, so start one first.</p>

      <FormModal
        v-else
        v-slot="{ draft }"
        button="Show a message"
        button-class="btn-positive"
        button-icon="material-symbols:campaign"
        title="Show a message on the raid overlays"
        submit-label="Show"
        :values="last"
        :save="show"
        @saved="saved('Showing on the raid overlays.')"
      >
        <label class="field">Title <input v-model="draft.title" maxlength="100"></label>
        <label class="field">Subtitle <input v-model="draft.subtitle" maxlength="200"></label>
        <label class="field">
          Seconds to show it (0 keeps it until cleared)
          <input v-model.number="draft.seconds" type="number" min="0" max="86400">
        </label>
      </FormModal>
    </template>
  </section>
</template>
