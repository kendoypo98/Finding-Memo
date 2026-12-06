<script setup>
// A SweetAlert-style popup: a glowing icon, a centred message and two buttons. Used for every "are you sure?".
import { nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';
import { dialog, answer } from '../store.js';

const cancelBtn = ref(null);
const okBtn = ref(null);
let opener = null;

const ICONS = { warning: 'alert', question: 'help', danger: 'danger', success: 'success', info: 'info' };

watch(() => dialog.open, async (open) => {
  if (open) {
    opener = document.activeElement;
    await nextTick();
    (dialog.danger && cancelBtn.value ? cancelBtn : okBtn).value?.focus();
  } else if (opener?.focus) {
    opener.focus();
    opener = null;
  }
});

// keep Tab inside the two buttons
function trap(e) {
  if (e.key !== 'Tab') return;
  const first = cancelBtn.value || okBtn.value;
  const last = okBtn.value;
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
</script>

<template>
  <Transition name="swal">
    <div v-if="dialog.open" class="swal-scrim" @mousedown.self="answer(false)">
      <div class="confirm swal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text"
        @keydown.esc.stop="answer(false)" @keydown="trap">
        <div class="swal-icon" :class="dialog.icon" aria-hidden="true">
          <span class="swal-icon-core"><Icon :name="ICONS[dialog.icon] || 'help'" :size="34" /></span>
        </div>
        <h2 id="confirm-title">{{ dialog.title }}</h2>
        <p v-if="dialog.text" id="confirm-text" class="muted">{{ dialog.text }}</p>
        <div class="swal-actions">
          <button v-if="dialog.cancelLabel" ref="cancelBtn" type="button" class="swal-btn" @click="answer(false)">{{ dialog.cancelLabel }}</button>
          <button ref="okBtn" type="button" class="swal-btn" :class="dialog.danger ? 'danger' : 'ok'" @click="answer(true)">{{ dialog.okLabel }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>
