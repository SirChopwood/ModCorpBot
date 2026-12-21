<script setup lang="ts">
import ModuleSettingsForm from '~/components/modals/ModuleSettingsForm.vue';

definePageMeta({ middleware: 'auth' });

const route = useRoute();
const guildId = route.params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}`);

const checked = (e: Event) => (e.target as HTMLInputElement).checked;
const selected = (e: Event) => (e.target as HTMLSelectElement).value;

// Disables the controls while a change is saving, so double clicks cannot send it twice.
const { message, busy, run, saved } = useAction(refresh);

const putModule = (name: string, body: Record<string, unknown>) =>
  $fetch(`/api/admin/guilds/${guildId}/modules/${name}`, { method: 'PUT', body });

const setEnabled = (name: string, enabled: boolean) => run(
  () => putModule(name, { enabled }),
  `${name} turned ${enabled ? 'on' : 'off'}.`,
);

const setPack = (pack: string) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/text-pack`, { method: 'PUT', body: { pack: pack || null } }),
  'Text pack updated.',
);

const pageTitle = () => `${data.value?.guild.name ?? 'Server'} - ModCorp Server Settings`;
useSeoMeta({ title: pageTitle, ogTitle: pageTitle });
</script>

<template>
  <section>
    <teleport v-if="data" to="#nav-sub" defer>
      <NuxtLink v-if="data.can.permissions" :to="`/admin/${guildId}/permissions`">Permissions</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/teams`">Teams</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/profiles`">Achievements and items</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/raids`">Raids</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/overlays`">Overlay links</NuxtLink>
    </teleport>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.guild.name }} - Server Settings</h1>
      <div class="page-centered">
        <p v-if="message" role="status">{{ message }}</p>

        <h2>Text pack</h2>
        <label for="text-pack">Active pack: </label>
        <select
          id="text-pack"
          :value="data.guild.textPack ?? ''"
          :disabled="!data.can.locale || busy"
          @change="setPack(selected($event))"
        >
          <option value="">Default text</option>
          <option v-for="p in data.textPacks" :key="p" :value="p">{{ p }}</option>
        </select>

        <h2>Modules</h2>
        <div class="flex flex-col justify-center my-4 w-full h-full min-h-42 bg-neutral-900">
        <article v-for="m in data.modules" :key="m.name" class="relative flex flex-col gap-2 bg-neutral-900 border-neutral-700 border p-2">
          <div><h3 class="capitalize inline">{{ m.name }}</h3> <span class="inline text-neutral-500 italic">{{ m.description }}</span></div>

          <label v-if="m.name !== 'core'" class="md:absolute top-0 right-0 md:px-4 py-1">
            <input
                type="checkbox"
                :checked="m.enabled"
                :disabled="!data.can.modules || busy"
                @change="setEnabled(m.name, checked($event))"
            >
            {{m.enabled ? 'Enabled' : 'Disabled'}}
          </label>

          <p v-if="m.failed" role="alert">Failed to load: {{ m.failed }}</p>
          <div v-if="m.dependencies.length" class="capitalize">
            <h4>Dependencies</h4>
            <ul>
              <li v-for="dependency of m.dependencies" :key="dependency">{{dependency}}</li>
            </ul>
          </div>

          <ModuleSettingsForm
              :name="m.name"
              :defaults="m.defaults"
              :settings="m.settings"
              :locked="!data.can.modules"
              :save="(settings) => putModule(m.name, { settings })"
              @saved="saved(`${m.name} settings saved.`)"
          />
        </article>
        </div>
      </div>
    </template>
  </section>
</template>
