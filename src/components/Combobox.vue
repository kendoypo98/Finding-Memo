<script setup>
// FreeVer's dropdown: a field with a clickable arrow that opens a styled, scrollable list (no browser-drawn menu).
//   free = true   the person may also type their own text (v-model holds it): used for rooms and names
//   free = false  pick one from the list; typing only filters it (listen for @select)
//   searchable = false  the field is just a button that opens the list
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Icon from './Icon.vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  options: { type: Array, default: () => [] }, // [{ value, label, hint? }]
  placeholder: { type: String, default: '' },
  id: { type: String, default: undefined },
  ariaLabel: { type: String, default: undefined },
  free: Boolean,
  searchable: { type: Boolean, default: true },
  emptyText: { type: String, default: 'Nothing matches' },
});
const emit = defineEmits(['update:modelValue', 'select']);

const uid = `cb-${Math.random().toString(36).slice(2, 8)}`;
const root = ref(null);
const listEl = ref(null);
const open = ref(false);
const typing = ref(false); // the person is typing: show what they typed and filter the list
const query = ref('');
const active = ref(-1);

const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
const shown = computed(() => (typing.value ? query.value : props.free ? props.modelValue : selected.value?.label ?? ''));
const list = computed(() => {
  const words = (typing.value ? query.value : '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return props.options;
  return props.options.filter((o) => { const t = `${o.label} ${o.hint || ''} ${o.value}`.toLowerCase(); return words.every((w) => t.includes(w)); });
});

function show() {
  open.value = true;
  const i = list.value.findIndex((o) => o.value === props.modelValue);
  active.value = i >= 0 ? i : list.value.length ? 0 : -1;
  scrollToActive(true);
}
function hide() { open.value = false; typing.value = false; query.value = ''; }
function toggle() { if (open.value) hide(); else { typing.value = false; show(); } }

function onInput(e) {
  query.value = e.target.value;
  typing.value = true;
  if (props.free) emit('update:modelValue', e.target.value);
  open.value = true;
  active.value = list.value.length ? 0 : -1;
  scrollToActive();
}
function choose(o) {
  emit('update:modelValue', o.value);
  emit('select', o);
  hide();
}
// scroll the list itself (never the page) so the active option is in view; when it opens, centre the chosen one
function scrollToActive(centre = false) {
  nextTick(() => {
    const box = listEl.value;
    const el = box?.querySelector(`[data-i="${active.value}"]`);
    if (!box || !el) return;
    if (centre) box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
    else if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 6;
  });
}
function move(step) {
  if (!open.value) { show(); return; }
  if (!list.value.length) return;
  active.value = (active.value + step + list.value.length) % list.value.length;
  scrollToActive();
}
function onKey(e) {
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (e.key === 'Enter' && open.value && active.value >= 0 && list.value[active.value]) { e.preventDefault(); choose(list.value[active.value]); }
  else if (e.key === 'Escape' && open.value) { e.stopPropagation(); hide(); } // closes the list, not the popup behind it
  else if (e.key === 'Tab') hide();
}

const outside = (e) => { if (open.value && !root.value?.contains(e.target)) hide(); };
onMounted(() => document.addEventListener('mousedown', outside));
onBeforeUnmount(() => document.removeEventListener('mousedown', outside));
watch(() => props.options, () => { if (open.value) active.value = list.value.length ? Math.min(Math.max(active.value, 0), list.value.length - 1) : -1; });
</script>

<template>
  <div ref="root" class="cb" :class="{ open }">
    <input :id="id" class="cb-input" type="text" role="combobox" autocomplete="off" spellcheck="false"
      :value="shown" :placeholder="placeholder" :readonly="!searchable && !free" :aria-label="ariaLabel"
      :aria-expanded="open" :aria-controls="uid" aria-autocomplete="list"
      :aria-activedescendant="open && active >= 0 ? `${uid}-${active}` : undefined"
      :class="{ pick: !searchable && !free }"
      @input="onInput" @keydown="onKey" @click="!searchable && !free && toggle()" />
    <button type="button" class="cb-arrow" tabindex="-1" :aria-label="open ? 'Hide the list' : 'Show the list'" @mousedown.prevent @click="toggle">
      <Icon name="chevron" :size="18" />
    </button>

    <Transition name="cb">
      <ul v-if="open" :id="uid" ref="listEl" class="cb-list" role="listbox">
        <li v-for="(o, i) in list" :id="`${uid}-${i}`" :key="o.value" :data-i="i" role="option" class="cb-opt"
          :class="{ active: i === active, on: o.value === modelValue }" :aria-selected="o.value === modelValue"
          @mousedown.prevent="choose(o)" @mousemove="active = i">
          <span class="cb-label">{{ o.label }}</span>
          <small v-if="o.hint" class="cb-hint">{{ o.hint }}</small>
          <Icon v-if="o.value === modelValue" name="check" :size="16" class="cb-check" />
        </li>
        <li v-if="!list.length" class="cb-empty">{{ emptyText }}</li>
      </ul>
    </Transition>
  </div>
</template>
