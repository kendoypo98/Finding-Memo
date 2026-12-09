<script setup>
// The public front page: a framed hero (art panel + headline), then how it works, what it checks and who can do what.
import { onBeforeUnmount, ref } from 'vue';
import Icon from './Icon.vue';
import { state, toggleLandingDark } from '../store.js';

const BASE = import.meta.env.BASE_URL;

const STEPS = [
  ['Log in', 'Use the username and password the admin gave you.'],
  ['Request', 'Choose the student, the day and the hours.'],
  ['Review', 'See who covers each stretch. Change anyone, or ask for another suggestion.'],
  ['Send', 'Copy the message and paste it in Messenger.'],
];
const FEATURES = [
  { icon: 'clock', title: 'Knows who is really free', text: 'Someone in class is never picked. Two students share a room, so a student only leaves their own room while their partner is there to cover it.', big: true },
  { icon: 'users', title: 'Fewest people first', text: 'The longest stretch goes to one person, then the next person fills the rest.' },
  { icon: 'alert', title: 'Honest about gaps', text: 'When nobody is free, it says "No available S.A" instead of guessing a name.' },
  { icon: 'message', title: 'Messenger-ready', text: 'One message with the room, the times and the names, copied in a tap.' },
];
const ROLES = [
  { icon: 'user', title: 'Student assistants', text: 'Send a request and get the reliever list. Every account starts with 3 tries.' },
  { icon: 'shield', title: 'Supervisors', text: 'Unlimited requests, and they can import the schedules.' },
  { icon: 'settings', title: 'Admin', text: 'Creates every account, adds tries and helps with forgotten passwords.' },
];

// the colours fade only when the person presses the light/dark button, never when the page first loads
const switching = ref(false);
let switchTimer = 0;
function switchTheme() {
  switching.value = true;
  clearTimeout(switchTimer);
  switchTimer = setTimeout(() => { switching.value = false; }, 800);
  toggleLandingDark();
}
onBeforeUnmount(() => clearTimeout(switchTimer));

// the shapes drift a little with the mouse (desktop only)
const hero = ref(null);
let frame = 0;
function onMove(e) {
  if (!hero.value || frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const r = hero.value.getBoundingClientRect();
    hero.value.style.setProperty('--px', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3));
    hero.value.style.setProperty('--py', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
  });
}
function onLeave() { hero.value?.style.setProperty('--px', 0); hero.value?.style.setProperty('--py', 0); }
onBeforeUnmount(() => cancelAnimationFrame(frame));

// sections below the hero ease in once as they are scrolled to (skipped when the person prefers less motion)
const vReveal = {
  mounted(el, { value: delay = 0 }) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    el.classList.add('lp-rv');
    el.style.transitionDelay = `${delay}ms`;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      el.classList.add('lp-in');
      io.disconnect();
    }, { threshold: 0.15 });
    io.observe(el);
  },
};
</script>

<template>
  <div class="lp" :class="{ switching }">
    <div ref="hero" class="lp-frame" @mousemove="onMove" @mouseleave="onLeave">
      <!-- top bar: logo over the art, menu pills on the right -->
      <header class="lp-top">
        <a class="lp-brand" href="#top" aria-label="Finding Memo">
          <img :src="`${BASE}favicon.svg`" alt="" width="36" height="36" />
          <span class="wordmark">Finding <span>Memo</span></span>
        </a>
        <nav class="lp-nav" aria-label="Page">
          <a href="#how">How it works</a>
          <a href="#features">What it checks</a>
          <a href="#roles">Who can do what</a>
          <button class="lp-mode" type="button" :aria-label="state.darkPre ? 'Switch to light mode' : 'Switch to dark mode'" @click="switchTheme">
            <Icon :name="state.darkPre ? 'sun' : 'moon'" :size="18" />
          </button>
          <button class="lp-login" type="button" @click="state.view = 'login'">Log in</button>
        </nav>
      </header>

      <section id="top" class="lp-hero">
        <!-- the art -->
        <div class="lp-art" aria-hidden="true">
          <div class="lp-glow g1" /><div class="lp-glow g2" /><div class="lp-grid" />

          <div class="lp-phone-wrap">
            <div class="lp-phone">
              <i class="ph-notch" />
              <div class="ph-screen">
                <p class="ph-title">Relievers</p>
                <p class="ph-sub">Sample · Room 2309 · Mon 12–5 PM</p>
                <div class="ph-bar"><i class="ph-seg a"><span>Maria</span></i><i class="ph-seg b"><span>Jose</span></i></div>
                <div class="ph-ticks"><span>12</span><span>2</span><span>5 PM</span></div>
                <div class="ph-cards">
                  <div class="ph-card c1"><small>12:00 – 2:00 PM</small><b>Maria Santos</b></div>
                  <div class="ph-card c2"><small>2:00 – 5:00 PM</small><b>Jose Reyes</b></div>
                  <div class="ph-card c3"><small>Message</small><b>Ready to copy</b></div>
                </div>
                <div class="ph-copied"><Icon name="check" :size="14" /> Copied</div>
              </div>
            </div>
            <i class="lp-shadow" />
          </div>
        </div>

        <!-- floating glossy shapes (they spill out of the panel on purpose) -->
        <div class="lp-shapes" aria-hidden="true">
          <span class="sh sh-green" style="--d: 1"><i><Icon name="request" :size="46" /></i></span>
          <span class="sh sh-ring" style="--d: 2"><i /></span>
          <span class="sh sh-terrazzo" style="--d: 3"><i><b><Icon name="check" :size="62" /></b></i></span>
          <span class="sh sh-glass" style="--d: 4"><i><Icon name="clock" :size="48" /></i></span>
          <span class="sh sh-blob" style="--d: 5"><i /></span>
          <span class="sh sh-blue" style="--d: 6"><i><Icon name="swap" :size="54" /></i></span>
          <span class="sh sh-yring" style="--d: 7"><i /></span>
          <span class="sh sh-mini" style="--d: 8"><i /></span>
          <span class="sh sh-dot d1" style="--d: 9" /><span class="sh sh-dot d2" style="--d: 10" /><span class="sh sh-dot d3" style="--d: 11" />
        </div>

        <!-- the words -->
        <div class="lp-copy">
          <h1 class="lp-title">Relievers made simple for student assistants</h1>
          <p class="lp-lead">
            Choose who needs cover, the day and the hours. Finding Memo checks the schedules, finds who is really free
            and writes the Messenger message for you.
          </p>
          <div class="lp-cta">
            <button class="lp-btn" type="button" @click="state.view = 'login'">Log in <Icon name="right" :size="18" /></button>
            <a class="lp-link" href="#how">See how it works</a>
          </div>
          <dl class="lp-stats">
            <div><span class="lp-ico"><Icon name="calendar" :size="20" /></span><dt>3</dt><dd>schedules read: S.A, rooms and permanent relievers, from Excel</dd></div>
            <div><span class="lp-ico"><Icon name="copy" :size="20" /></span><dt>1 tap</dt><dd>to copy the message for Messenger</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <main class="lp-body">
      <section id="how" class="lp-sec">
        <h2 v-reveal class="lp-h2">How it works</h2>
        <ol class="lp-steps">
          <li v-for="(s, i) in STEPS" :key="s[0]" v-reveal="i * 110">
            <span class="lp-num">{{ i + 1 }}</span><b>{{ s[0] }}</b><p>{{ s[1] }}</p>
          </li>
        </ol>
      </section>

      <section id="features" class="lp-sec">
        <h2 v-reveal class="lp-h2">What it checks for you</h2>
        <div class="lp-bento">
          <article v-for="(f, i) in FEATURES" :key="f.title" v-reveal="i * 90" class="lp-tile" :class="{ big: f.big }">
            <span class="lp-ico"><Icon :name="f.icon" :size="22" /></span>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
            <div v-if="f.big" class="lp-minibar" aria-hidden="true"><i class="a" /><i class="b" /><i class="gap" /></div>
          </article>
        </div>
      </section>

      <section id="roles" class="lp-sec">
        <h2 v-reveal class="lp-h2">Everyone gets the right tools</h2>
        <p v-reveal class="lp-sub">Accounts are made by your admin. There is no public sign-up.</p>
        <div class="lp-roles">
          <article v-for="(r, i) in ROLES" :key="r.title" v-reveal="i * 90" class="lp-role">
            <span class="lp-ico"><Icon :name="r.icon" :size="22" /></span>
            <h3>{{ r.title }}</h3>
            <p>{{ r.text }}</p>
          </article>
        </div>
      </section>

      <section class="lp-cta-band">
        <h2 v-reveal lang="tl">Kapag may kailangan ka, mag pareliever ka.</h2>
        <p v-reveal class="lp-sub">Whenever you need cover, ask for a reliever.</p>
        <button v-reveal class="lp-btn" type="button" @click="state.view = 'login'">Log in <Icon name="right" :size="18" /></button>
      </section>
    </main>

    <footer class="lp-foot">&copy; {{ new Date().getFullYear() }} Finding Memo &middot; Student Assistant reliever system</footer>
  </div>
</template>
