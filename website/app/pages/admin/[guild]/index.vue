<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const route = useRoute();
const guildId = route.params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}`);

const checked = (e: Event) => (e.target as HTMLInputElement).checked;
const selected = (e: Event) => (e.target as HTMLSelectElement).value;

// Disables the controls while a change is saving, so double clicks cannot send it twice.
const { message, busy, run } = useAction(refresh);

// ───── Modules ─────

const putModule = (name: string, body: Record<string, unknown>) =>
  $fetch(`/api/admin/guilds/${guildId}/modules/${name}`, { method: 'PUT', body });

const setEnabled = (name: string, enabled: boolean) => run(
  () => putModule(name, { enabled }),
  `${name} turned ${enabled ? 'on' : 'off'}.`,
);

const saveSettings = (name: string, settings: Record<string, unknown>) => run(
  () => putModule(name, { settings }),
  `${name} settings saved.`,
);

// ───── Text pack ─────

const setPack = (pack: string) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/text-pack`, { method: 'PUT', body: { pack: pack || null } }),
  'Text pack updated.',
);
</script>

<template>
  <section>
    <p><NuxtLink to="/admin">← All servers</NuxtLink></p>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.guild.name }}</h1>
      <p>
        <NuxtLink v-if="data.can.permissions" :to="`/admin/${guildId}/permissions`">Permissions</NuxtLink>
        · <NuxtLink :to="`/admin/${guildId}/teams`">Teams</NuxtLink>
        · <NuxtLink :to="`/admin/${guildId}/profiles`">Achievements and items</NuxtLink>
        · <NuxtLink :to="`/admin/${guildId}/raids`">Raids</NuxtLink>
        · <NuxtLink :to="`/admin/${guildId}/overlays`">Overlay links</NuxtLink>
      </p>
      <p v-if="message" role="status">{{ message }}</p>

      <!-- ───── Text pack ───── -->
      <h2>Text pack</h2>
      <label for="text-pack">Active pack</label>
      <select
        id="text-pack"
        :value="data.guild.textPack ?? ''"
        :disabled="!data.can.locale || busy"
        @change="setPack(selected($event))"
      >
        <option value="">Default text</option>
        <option v-for="p in data.textPacks" :key="p" :value="p">{{ p }}</option>
      </select>

      <!-- ───── Modules ───── -->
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
            :disabled="!data.can.modules || busy"
            @change="setEnabled(m.name, checked($event))"
          >
          On in this server
        </label>

        <details>
          <summary>Settings</summary>
          <ModuleSettingsForm
            :defaults="m.defaults"
            :settings="m.settings"
            :disabled="!data.can.modules || busy"
            @save="saveSettings(m.name, $event)"
          />
        </details>
      </article>
    </template>
  </section>
</template>
