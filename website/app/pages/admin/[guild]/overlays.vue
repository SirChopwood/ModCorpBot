<script setup lang="ts">
import {openLink} from "~/utils/buttons.ts";
import FormModal from '~/components/modals/templates/FormModal.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/overlays`);
const { message, busy, run, saved } = useAction(refresh);

const blank = { type: 'score', label: '', layout: 'row', minutes: '15' };

const create = (draft: typeof blank) => $fetch<unknown>(`/api/admin/guilds/${guildId}/overlays`, {
  method: 'POST',
  body: {
    type: draft.type,
    label: draft.label,
    options: { layout: draft.layout, minutes: draft.minutes },
  },
});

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
    <h1>Overlay links</h1>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <template v-if="data">
      <!-- ───── New link ───── -->
      <FormModal
        v-slot="{ draft }"
        button="Create link"
        title="Create an overlay link"
        submit-label="Create"
        :values="blank"
        :save="create"
        @saved="saved('Link created. Add it to OBS as a Browser Source.')"
      >
        <label class="field">
          Overlay
          <select v-model="draft.type">
            <option v-for="t in data.types" :key="t.name" :value="t.name">{{ t.label }}</option>
          </select>
        </label>

        <label v-if="draft.type === 'score'" class="field">
          Layout
          <select v-model="draft.layout">
            <option value="row">Row</option>
            <option value="column">Column</option>
          </select>
        </label>

        <label v-if="draft.type === 'graph'" class="field">
          Minutes per step <input v-model="draft.minutes" type="number" min="1">
        </label>

        <label class="field">Label (for you) <input v-model="draft.label" maxlength="80"></label>
      </FormModal>

      <!-- ───── Existing links ───── -->
      <table class="mt-4">
        <thead>
          <tr>
            <th>Overlay</th>
            <th>Label</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in data.links" :key="l.id">
            <td>{{ l.type }}</td>
            <td>{{ l.label }}</td>
            <td class="flex gap-4">
              <template v-if="l.revoked">Revoked</template>
              <template v-else>
                <button type="button" @click="openLink(l.url, true)" class="btn-positive">Open</button>
                <button type="button" @click="copy(l.url)" class="btn">Copy</button>
                <button type="button" @click="revoke(l.id)" class="btn-negative">Revoke</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>
