<script setup lang="ts">
/**
 * The raid editor: the raid's intro and ending, its encounters, each encounter's rounds, and each
 * round's options, plus timings and scoring. The whole raid is saved in one go.
 */
import { CHECK_CHARACTERISTICS } from '~~/server/database/raid-types';
import ThemeButton from '~/components/generic/ThemeButton.vue';
import type { RaidEncounter, RaidOption, RaidRound } from '~~/server/database/raid-types';

definePageMeta({ middleware: 'auth' });

const route = useRoute();
const guildId = route.params.guild as string;
const raidId = route.params.raidId as string;

const { data: saved, error } = await useFetch(`/api/admin/raids/${raidId}`);
const { message, busy, run } = useAction();

/** A deep copy to edit, so nothing changes on the server until Save. */
const raid = ref(saved.value ? structuredClone(toRaw(saved.value)) : null);

const pageTitle = () => `${raid.value ? `Edit ${raid.value.name}` : 'Raid'} - ModCorp`;
useSeoMeta({ title: pageTitle, ogTitle: pageTitle });

/** Discord select menus allow 25 options. */
const MAX_OPTIONS = 25;

// ───── Stable keys ─────

/*
 * Encounters, rounds and options have no ids. Keying them by index would make Vue reuse the
 * wrong DOM after a move or remove (an open or closed <details>, a half-typed field), so each
 * object gets a key of its own the first time it is drawn. Moving keeps the object, and so its key;
 * a duplicate is a new object, and so gets a new key.
 */
const keys = new WeakMap<object, number>();
let nextKey = 0;

function keyOf(item: object) {
  const raw = toRaw(item);

  let key = keys.get(raw);
  if (key === undefined) {
    key = nextKey++;
    keys.set(raw, key);
  }

  return key;
}

// ───── Adding and removing ─────

function newOption(): RaidOption {
  return {
    label: '',
    emoji: '',
    kind: 'check',
    characteristic: 'strength',
    difficulty: 10,
    selection: '',
    pass: '',
    fail: '',
  };
}

function newRound(n: number): RaidRound {
  return { name: `Round ${n}`, opening: '', preResult: '', postResult: '', options: [newOption(), newOption()] };
}

function newEncounter(n: number): RaidEncounter {
  return { title: `Encounter ${n}`, intro: '', ending: '', boss: 'none', bossLabel: '', rounds: [newRound(1)] };
}

function addEncounter() {
  const list = raid.value!.data.encounters;
  list.push(newEncounter(list.length + 1));
}

function addRound(e: RaidEncounter) {
  e.rounds.push(newRound(e.rounds.length + 1));
}

function addOption(r: RaidRound) {
  if (r.options.length < MAX_OPTIONS) r.options.push(newOption());
}

function removeAt<T>(list: T[], index: number, what: string) {
  if (confirm(`Remove this ${what}?`)) list.splice(index, 1);
}

/** Puts a copy of an item straight after it. */
function duplicate<T>(list: T[], index: number) {
  const copy = structuredClone(toRaw(list[index]!));
  list.splice(index + 1, 0, copy);
}

/** Moves an item one place up (-1) or down (1). Does nothing at either end. */
function move<T>(list: T[], index: number, by: -1 | 1) {
  const to = index + by;
  if (to < 0 || to >= list.length) return;

  const [item] = list.splice(index, 1);
  list.splice(to, 0, item!);
}

const isFirst = (index: number) => index === 0;
const isLast = (list: unknown[], index: number) => index === list.length - 1;

// ───── Saving ─────

const save = () => run(async () => {
  const result = await $fetch(`/api/admin/raids/${raidId}`, { method: 'PUT', body: raid.value });

  // The server tidies what it saves (trimmed text, defaults), so edit its copy from here on.
  if (result) raid.value = result;
}, 'Saved.');

/** Exports what is in the editor, including changes not saved yet. */
function exportRaid() {
  if (raid.value) downloadRaid(raid.value);
}

function remove() {
  // Asked before run(), so saying no does not mark the page busy.
  const sure = confirm('Delete this raid? Past runs keep their own copy.');
  if (!sure) return;

  run(async () => {
    await $fetch(`/api/admin/raids/${raidId}`, { method: 'DELETE' });
    await navigateTo(`/admin/${guildId}/raids`);
  });
}
</script>

<template>
  <section>
    <teleport to="#nav-sub" defer>
      <NuxtLink :to="`/admin/${guildId}/raids`">Raids</NuxtLink>
    </teleport>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <form v-if="raid" @submit.prevent="save">
      <h1>{{ raid.name || 'Untitled raid' }}</h1>
      <div class="page-centered flex flex-col gap-1 *:max-w-3xl">

        <!-- ───── The raid ───── -->
        <label for="name">Name</label>
        <input id="name" v-model="raid.name" required maxlength="80">

        <label for="description">Description (only shown on the website)</label>
        <input id="description" v-model="raid.description" maxlength="500">

        <label for="intro">Intro (posted with the class picker)</label>
        <textarea id="intro" v-model="raid.data.intro" rows="3" />

        <label for="ending">Ending (posted when the raid is over)</label>
        <textarea id="ending" v-model="raid.data.ending" rows="3" />

        <!-- ───── Timings and scoring ───── -->
        <h2>Timings and scoring</h2>

        <label for="t-class">Class selection (seconds)</label>
        <input id="t-class" v-model.number="raid.timings.classSeconds" type="number" min="10" max="3600">

        <label for="t-choice">Time to choose an action (seconds)</label>
        <input id="t-choice" v-model.number="raid.timings.choiceSeconds" type="number" min="10" max="3600">

        <label for="t-round">Gap between rounds (seconds)</label>
        <input id="t-round" v-model.number="raid.timings.roundGapSeconds" type="number" min="0" max="3600">

        <label for="t-encounter">Gap between encounters (seconds)</label>
        <input id="t-encounter" v-model.number="raid.timings.encounterGapSeconds" type="number" min="0" max="3600">

        <label for="score-total">Points for the whole raid</label>
        <input id="score-total" v-model.number="raid.scoring.total" type="number" min="0" max="100000">
        <small>Split between players by how many actions they passed. A team scores the sum of its players.</small>

        <!-- ───── Encounters ───── -->
        <h2>Encounters</h2>

        <details v-for="(e, ei) in raid.data.encounters" :key="keyOf(e)" open class="details-content:flex details-content:flex-col details-content:gap-1 bg-neutral-900 border border-neutral-700 rounded-md p-2 my-2">
          <summary class="font-bold cursor-pointer">Encounter {{ ei + 1 }}: {{ e.title }}</summary>

          <label :for="`e${ei}-title`">Title</label>
          <input :id="`e${ei}-title`" v-model="e.title" maxlength="100">

          <label :for="`e${ei}-intro`">Introduction</label>
          <textarea :id="`e${ei}-intro`" v-model="e.intro" rows="3" />

          <label :for="`e${ei}-ending`">Ending</label>
          <textarea :id="`e${ei}-ending`" v-model="e.ending" rows="2" />

          <label :for="`e${ei}-boss`">Overlay bar</label>
          <select :id="`e${ei}-boss`" v-model="e.boss">
            <option value="none">None</option>
            <option value="hp">Boss health (falls as teams succeed)</option>
            <option value="puzzle">Puzzle (fills as teams succeed)</option>
          </select>

          <template v-if="e.boss !== 'none'">
            <label :for="`e${ei}-boss-label`">Bar label</label>
            <input :id="`e${ei}-boss-label`" v-model="e.bossLabel" maxlength="60">
          </template>

          <!-- ───── Rounds ───── -->
          <details v-for="(r, ri) in e.rounds" :key="keyOf(r)" open class="round details-content:flex details-content:flex-col details-content:gap-1 bg-neutral-900 border border-neutral-700 rounded-md p-2 my-2">
            <summary class="font-bold cursor-pointer">Round {{ ri + 1 }}: {{ r.name }}</summary>

            <label :for="`r${ei}-${ri}-name`">Name</label>
            <input :id="`r${ei}-${ri}-name`" v-model="r.name" maxlength="100">

            <label :for="`r${ei}-${ri}-opening`">Opening text</label>
            <textarea :id="`r${ei}-${ri}-opening`" v-model="r.opening" rows="2" />

            <label :for="`r${ei}-${ri}-pre`">Before the results</label>
            <textarea :id="`r${ei}-${ri}-pre`" v-model="r.preResult" rows="2" />

            <label :for="`r${ei}-${ri}-post`">With the results</label>
            <textarea :id="`r${ei}-${ri}-post`" v-model="r.postResult" rows="2" />

            <!-- ───── Options ───── -->
            <fieldset v-for="(o, oi) in r.options" :key="keyOf(o)" class="option flex flex-col gap-1 bg-neutral-900 border border-neutral-700 rounded-md p-2 my-2">
              <legend class="font-bold">Option {{ oi + 1 }}</legend>

              <!-- Not `required`: inside a closed <details> the browser can't show the error, and the save
                   silently does nothing. The server names the option that needs a label instead. -->
              <label :for="`o${ei}-${ri}-${oi}-label`">Label</label>
              <input :id="`o${ei}-${ri}-${oi}-label`" v-model="o.label" maxlength="80">

              <label :for="`o${ei}-${ri}-${oi}-emoji`">Emoji</label>
              <input :id="`o${ei}-${ri}-${oi}-emoji`" v-model="o.emoji" maxlength="64" placeholder="⚔️ or <:name:id>">

              <label :for="`o${ei}-${ri}-${oi}-kind`">Type</label>
              <select :id="`o${ei}-${ri}-${oi}-kind`" v-model="o.kind">
                <option value="check">Skill check (d20 roll)</option>
                <option value="pass">Always passes</option>
                <option value="fail">Always fails</option>
              </select>

              <template v-if="o.kind === 'check'">
                <label :for="`o${ei}-${ri}-${oi}-char`">Characteristic</label>
                <select :id="`o${ei}-${ri}-${oi}-char`" v-model="o.characteristic">
                  <option v-for="c in CHECK_CHARACTERISTICS" :key="c" :value="c">{{ c }}</option>
                </select>

                <label :for="`o${ei}-${ri}-${oi}-dc`">Difficulty</label>
                <input :id="`o${ei}-${ri}-${oi}-dc`" v-model.number="o.difficulty" type="number" min="0" max="40">
              </template>

              <label :for="`o${ei}-${ri}-${oi}-sel`">When chosen (private)</label>
              <input :id="`o${ei}-${ri}-${oi}-sel`" v-model="o.selection" maxlength="1000">

              <label :for="`o${ei}-${ri}-${oi}-pass`">On a pass (private)</label>
              <input :id="`o${ei}-${ri}-${oi}-pass`" v-model="o.pass" maxlength="1000">

              <label :for="`o${ei}-${ri}-${oi}-fail`">On a fail (private)</label>
              <input :id="`o${ei}-${ri}-${oi}-fail`" v-model="o.fail" maxlength="1000">

              <div class="flex flex-wrap gap-2 mt-2">
                <ThemeButton class="btn-utility" left-icon="material-symbols:content-copy" :disabled="r.options.length >= MAX_OPTIONS" @click="duplicate(r.options, oi)">Duplicate option</ThemeButton>
                <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-upward" :disabled="isFirst(oi)" @click="move(r.options, oi, -1)">Move option up</ThemeButton>
                <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-downward" :disabled="isLast(r.options, oi)" @click="move(r.options, oi, 1)">Move option down</ThemeButton>
                <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="r.options.length <= 1" @click="removeAt(r.options, oi, 'option')">Remove option</ThemeButton>
              </div>
            </fieldset>

            <div class="flex flex-wrap gap-2 mt-2">
              <ThemeButton class="btn-positive" left-icon="material-symbols:add" :disabled="r.options.length >= MAX_OPTIONS" @click="addOption(r)">Add option</ThemeButton>
              <ThemeButton class="btn-utility" left-icon="material-symbols:content-copy" @click="duplicate(e.rounds, ri)">Duplicate round</ThemeButton>
              <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-upward" :disabled="isFirst(ri)" @click="move(e.rounds, ri, -1)">Move round up</ThemeButton>
              <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-downward" :disabled="isLast(e.rounds, ri)" @click="move(e.rounds, ri, 1)">Move round down</ThemeButton>
              <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="e.rounds.length <= 1" @click="removeAt(e.rounds, ri, 'round')">Remove round</ThemeButton>
            </div>
          </details>

          <div class="flex flex-wrap gap-2 mt-2">
            <ThemeButton class="btn-positive" left-icon="material-symbols:add" @click="addRound(e)">Add round</ThemeButton>
            <ThemeButton class="btn-utility" left-icon="material-symbols:content-copy" @click="duplicate(raid.data.encounters, ei)">Duplicate encounter</ThemeButton>
            <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-upward" :disabled="isFirst(ei)" @click="move(raid.data.encounters, ei, -1)">Move encounter up</ThemeButton>
            <ThemeButton class="btn-mono" left-icon="material-symbols:arrow-downward" :disabled="isLast(raid.data.encounters, ei)" @click="move(raid.data.encounters, ei, 1)">Move encounter down</ThemeButton>
            <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="raid.data.encounters.length <= 1" @click="removeAt(raid.data.encounters, ei, 'encounter')">Remove encounter</ThemeButton>
          </div>
        </details>

        <ThemeButton class="btn-positive" left-icon="material-symbols:add" @click="addEncounter">Add encounter</ThemeButton>

        <!-- ───── Save ───── -->
        <p v-if="message" role="status">{{ message }}</p>

        <div class="flex flex-wrap gap-2 mt-2">
          <ThemeButton class="btn-positive" left-icon="material-symbols:save" type="submit" :disabled="busy">Save raid</ThemeButton>
          <ThemeButton class="btn-utility" left-icon="material-symbols:download" @click="exportRaid">Export (includes unsaved changes)</ThemeButton>
          <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="remove">Delete raid</ThemeButton>
        </div>
      </div>
    </form>
  </section>
</template>
