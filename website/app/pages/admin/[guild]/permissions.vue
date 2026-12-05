<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const route = useRoute();
const guildId = route.params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/permissions`);

type TargetType = 'role' | 'user' | 'group' | 'twitch_role';

const form = reactive({ key: '', targetType: 'role' as TargetType, targetId: '' });
const message = ref('');

/** A rule's target as a readable name, falling back to its raw id. */
function targetName(type: string, id: string) {
  if (type === 'role') return data.value?.roles.find((r) => r.id === id)?.name ?? id;
  if (type === 'group') return data.value?.groups.find((g) => g.id === id)?.name ?? id;
  return id;
}

/** Only managed groups can be given permissions; open ones are listed but disabled. */
function groupLabel(g: { name: string; mode: string }) {
  return g.mode !== 'managed' ? `${g.name} (open)` : g.name;
}

function clearTarget() {
  form.targetId = '';
}

async function grant() {
  message.value = '';

  try {
    await $fetch(`/api/admin/guilds/${guildId}/permissions`, { method: 'POST', body: form });
    form.key = '';
    form.targetId = '';
    await refresh();
  } catch (e) {
    const err = e as { data?: { message?: string }; message: string };
    message.value = err.data?.message ?? err.message;
  }
}

async function revoke(id: number) {
  message.value = '';

  try {
    await $fetch(`/api/admin/guilds/${guildId}/permissions/${id}`, { method: 'DELETE' });
    await refresh();
  } catch (e) {
    const err = e as { data?: { message?: string }; message: string };
    message.value = err.data?.message ?? err.message;
  }
}
</script>

<template>
  <section>
    <p><NuxtLink :to="`/admin/${guildId}`">← Server</NuxtLink></p>
    <h1>Permissions</h1>
    <p>
      Keys look like <code>teams.manage</code>. <code>teams.*</code> covers a whole module, <code>*</code> covers everything.
      Server administrators always have every permission.
    </p>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <!-- ───── Rules ───── -->
      <table>
        <thead>
          <tr>
            <th>Key</th>
            <th>Who</th>
            <th>Type</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in data.rules" :key="r.id">
            <td><code>{{ r.key }}</code></td>
            <td>{{ targetName(r.targetType, r.targetId) }}</td>
            <td>{{ r.targetType }}</td>
            <td><button type="button" @click="revoke(r.id)">Remove</button></td>
          </tr>
          <tr v-if="!data.rules.length">
            <td colspan="4">No rules yet.</td>
          </tr>
        </tbody>
      </table>

      <!-- ───── Grant ───── -->
      <h2>Grant a permission</h2>
      <form @submit.prevent="grant">
        <label for="perm-key">Key</label>
        <input id="perm-key" v-model="form.key" type="text" placeholder="teams.manage" required>

        <label for="perm-type">To</label>
        <select id="perm-type" v-model="form.targetType" @change="clearTarget">
          <option value="role">Discord role</option>
          <option value="user">Discord user ID</option>
          <option value="group">User group</option>
          <option value="twitch_role">Twitch role</option>
        </select>

        <select v-if="form.targetType === 'role'" v-model="form.targetId" aria-label="Role" required>
          <option value="" disabled>Choose a role</option>
          <option v-for="r in data.roles" :key="r.id" :value="r.id">{{ r.name }}</option>
        </select>

        <select v-else-if="form.targetType === 'group'" v-model="form.targetId" aria-label="Group" required>
          <option value="" disabled>Choose a managed group</option>
          <option v-for="g in data.groups" :key="g.id" :value="g.id" :disabled="g.mode !== 'managed'">{{ groupLabel(g) }}</option>
        </select>

        <select v-else-if="form.targetType === 'twitch_role'" v-model="form.targetId" aria-label="Twitch role" required>
          <option value="" disabled>Choose a Twitch role</option>
          <option value="broadcaster">Broadcaster</option>
          <option value="moderator">Moderator</option>
          <option value="vip">VIP</option>
          <option value="subscriber">Subscriber</option>
        </select>

        <input
          v-else
          v-model="form.targetId"
          type="text"
          aria-label="Discord user ID"
          placeholder="123456789012345678"
          required
        >

        <button type="submit">Grant</button>
        <p v-if="message" role="alert">{{ message }}</p>
      </form>
    </template>
  </section>
</template>
