<script setup lang="ts">
import {openLink} from "~/utils/buttons.ts";
import ThemeButton from '~/components/generic/ThemeButton.vue';
import FormModal from '~/components/modals/templates/FormModal.vue';

definePageMeta({ middleware: 'auth' });

const { data: groups } = await useFetch('/api/groups');

const blank = { name: '', description: '', mode: 'managed' as 'open' | 'managed' };

async function create(draft: typeof blank) {
  const group = await $fetch('/api/groups', { method: 'POST', body: draft });
  await navigateTo(`/groups/${group!.id}`);
}

useSeoMeta({
  title: 'User groups - ModCorp',
  ogTitle: 'User groups - ModCorp',
});
</script>

<template>
  <section>
    <h1>User groups</h1>
    <div class="page-centered">
      <p>
        Groups are shared lists of people. Modules use them, for example RRM lets a DJ crew run each other's queues,
        and admins can grant permissions to managed groups.
      </p>

      <div class="overflow-x-auto mb-4">
      <table class="w-full">
        <thead>
          <tr>
            <th>Group</th>
            <th>Type</th>
            <th>Members</th>
            <th>Your Role</th>
            <th class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="g in groups" :key="g.id">
            <td>{{ g.name }}</td>
            <td>{{ g.mode }}</td>
            <td>{{ g.members }}</td>
            <td>{{ g.myRole ?? '-' }}</td>
            <td>
              <div class="flex justify-end">
                <ThemeButton left-icon="material-symbols:edit" @click="openLink(`/groups/${g.id}`)">Edit</ThemeButton>
              </div>
            </td>
          </tr>
          <tr v-if="!groups?.length">
            <td colspan="5">No groups yet.</td>
          </tr>
        </tbody>
      </table>
      </div>

      <FormModal
        v-slot="{ draft }"
        button="New group"
        button-class="btn-positive"
        button-icon="material-symbols:group-add"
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
    </div>
  </section>
</template>
