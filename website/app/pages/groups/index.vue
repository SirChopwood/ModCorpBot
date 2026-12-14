<script setup lang="ts">
import {openLink} from "~/utils/buttons.ts";

definePageMeta({ middleware: 'auth' });

const { data: groups } = await useFetch('/api/groups');

const form = reactive({ name: '', description: '', mode: 'managed' as 'open' | 'managed' });
const message = ref('');

async function create() {
  message.value = '';

  try {
    const group = await $fetch('/api/groups', { method: 'POST', body: form });
    await navigateTo(`/groups/${group!.id}`);
  } catch (e) {
    const err = e as { data?: { message?: string }; message: string };
    message.value = err.data?.message ?? err.message;
  }
}
</script>

<template>
  <section>
    <h1>User groups</h1>
    <p>
      Groups are shared lists of people. Modules use them, for example RRM lets a DJ crew run each other's queues,
      and admins can grant permissions to managed groups.
    </p>

    <table>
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

    <h2>New group</h2>
    <form @submit.prevent="create">
      <label for="group-name">Name</label>
      <input id="group-name" v-model="form.name" type="text" required>

      <label for="group-desc">Description</label>
      <input id="group-desc" v-model="form.description" type="text">

      <label for="group-mode">Mode</label>
      <select id="group-mode" v-model="form.mode">
        <option value="managed">Managed: only managers add people</option>
        <option value="open">Open: any member adds people</option>
      </select>

      <button type="submit" class="btn">Create</button>
      <p v-if="message" role="alert">{{ message }}</p>
    </form>
  </section>
</template>
