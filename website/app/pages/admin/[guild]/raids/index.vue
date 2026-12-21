<script setup lang="ts">
/** The server's raids: create, start, cancel, export and import them, and see recent runs. */
import ThemeButton from '~/components/generic/ThemeButton.vue';
import FormModal from '~/components/modals/templates/FormModal.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/raids`);
const { message, busy, run } = useAction(refresh);

type RaidRun = NonNullable<typeof data.value>['runs'][number];

/** Where a raid's editor lives. */
const editorPath = (raidId: number) => `/admin/${guildId}/raids/${raidId}`;

// ───── Creating ─────

const newName = ref('');

/** A tiny starter raid, so the editor opens on something that already saves. */
function starterRaid(name: string) {
  return {
    name,
    description: '',
    data: {
      intro: 'A dark tower rises from the mist. Gather your party.',
      ending: 'The tower falls silent. Well fought, adventurers.',
      encounters: [{
        title: 'The Gate',
        intro: 'A stone golem blocks the gate.',
        ending: 'The golem crumbles.',
        boss: 'hp',
        bossLabel: 'Stone Golem',
        rounds: [{
          name: 'Round 1',
          opening: 'The golem raises its fists. What do you do?',
          preResult: 'The dust settles…',
          postResult: 'The golem staggers.',
          options: [
            {
              label: 'Strike its legs',
              emoji: '⚔️',
              kind: 'check',
              characteristic: 'strength',
              difficulty: 12,
              selection: 'You ready your weapon.',
              pass: 'A crack runs up its leg!',
              fail: 'Your blow glances off.',
            },
            {
              label: 'Look for a weak spot',
              emoji: '🔍',
              kind: 'check',
              characteristic: 'perception',
              difficulty: 10,
              selection: 'You study the golem.',
              pass: 'You spot a glowing rune.',
              fail: 'Nothing stands out.',
            },
          ],
        }],
      }],
    },
  };
}

const create = () => run(async () => {
  const raid = await $fetch(`/api/admin/guilds/${guildId}/raids`, {
    method: 'POST',
    body: starterRaid(newName.value),
  });

  await navigateTo(editorPath(raid!.id));
});

// ───── Running ─────

/** Asks the bot to do something with raids. */
const sendToBot = (type: string, payload: Record<string, unknown>) => $fetch(
  `/api/admin/guilds/${guildId}/actions`,
  { method: 'POST', body: { type, payload } },
);

const start = (contentId: number) => run(
  () => sendToBot('raids.start', { contentId }),
  'Sent to the bot. The raid starts in Discord within a few seconds.',
);

function cancel(raidId: number) {
  // Asked before run(), so saying no does not show the success message.
  const sure = confirm('Cancel this raid? Nobody earns points from it.');
  if (!sure) return;

  run(
    () => sendToBot('raids.cancel', { raidId }),
    'Sent to the bot. The raid is cancelled within a few seconds.',
  );
}

// ───── Import and export ─────

/** Reads a chosen file into the popup's text box, so it can be checked before importing. */
async function onImportFile(e: Event, draft: { text: string }) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) draft.text = await file.text();
}

async function importRaid({ text }: { text: string }) {
  const body = parseRaidFile(text);
  const raid = await $fetch(`/api/admin/guilds/${guildId}/raids`, { method: 'POST', body });

  await navigateTo(editorPath(raid!.id));
}

const exportRaid = (id: number) => run(async () => {
  const raid = await $fetch(`/api/admin/raids/${id}`);
  downloadRaid(raid);
});

// ───── Showing runs ─────

/** The name of the raid a run played, from the list above. */
function raidName(contentId: number | null) {
  const raid = data.value?.raids.find((r) => r.id === contentId);
  return raid?.name ?? 'Deleted raid';
}

/** How many checks a finished run's players passed in total, or null if it has no results. */
function totalPasses(raidRun: RaidRun) {
  if (!raidRun.results) return null;

  const results = raidRun.results as { totalPasses?: number };
  return results.totalPasses ?? 0;
}

function when(at: string | Date | null) {
  return at ? new Date(at).toLocaleString() : '';
}

useSeoMeta({
  title: 'Raids - ModCorp',
  ogTitle: 'Raids - ModCorp',
});
</script>

<template>
  <section>
    <teleport to="#nav-sub" defer>
      <NuxtLink :to="`/admin/${guildId}/raid-classes`">Classes</NuxtLink>
    </teleport>

    <h1>Raids</h1>
    <div class="page-centered">

      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <template v-if="data">
        <p>Players pick a class when a raid starts.</p>

        <p v-if="!data.hasCompetition">
          Raids are played as a team event, so start a competition before running one.
        </p>

        <!-- ───── Raids ───── -->
        <h2>Your raids</h2>

        <p v-if="!data.raids.length">No raids yet.</p>

        <div v-else class="overflow-x-auto my-2">
        <table class="w-full">
          <thead>
            <tr>
              <th>Raid</th>
              <th>Last edited</th>
              <th class="text-end"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>

          <tbody>
            <tr v-for="r in data.raids" :key="r.id">
              <td>
                <strong>{{ r.name }}</strong>
                <small v-if="r.description"><br>{{ r.description }}</small>
              </td>

              <td>{{ when(r.updatedAt) }}</td>

              <td>
                <div class="flex justify-end gap-2">
                  <ThemeButton class="btn-positive" left-icon="material-symbols:play-arrow" :disabled="busy || !data.hasCompetition" @click="start(r.id)">
                    Start in Discord
                  </ThemeButton>
                  <ThemeButton left-icon="material-symbols:edit" @click="openLink(editorPath(r.id))">Edit</ThemeButton>
                  <ThemeButton class="btn-utility" left-icon="material-symbols:download" :disabled="busy" @click="exportRaid(r.id)">Export</ThemeButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        </div>

        <div class="flex flex-wrap items-end gap-2 my-2">
          <form class="flex flex-wrap items-end gap-2" @submit.prevent="create">
            <label class="field">New raid <input v-model="newName" required maxlength="80" placeholder="Name"></label>
            <ThemeButton type="submit" class="btn-positive" left-icon="material-symbols:add" :disabled="busy">Create</ThemeButton>
          </form>


        <!-- ───── Import ───── -->
        <FormModal
          v-slot="{ draft }"
          button="Import a raid"
          button-class="btn-utility"
          button-icon="material-symbols:upload"
          title="Import a raid"
          submit-label="Import"
          :values="{ text: '' }"
          :save="importRaid"
        >
          <p>A <code>.raid.json</code> file from Export. It is added as a new raid.</p>

          <label class="field">
            Raid file
            <input type="file" accept=".json,application/json" class="max-w-full" @change="onImportFile($event, draft)">
          </label>
          <label class="field">Or paste it <textarea v-model="draft.text" rows="6" required /></label>
        </FormModal>
        </div>

        <OverlayMessage :guild-id="guildId" />

        <!-- ───── Recent runs ───── -->
        <h2>Recent runs</h2>

        <p v-if="!data.runs.length">No raids have been run yet.</p>

        <ul v-else>
          <li v-for="raidRun in data.runs" :key="raidRun.id">
            {{ raidName(raidRun.contentId) }}: {{ raidRun.status }}, {{ when(raidRun.createdAt) }}

            <template v-if="totalPasses(raidRun) !== null">
              · {{ totalPasses(raidRun) }} successful actions
            </template>

            <ThemeButton v-if="raidRun.status === 'running'" class="btn-negative mt-1" left-icon="material-symbols:cancel" :disabled="busy" @click="cancel(raidRun.id)">
              Cancel raid
            </ThemeButton>
          </li>
        </ul>
      </template>
    </div>
  </section>
</template>
