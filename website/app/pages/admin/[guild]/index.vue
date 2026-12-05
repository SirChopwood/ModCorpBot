<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
const route = useRoute();
const guildId = route.params.guild as string;
const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}`);
const message = ref('');

async function run(action: () => Promise<unknown>, done: string) {
  message.value = '';
  try {
    await action();
    message.value = done;
    await refresh();
  } catch (e) {
    const err = e as { data?: { message?: string }; message: string };
    message.value = err.data?.message ?? err.message;
  }
}

const setEnabled = (name: string, enabled: boolean) =>
  run(() => $fetch(`/api/admin/guilds/${guildId}/modules/${name}`, { method: 'PUT', body: { enabled } }), `${name} turned ${enabled ? 'on' : 'off'}.`);

const saveSettings = (name: string, settings: Record<string, unknown>) =>
  run(() => $fetch(`/api/admin/guilds/${guildId}/modules/${name}`, { method: 'PUT', body: { settings } }), `${name} settings saved.`);

const setPack = (pack: string) =>
  run(() => $fetch(`/api/admin/guilds/${guildId}/text-pack`, { method: 'PUT', body: { pack: pack || null } }), 'Text pack updated.');
</script>

<template>
  <section>
    <p><NuxtLink to="/admin">← All servers</NuxtLink></p>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.guild.name }}</h1>
      <p v-if="data.can.permissions"><NuxtLink :to="`/admin/${guildId}/permissions`">Permissions</NuxtLink></p>
      <p v-if="message" role="status">{{ message }}</p>

      <h2>Text pack</h2>
      <label for="text-pack">Active pack</label>
      <select id="text-pack" :value="data.guild.textPack ?? ''" :disabled="!data.can.locale" @change="setPack(($event.target as HTMLSelectElement).value)">
        <option value="">Default text</option>
        <option v-for="p in data.textPacks" :key="p" :value="p">{{ p }}</option>
      </select>

      <h2>Modules</h2>
      <article v-for="m in data.modules" :key="m.name">
        <h3>{{ m.name }}</h3>
        <p>{{ m.description }}</p>
        <p v-if="m.failed" role="alert">Failed to load: {{ m.failed }}</p>
        <p v-if="m.dependencies.length">Needs: {{ m.dependencies.join(', ') }}</p>
        <label v-if="m.name !== 'core'">
          <input
            type="checkbox"
            :checked="m.enabled"
            :disabled="!data.can.modules"
            @change="setEnabled(m.name, ($event.target as HTMLInputElement).checked)"
          >
          On in this server
        </label>
        <details>
          <summary>Settings</summary>
          <ModuleSettingsForm :defaults="m.defaults" :settings="m.settings" :disabled="!data.can.modules" @save="saveSettings(m.name, $event)" />
        </details>
      </article>
    </template>
  </section>
</template>
