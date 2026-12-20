<script setup lang="ts">
/**
 * A button, or a link styled as one. Colour it with a button utility class such as `btn-negative`;
 * without one it uses `btn`. (`btn` comes after the others in the CSS, so it can't be added alongside them.)
 */
defineProps({
  link: { type: String, required: false },
  leftIcon: { type: String, required: false },
  rightIcon: { type: String, required: false },
})

const attrs = useAttrs();
const base = computed(() => String(attrs.class ?? '').split(/\s+/).some((c) => c.startsWith('btn')) ? '' : 'btn');
</script>

<template>
  <a v-if="link" :href="link" class="not-prose flex items-center gap-2" :class="base">
    <Icon v-if="leftIcon" :name="leftIcon"/>
    <slot/>
    <Icon v-if="rightIcon" :name="rightIcon"/>
  </a>
  <button v-else type="button" class="not-prose flex items-center gap-2" :class="base">
    <Icon v-if="leftIcon" :name="leftIcon"/>
    <slot/>
    <Icon v-if="rightIcon" :name="rightIcon"/>
  </button>
</template>
