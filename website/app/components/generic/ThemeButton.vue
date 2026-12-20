<script setup lang="ts">
defineProps({
  link: { type: String, required: false },
  leftIcon: { type: String, required: false },
  rightIcon: { type: String, required: false },
})
</script>

<template>
  <a v-if="link" :href="link" class="not-prose btn flex items-center gap-2">
    <Icon v-if="leftIcon" :name="leftIcon"/>
    <slot/>
    <Icon v-if="rightIcon" :name="rightIcon"/>
  </a>
  <button v-else class="not-prose btn flex items-center gap-2">
    <Icon v-if="leftIcon" :name="leftIcon"/>
    <slot/>
    <Icon v-if="rightIcon" :name="rightIcon"/>
  </button>
</template>
