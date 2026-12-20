<script setup lang="ts">
const id = useRoute().params.id as string;

const { data, error } = await useFetch(`/api/public/profiles/${id}`);

useHead({ title: () => data.value?.user.displayName ?? 'Profile' });

const date = (at: string | number | Date) => new Date(at).toLocaleDateString();

/** Icons are either an emoji or an image URL. */
const isImage = (icon: string | null | undefined): icon is string => !!icon?.startsWith('http');
</script>

<template>
  <section>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <div v-if="data" class="flex flex-col sm:flex-row-reverse justify-between flex-nowrap">
      <div class="flex flex-col justify-center items-center">
        <div class="w-full sm:w-64 bg-neutral-900 p-2 rounded-t-md overflow-hidden">
          <img v-if="data.user.avatar" :src="data.user.avatar" alt="" class="w-full aspect-square mx-auto">
        </div>
        <h1 class="rounded-t-none">{{ data.user.displayName }}</h1>
        <p>Member since {{ date(data.user.since) }}</p>
      </div>
      <div>
        <h2>Competitions</h2>
        <p v-if="data.eventsPlayed">{{ data.eventsPlayed }} events played</p>
        <p v-else>No events played yet.</p>

        <h3>Participation</h3>
        <p v-if="!data.competitions.length">No points yet.</p>
        <ul>
          <li v-for="c in data.competitions" :key="c.competitionId">
            <NuxtLink :to="`/competition/${c.competitionId}`">{{ c.name }}</NuxtLink>: {{ c.points }} points<template v-if="c.status === 'active'"> (in progress)</template>
          </li>
        </ul>

        <h2>Achievements</h2>
        <p v-if="!data.achievements.length">None yet.</p>
        <ul>
          <li v-for="a in data.achievements" :key="a.id">
            <img v-if="isImage(a.icon)" :src="a.icon" alt="" width="32" height="32" class="inline"><span v-else>{{ a.icon }}</span>
            <strong>{{ a.name }}</strong> {{ a.description }} <small>{{ date(a.grantedAt) }}</small>
          </li>
        </ul>

        <h2>Collection</h2>
        <p v-if="!data.items.length">Nothing collected yet.</p>
        <ul>
          <li v-for="i in data.items" :key="i.id">
            <img v-if="isImage(i.icon)" :src="i.icon" alt="" width="32" height="32" class="inline"><span v-else>{{ i.icon }}</span>
            <strong>{{ i.name }}</strong> <em>{{ i.rarity }}</em><template v-if="i.qty > 1"> ×{{ i.qty }}</template> {{ i.description }}
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
