<script setup lang="ts">
import {openLink} from "~/utils/buttons.ts";
import FormModal from '~/components/modals/templates/FormModal.vue';

definePageMeta({ middleware: 'auth' });

const { data: groups } = await useFetch('/api/groups');

const blank = { name: '', description: '', mode: 'managed' as 'open' | 'managed' };

async function create(draft: typeof blank) {
  const group = await $fetch('/api/groups', { method: 'POST', body: draft });
  await navigateTo(`/groups/${group!.id}`);
}
</script>

<template>
  <section>
    <h1>User groups</h1>
    <p>
      Groups are shared lists of people. Modules use them, for example RRM lets a DJ crew run each other's queues,
      and admins can grant permissions to managed groups.
    </p>

    <table class="mb-4">
      <thead>
        <tr>
          <th>Group</th>
          <th>Type</th>
          <th>Members</th>
          <th>Your Role</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="g in groups" :key="g.id">
          <td>{{ g.name }}</td>
          <td>{{ g.mode }}</td>
          <td>{{ g.members }}</td>
          <td>{{ g.myRole ?? '-' }}</td>
          <td><button type="button" @click="openLink(`/groups/${g.id}`)" class="btn">Edit</button></td>
        </tr>
        <tr v-if="!groups?.length">
          <td colspan="4">No groups yet.</td>
        </tr>
      </tbody>
    </table>

    <FormModal
      v-slot="{ draft }"
      button="New group"
      title="New group"
      submit-label="Create"
      :values="blank"
      :save="create"
    >
      <label class="field">Name <input v-model="draft.name" type="text" required></label>
      <label class="field">Description <input v-model="draft.description" type="text"></label>
      <label class="field">
        Mode
        <select v-model="draft.mode">
          <option value="managed">Managed: only managers add people</option>
          <option value="open">Open: any member adds people</option>
        </select>
      </label>
    </FormModal>
  </section>
</template>
