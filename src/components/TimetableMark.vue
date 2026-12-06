<script setup>
// Finding Memo's loading mark: three timetable blocks (class, duty, covered) that fill in one after another.
defineProps({ small: Boolean });
</script>

<template>
  <span class="tt-mark" :class="{ small }" aria-hidden="true"><i /><i /><i /></span>
</template>
