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

    <template v-if="data">
      <img v-if="data.user.avatar" :src="data.user.avatar" alt="" width="96" height="96">
      <h1>{{ data.user.displayName }}</h1>
      <p>Member since {{ date(data.user.since) }} · {{ data.eventsPlayed }} events played</p>

      <!-- ───── Competitions ───── -->
      <h2>Competitions</h2>
      <p v-if="!data.competitions.length">No points yet.</p>
      <ul>
        <li v-for="c in data.competitions" :key="c.competitionId">
          <NuxtLink :to="`/competition/${c.competitionId}`">{{ c.name }}</NuxtLink>: {{ c.points }} points<template v-if="c.status === 'active'"> (in progress)</template>
        </li>
      </ul>

      <!-- ───── Achievements ───── -->
      <h2>Achievements</h2>
      <p v-if="!data.achievements.length">None yet.</p>
      <ul>
        <li v-for="a in data.achievements" :key="a.id">
          <img v-if="isImage(a.icon)" :src="a.icon" alt="" width="32" height="32"><span v-else>{{ a.icon }}</span>
          <strong>{{ a.name }}</strong> {{ a.description }} <small>{{ date(a.grantedAt) }}</small>
        </li>
      </ul>

      <!-- ───── Collection ───── -->
      <h2>Collection</h2>
      <p v-if="!data.items.length">Nothing collected yet.</p>
      <ul>
        <li v-for="i in data.items" :key="i.id">
          <img v-if="isImage(i.icon)" :src="i.icon" alt="" width="32" height="32"><span v-else>{{ i.icon }}</span>
          <strong>{{ i.name }}</strong> <em>{{ i.rarity }}</em><template v-if="i.qty > 1"> ×{{ i.qty }}</template> {{ i.description }}
        </li>
      </ul>
    </template>
  </section>
</template>
