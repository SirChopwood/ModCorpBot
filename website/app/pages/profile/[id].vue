<script setup lang="ts">
import ThemeButton from "~/components/generic/ThemeButton.vue";

const id = useRoute().params.id as string;
const { loggedIn, user, clear } = useUserSession();

async function signOut() {
  await clear();
  await navigateTo('/');
}

const { data, error } = await useFetch(`/api/public/profiles/${id}`);

useHead({ title: () => data.value?.user.displayName ?? 'Profile' });

const isMyProfile = computed(() => {
  if (user.value && data.value) {
    if (user.value.id === data.value.user.id) return true
  }
  return false
})

const date = (at: string | number | Date) => new Date(at).toLocaleDateString();

/** Icons are either an emoji or an image URL. */
const isImage = (icon: string | null | undefined): icon is string => !!icon?.startsWith('http');

if (data.value) {
  useSeoMeta({
    title: `${data.value.user.displayName} - ModCorp Profile`,
    ogTitle: `${data.value.user.displayName} - ModCorp Profile`,
    description: `Member since ${ date(data.value.user.since) } | Has responded to ${ data.value.eventsPlayed } events.`,
    ogDescription: `Member since ${ date(data.value.user.since) } | Has responded to ${ data.value.eventsPlayed } events.`,
    ogImage: data.value.user.avatar,
    twitterCard: 'summary_large_image',
  })
} else {
  useSeoMeta({
    title: `Profile - ModCorp`,
    ogTitle: `Profile - ModCorp`,
    description: `Our records on this user are incomplete...`,
    ogDescription: `Our records on this user are incomplete...`,
  })
}
</script>

<template>
  <section>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="isMyProfile" v-for="c in data?.competitions">
      <NuxtLink v-if="c.status === 'active'" :key="c.competitionId" :to="`/competition/${c.competitionId}`" >
        <h1 class="!rounded-b-none !mb-0">
          Active Competition: {{ c.name }}
        </h1>
      </NuxtLink>
      <div class="stripes !rounded-b-md text-center p-1">You have earned {{ c.points }} points {{c.team ? `for ${ c.team.name }` : ''}}.</div>
    </template>

    <div v-if="data" class="page-centered flex flex-col sm:flex-row-reverse justify-between flex-nowrap">
      <div class="flex flex-col justify-center items-center mt-4">
        <div class="w-full sm:w-64 bg-neutral-900 p-2 rounded-t-md overflow-hidden">
          <img v-if="data.user.avatar" :src="data.user.avatar" alt="" class="w-full aspect-square mx-auto">
        </div>
        <h1 class="rounded-t-none">{{ data.user.displayName }}</h1>
        <p>Member since {{ date(data.user.since) }}</p>
        <div v-if="isMyProfile" class="flex flex-col items-center gap-2 my-2">
          <ThemeButton v-if="user?.discordId"
                       @click="signOut"
                       left-icon="lineicons:discord"
                       style="--theme: #E0E3FF; --theme-dark: #5865F2;">
            ID: {{ user?.discordId }}
          </ThemeButton>
          <ThemeButton v-else
                       link="/auth/discord"
                       left-icon="lineicons:discord"
                       style="--theme: #E0E3FF; --theme-dark: #5865F2;">
            Link Discord
          </ThemeButton>

          <ThemeButton v-if="user?.twitchLogin"
                       @click="signOut"
                       left-icon="lineicons:twitch"
                       style="--theme: #ffffff; --theme-dark: #9146FF;">
            ID: {{ user?.twitchId }}
          </ThemeButton>
          <ThemeButton v-else
                       link="/auth/twitch"
                       left-icon="lineicons:twitch"
                       style="--theme: #ffffff; --theme-dark: #9146FF;">
            Link Twitch
          </ThemeButton>
        </div>
      </div>
      <div>
        <h2>Competitions</h2>
        <p v-if="data.eventsPlayed">Has responded to {{ data.eventsPlayed }} events.</p>
        <p v-else>Has not responded to any events yet...</p>

        <h3>Participation</h3>
        <p v-if="!data.competitions.length">No points yet.</p>
        <ul>
          <li v-for="c in data.competitions" :key="c.competitionId" class="block">
              <NuxtLink :to="`/competition/${c.competitionId}`" class="flex gap-2">
                <template v-if="c.team">
                  <img v-if="c.team.imageSmall" :src="c.team.imageSmall" alt="" width="24" height="24" class="inline">
                  <span v-else :style="{ color: ensureContrast(hexColour(c.team.colour)) }">■</span>
                  <span :style="{ color: ensureContrast(hexColour(c.team.colour)) }">{{ c.team.name }}</span>
                </template>
                <span>({{ c.name }})</span>
                <span>- {{ c.points }} points</span>
              </NuxtLink>
              <UserPointsGraph
                v-if="c.status === 'active'"
                :competition-id="c.competitionId"
                :user-id="data.user.id"
                :name="data.user.displayName"
                title="Points vs team average"
                heading="h4"
                :height="150"
                class="mt-2 mb-4"
              />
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
