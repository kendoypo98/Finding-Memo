<script setup>
// "Replace everything" or "Add to what is saved": the choice shown above each import.
defineProps({
  modelValue: { type: String, default: 'new' }, // 'new' | 'add'
  noun: { type: String, required: true }, // e.g. "schedule", "room schedule"
  unit: { type: String, required: true }, // what is matched, plural: "S.A", "rooms"
  disabled: Boolean,
});
defineEmits(['update:modelValue']);
</script>

<template>
  <div class="mode-pick" role="radiogroup" :aria-label="`How to save the ${noun}`">
    <button type="button" role="radio" class="mode-btn" :class="{ on: modelValue === 'new' }" :aria-checked="modelValue === 'new'" :disabled="disabled" @click="$emit('update:modelValue', 'new')">
      <b>New</b><small>Replace the saved {{ noun }} with this file.</small>
    </button>
    <button type="button" role="radio" class="mode-btn" :class="{ on: modelValue === 'add' }" :aria-checked="modelValue === 'add'" :disabled="disabled" @click="$emit('update:modelValue', 'add')">
      <b>Add</b><small>Keep what is saved. Add new {{ unit }} and update the ones in this file.</small>
    </button>
  </div>
</template>
