<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const route = useRoute();
const id = route.params.id as string;
const { user } = useUserSession();

const { data, error, refresh } = await useFetch(`/api/groups/${id}`);

type Role = 'member' | 'manager';

const add = reactive({ name: '', role: 'member' as Role });
const message = ref('');

const selected = (e: Event) => (e.target as HTMLSelectElement).value;
const isMe = (userId: string) => userId === user.value?.id;

async function call(action: () => Promise<unknown>) {
  message.value = '';

  try {
    await action();
    await refresh();
  } catch (e) {
    const err = e as { data?: { message?: string }; message: string };
    message.value = err.data?.message ?? err.message;
  }
}

// ───── Members ─────

const addMember = () => call(async () => {
  await $fetch(`/api/groups/${id}/members`, { method: 'POST', body: add });
  add.name = '';
});

const setRole = (userId: string, role: Role) => call(
  () => $fetch(`/api/groups/${id}/members`, { method: 'POST', body: { userId, role } }),
);

const remove = (userId: string) => call(
  () => $fetch(`/api/groups/${id}/members/${userId}`, { method: 'DELETE' }),
);

// ───── Group ─────

const setMode = (mode: string) => call(
  () => $fetch(`/api/groups/${id}`, { method: 'PATCH', body: { mode } }),
);
</script>

<template>
  <section>
    <p><NuxtLink to="/groups">← All groups</NuxtLink></p>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.group.name }}</h1>
      <p>{{ data.group.description }}</p>
      <p v-if="message" role="alert">{{ message }}</p>

      <label for="group-mode">Mode</label>
      <select
        id="group-mode"
        :value="data.group.mode"
        :disabled="!data.can.manage"
        @change="setMode(selected($event))"
      >
        <option value="managed">Managed: only managers add people</option>
        <option value="open">Open: any member adds people</option>
      </select>

      <!-- ───── Members ───── -->
      <h2>Members</h2>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Discord</th>
            <th>Twitch</th>
            <th>Role</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in data.members" :key="m.userId">
            <td>{{ m.displayName }}</td>
            <td>{{ m.discordUsername ?? '-' }}</td>
            <td>{{ m.twitchLogin ?? '-' }}</td>
            <td>
              <select v-if="data.can.manage" :value="m.role" @change="setRole(m.userId, selected($event) as Role)">
                <option value="member">member</option>
                <option value="manager">manager</option>
              </select>
              <span v-else>{{ m.role }}</span>
            </td>
            <td>
              <button v-if="data.can.manage || isMe(m.userId)" type="button" @click="remove(m.userId)">
                {{ isMe(m.userId) ? 'Leave' : 'Remove' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>

      <!-- ───── Add someone ───── -->
      <form v-if="data.can.add" @submit.prevent="addMember">
        <h2>Add someone</h2>

        <label for="add-name">Discord username or Twitch login</label>
        <input id="add-name" v-model="add.name" type="text" required>

        <select v-if="data.can.manage" v-model="add.role" aria-label="Role">
          <option value="member">member</option>
          <option value="manager">manager</option>
        </select>

        <button type="submit">Add</button>
        <p>They need to have signed in to the site once.</p>
      </form>
    </template>
  </section>
</template>
