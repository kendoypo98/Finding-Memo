<script setup>
// A custom cursor: a dot that follows the mouse exactly and a ring that trails behind it. The ring grows over buttons and
// links and shrinks while pressing. Over text fields the normal text cursor comes back. It draws with mix-blend-mode so
// it shows on both light and dark areas. Only for devices with a real mouse; everyone else keeps the normal cursor.
import { onBeforeUnmount, onMounted, ref } from 'vue';

const emit = defineEmits(['active']);
const dot = ref(null);
const ring = ref(null);
const mode = ref(''); // '' | 'link' | 'text' | 'down'
const shown = ref(false);

let x = -100; let y = -100; // where the mouse is
let rx = -100; let ry = -100; // where the ring is (it catches up)
let raf = 0;
let reduced = false;
let enabled = false;

function frame() {
  const k = reduced ? 1 : 0.2;
  rx += (x - rx) * k;
  ry += (y - ry) * k;
  if (dot.value) dot.value.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  if (ring.value) ring.value.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
  raf = requestAnimationFrame(frame);
}
function move(e) {
  x = e.clientX; y = e.clientY;
  if (!shown.value) { rx = x; ry = y; shown.value = true; }
  const t = e.target;
  mode.value = t.closest?.('input, textarea, select') ? 'text' : t.closest?.('a, button, [role="button"], label, summary') ? 'link' : '';
}
const leave = () => { shown.value = false; };
const down = () => { mode.value = mode.value === 'text' ? 'text' : 'down'; };
const up = (e) => { mode.value = e.target.closest?.('a, button, [role="button"], label, summary') ? 'link' : mode.value === 'down' ? '' : mode.value; };

onMounted(() => {
  enabled = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!enabled) return;
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  emit('active', true);
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseleave', leave);
  document.addEventListener('mousedown', down);
  document.addEventListener('mouseup', up);
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  document.removeEventListener('mousemove', move);
  document.removeEventListener('mouseleave', leave);
  document.removeEventListener('mousedown', down);
  document.removeEventListener('mouseup', up);
  if (enabled) emit('active', false);
});
</script>

<template>
  <div class="cur" :class="[mode && `cur-${mode}`, { 'cur-on': shown }]" aria-hidden="true">
    <i ref="ring" class="cur-ring"><b /></i>
    <i ref="dot" class="cur-dot"><b /></i>
  </div>
</template>
