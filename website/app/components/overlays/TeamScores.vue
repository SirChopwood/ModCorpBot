<script setup lang="ts">
const props = defineProps({
  teams: {
    type: Object as PropType<any>,
  }
})
const teamsCycleIndex = ref(0);
const teamsCycleValue = computed(() => {
  return props.teams[teamsCycleIndex.value]
})
const teamsCycleScore = computed(() => {
  return String(teamsCycleValue.value.points).padStart(4, "0")
})
onMounted(() => {
  setInterval(() => {
    teamsCycleIndex.value = props.teams ? (teamsCycleIndex.value + 1) % props.teams.length : 0;
  }, 3000)
})

const teamImage = (t: { imageLarge?: string | null; imageSmall?: string | null }) => {
  return t.imageLarge || t.imageSmall;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

</script>

<template>
  <div ref="Scoreboard" v-if="teamsCycleValue" class="fixed bottom-0 right-0 w-96 h-52">
    <nuxt-img src="/images/overlays/score/ScoreboardBackground2.png" class="absolute bottom-0 right-0"/>
    <div class="absolute top-16 -mt-1 right-6 w-28 h-8 -skew-x-12 opacity-80 text-center text-3xl content-center" :style="'color: '+hex(teamsCycleValue.colour)">
      {{teamsCycleValue.name}}
    </div>
    <img :src="teamImage(teamsCycleValue) ?? undefined" class="absolute bottom-3 left-2 size-5 skew-y-6 -skew-x-12 opacity-80"/>
    <div class="font-playpen text-7xl text-white -skew-x-6 absolute bottom-3 right-72 -mr-1">{{teamsCycleScore[0]}}</div>
    <div class="font-playpen text-7xl text-white -skew-x-6 absolute bottom-2 right-48">{{teamsCycleScore[1]}}</div>
    <div class="font-playpen text-7xl text-white -skew-x-6 absolute bottom-1 right-28 -mr-1">{{teamsCycleScore[2]}}</div>
    <div class="font-playpen text-7xl text-white -skew-x-6 absolute bottom-0 right-4">{{teamsCycleScore[3]}}</div>
  </div>
</template>

<style scoped>

</style>