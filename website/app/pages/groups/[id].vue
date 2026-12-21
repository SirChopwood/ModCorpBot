<script setup lang="ts">
import ThemeButton from '~/components/generic/ThemeButton.vue';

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

const pageTitle = () => `${data.value?.group.name ?? 'User group'} - ModCorp`;
useSeoMeta({ title: pageTitle, ogTitle: pageTitle });
</script>

<template>
  <section>
    <teleport to="#nav-sub" defer>
      <NuxtLink to="/groups">All groups</NuxtLink>
    </teleport>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.group.name }}</h1>
      <div class="page-centered">
        <p>{{ data.group.description }}</p>
        <p v-if="message" role="alert">{{ message }}</p>

        <div class="flex flex-wrap items-center gap-2">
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
        </div>

        <!-- ───── Members ───── -->
        <h2>Members</h2>
        <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th>Name</th>
              <th>Discord</th>
              <th>Twitch</th>
              <th>Role</th>
              <th class="text-end"><span class="sr-only">Actions</span></th>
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
                <div class="flex justify-end">
                  <ThemeButton
                    v-if="data.can.manage || isMe(m.userId)"
                    class="btn-negative"
                    :left-icon="isMe(m.userId) ? 'material-symbols:logout' : 'material-symbols:person-remove'"
                    @click="remove(m.userId)"
                  >
                    {{ isMe(m.userId) ? 'Leave' : 'Remove' }}
                  </ThemeButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        </div>

        <!-- ───── Add someone ───── -->
        <form v-if="data.can.add" @submit.prevent="addMember">
          <h2>Add someone</h2>

          <div class="flex flex-wrap items-end gap-2">
            <label class="field">Discord username or Twitch login <input v-model="add.name" type="text" required></label>

            <select v-if="data.can.manage" v-model="add.role" aria-label="Role">
              <option value="member">member</option>
              <option value="manager">manager</option>
            </select>

            <ThemeButton type="submit" class="btn-positive" left-icon="material-symbols:person-add">Add</ThemeButton>
          </div>
          <p>They need to have signed in to the site once.</p>
        </form>
      </div>
    </template>
  </section>
</template>
