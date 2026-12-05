<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/overlays`);
const { message, busy, run } = useAction(refresh);

const draft = reactive({ type: 'score', label: '', layout: 'row', minutes: '15' });

const create = () => run(
  () => $fetch(`/api/admin/guilds/${guildId}/overlays`, {
    method: 'POST',
    body: {
      type: draft.type,
      label: draft.label,
      options: { layout: draft.layout, minutes: draft.minutes },
    },
  }),
  'Link created. Add it to OBS as a Browser Source.',
);

const revoke = (id: number) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/overlays/${id}`, { method: 'DELETE' }),
  'Link revoked.',
);

async function copy(url: string) {
  await navigator.clipboard.writeText(url);
  message.value = 'Copied.';
}
</script>

<template>
  <section>
    <p><NuxtLink :to="`/admin/${guildId}`">← Server</NuxtLink></p>
    <h1>Overlay links</h1>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <template v-if="data">
      <!-- ───── New link ───── -->
      <form @submit.prevent="create">
        <label for="type">Overlay</label>
        <select id="type" v-model="draft.type">
          <option v-for="t in data.types" :key="t.name" :value="t.name">{{ t.label }}</option>
        </select>

        <template v-if="draft.type === 'score'">
          <label for="layout">Layout</label>
          <select id="layout" v-model="draft.layout">
            <option value="row">Row</option>
            <option value="column">Column</option>
          </select>
        </template>

        <template v-if="draft.type === 'graph'">
          <label for="minutes">Minutes per step</label>
          <input id="minutes" v-model="draft.minutes" type="number" min="1">
        </template>

        <label for="label">Label (for you)</label>
        <input id="label" v-model="draft.label" maxlength="80">

        <button type="submit" :disabled="busy">Create link</button>
      </form>

      <!-- ───── Existing links ───── -->
      <table>
        <thead>
          <tr>
            <th>Overlay</th>
            <th>Label</th>
            <th>Link</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in data.links" :key="l.id">
            <td>{{ l.type }}</td>
            <td>{{ l.label }}</td>
            <td>
              <template v-if="l.revoked">Revoked</template>
              <template v-else>
                <a :href="l.url" target="_blank" rel="noopener">Open</a> <button type="button" @click="copy(l.url)">Copy</button>
              </template>
            </td>
            <td><button v-if="!l.revoked" type="button" @click="revoke(l.id)">Revoke</button></td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>
