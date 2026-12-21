<script setup lang="ts">
import ThemeButton from '~/components/generic/ThemeButton.vue';
import FormModal from '~/components/modals/templates/FormModal.vue';

definePageMeta({ middleware: 'auth' });

const route = useRoute();
const guildId = route.params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/permissions`);

type TargetType = 'role' | 'user' | 'group' | 'twitch_role';

const blank = { key: '', targetType: 'role' as TargetType, targetId: '' };
const { message, busy, run, saved } = useAction(refresh);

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

const grant = (rule: typeof blank) => $fetch<unknown>(`/api/admin/guilds/${guildId}/permissions`, { method: 'POST', body: rule });

const revoke = (id: number) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/permissions/${id}`, { method: 'DELETE' }),
  'Removed.',
);

useSeoMeta({
  title: 'Permissions - ModCorp',
  ogTitle: 'Permissions - ModCorp',
});
</script>

<template>
  <section>
    <h1>Permissions</h1>
    <div class="page-centered">
      <p>
        Keys look like <code>teams.manage</code>. <code>teams.*</code> covers a whole module, <code>*</code> covers everything.
        Server administrators always have every permission.
      </p>

      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <template v-if="data">
        <!-- ───── Rules ───── -->
        <div class="overflow-x-auto mb-4">
        <table class="w-full">
          <thead>
            <tr>
              <th>Key</th>
              <th>Who</th>
              <th>Type</th>
              <th class="text-end"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data.rules" :key="r.id">
              <td><code>{{ r.key }}</code></td>
              <td>{{ targetName(r.targetType, r.targetId) }}</td>
              <td>{{ r.targetType }}</td>
              <td>
                <div class="flex justify-end">
                  <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="revoke(r.id)">Remove</ThemeButton>
                </div>
              </td>
            </tr>
            <tr v-if="!data.rules.length">
              <td colspan="4">No rules yet.</td>
            </tr>
          </tbody>
        </table>
        </div>

        <!-- ───── Grant ───── -->
        <FormModal
          v-slot="{ draft }"
          button="Grant a permission"
          button-class="btn-positive"
          button-icon="material-symbols:key"
          title="Grant a permission"
          submit-label="Grant"
          :values="blank"
          :save="grant"
          @saved="saved('Granted.')"
        >
          <label class="field">Key <input v-model="draft.key" type="text" placeholder="teams.manage" required></label>

          <label class="field">
            To
            <select v-model="draft.targetType" @change="draft.targetId = ''">
              <option value="role">Discord role</option>
              <option value="user">Discord user ID</option>
              <option value="group">User group</option>
              <option value="twitch_role">Twitch role</option>
            </select>
          </label>

          <select v-if="draft.targetType === 'role'" v-model="draft.targetId" aria-label="Role" required>
            <option value="" disabled>Choose a role</option>
            <option v-for="r in data.roles" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>

          <select v-else-if="draft.targetType === 'group'" v-model="draft.targetId" aria-label="Group" required>
            <option value="" disabled>Choose a managed group</option>
            <option v-for="g in data.groups" :key="g.id" :value="g.id" :disabled="g.mode !== 'managed'">{{ groupLabel(g) }}</option>
          </select>

          <select v-else-if="draft.targetType === 'twitch_role'" v-model="draft.targetId" aria-label="Twitch role" required>
            <option value="" disabled>Choose a Twitch role</option>
            <option value="broadcaster">Broadcaster</option>
            <option value="moderator">Moderator</option>
            <option value="vip">VIP</option>
            <option value="subscriber">Subscriber</option>
          </select>

          <input
            v-else
            v-model="draft.targetId"
            type="text"
            aria-label="Discord user ID"
            placeholder="123456789012345678"
            required
          >
        </FormModal>
      </template>
    </div>
  </section>
</template>
