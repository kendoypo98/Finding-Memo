<script setup>
// Log in. Nobody can sign up on their own: the admin creates every account. Only while no account exists at all does
// this page offer a one-time setup form, and that first account becomes the admin.
import { ref, computed, nextTick, onMounted } from 'vue';
import Icon from './Icon.vue';
import Cursor from './Cursor.vue';
import { login, setupAdmin, needsSetup } from '../lib/auth.js';
import { configured } from '../lib/supabase.js';
import { state, enter, toggleLandingDark } from '../store.js';

const BASE = import.meta.env.BASE_URL;

const identifier = ref(''); // username or name
const username = ref('');
const saName = ref('');
const password = ref('');
const adminCode = ref('');
const firstAccount = ref(false);
const setup = computed(() => firstAccount.value);
onMounted(async () => { if (configured) firstAccount.value = await needsSetup(); });

const showPw = ref(false);
const forgot = ref(false);
const error = ref('');
const busy = ref(false);
const shake = ref(false);
const cursorOn = ref(false);

async function submit() {
  error.value = '';
  busy.value = true;
  try {
    const profile = setup.value
      ? await setupAdmin(username.value, saName.value, password.value, adminCode.value)
      : await login(identifier.value, password.value);
    enter(profile);
  } catch (e) {
    error.value = e.message;
    shake.value = false;
    await nextTick();
    shake.value = true; // the form shakes once so a wrong password is felt, not only read
  } finally {
    busy.value = false;
  }
}

// the sample dashboard in the phone: [day, covered %, needed %] for Mon-Sat, and a few rooms
const DAYS = [['M', 62, 100], ['T', 48, 78], ['W', 80, 100], ['T', 38, 66], ['F', 70, 92], ['S', 30, 54]];
const ROOMS = [['2309', 86], ['1106', 64], ['5501', 100]];
</script>

<template>
  <div class="lgn" :class="{ 'use-cursor': cursorOn }">
    <Cursor @active="cursorOn = $event" />

    <div class="lg-frame">
      <!-- left: the art -->
      <section class="lg-art" aria-hidden="true">
        <div class="lg-glow g1" /><div class="lg-glow g2" />
        <p class="lg-tag">Student Assistant reliever system. Find who is free, in minutes.</p>

        <div class="lg-hero">
          <i class="lg-ring r1" /><i class="lg-ring r2" /><i class="lg-ring r3" />
          <h2 class="lg-head"><span><em>Find your</em></span><span><em>reliever</em></span></h2>
        </div>

        <div class="lg-phone-wrap">
          <div class="lg-phone">
            <i class="lgp-notch" />
            <div class="lgp-screen">
              <p class="lgp-week">Sample week</p>
              <p class="lgp-big">Coverage</p>
              <div class="lgp-chart">
                <div v-for="(d, i) in DAYS" :key="i" class="lgp-col" :style="{ '--i': i }">
                  <span class="lgp-bar" :style="{ '--need': d[2] }"><i :style="{ '--got': Math.round(d[1] / d[2] * 100) + '%' }" /></span>
                  <small>{{ d[0] }}</small>
                </div>
              </div>
              <p class="lgp-cat">Rooms</p>
              <div class="lgp-tiles">
                <div v-for="(r, i) in ROOMS" :key="r[0]" class="lgp-tile" :style="{ '--i': i, '--p': r[1] + '%' }">
                  <b>{{ r[0] }}</b><span><i /></span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- right: the form -->
      <section class="lg-panel">
        <header class="lg-top">
          <a class="lg-brand" href="#" aria-label="Finding Memo" @click.prevent="state.view = 'landing'">
            <img :src="`${BASE}favicon.svg`" alt="" width="34" height="34" />
            <span class="wordmark">Finding <span>Memo</span></span>
          </a>
          <div class="lg-tools">
            <button class="lg-ghost" type="button" @click="state.view = 'landing'"><Icon name="left" :size="16" /> Home</button>
            <button class="lg-mode" type="button" :aria-label="state.darkPre ? 'Switch to light mode' : 'Switch to dark mode'" @click="toggleLandingDark">
              <Icon :name="state.darkPre ? 'sun' : 'moon'" :size="18" />
            </button>
          </div>
        </header>

        <form class="lg-form" :class="{ shake }" novalidate @submit.prevent="submit" @animationend.self="shake = false">
          <h1 class="lg-title">{{ setup ? 'Set up' : 'Sign in' }}</h1>
          <p v-if="setup" class="lg-note">No account exists yet. This first account becomes the admin.</p>
          <p v-if="!configured" class="lg-err" role="alert">
            <Icon name="alert" :size="16" /> The database is not connected. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env (or your host's environment settings): the value only, without the name and "=".
          </p>

          <div class="lg-fields">
            <div v-if="!setup" class="lg-field" :class="{ bad: error }">
              <input id="lg-id" v-model="identifier" type="text" placeholder=" " autocomplete="username" autocapitalize="off" enterkeyhint="next" />
              <label for="lg-id">Username or name</label>
            </div>
            <template v-else>
              <div class="lg-field"><input id="lg-sid" v-model="username" type="text" placeholder=" " autocomplete="username" autocapitalize="off" enterkeyhint="next" /><label for="lg-sid">Username</label></div>
              <div class="lg-field"><input id="lg-name" v-model="saName" type="text" placeholder=" " autocomplete="name" enterkeyhint="next" /><label for="lg-name">Full name</label></div>
              <div class="lg-field"><input id="lg-code" v-model="adminCode" type="password" placeholder=" " autocomplete="off" enterkeyhint="next" /><label for="lg-code">Admin setup code</label></div>
            </template>

            <div class="lg-field has-end" :class="{ bad: error && !setup }">
              <input id="lg-pw" v-model="password" :type="showPw ? 'text' : 'password'" placeholder=" "
                :autocomplete="setup ? 'new-password' : 'current-password'" enterkeyhint="go" />
              <label for="lg-pw">Password</label>
              <button type="button" class="lg-eye" :aria-label="showPw ? 'Hide password' : 'Show password'" @click="showPw = !showPw">
                <Icon :name="showPw ? 'eyeoff' : 'eye'" :size="19" />
              </button>
            </div>
          </div>

          <p v-if="error" class="lg-err" role="alert"><Icon name="alert" :size="16" /> {{ error }}</p>

          <template v-if="!setup">
            <button type="button" class="lg-forgot" :aria-expanded="forgot" @click="forgot = !forgot">Forgot password?</button>
            <Transition name="lg-fold">
              <p v-if="forgot" class="lg-help">Ask your admin to reset it. They can set it back to the temporary password, and you can change it in Settings after you sign in.</p>
            </Transition>
          </template>

          <button class="lg-submit" :disabled="busy || !configured">
            <svg v-if="busy" class="lg-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" opacity=".25" />
              <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
            </svg>
            <Icon v-else name="logout" :size="19" class="lg-in" />
            <span>{{ busy ? 'Please wait' : setup ? 'Create the admin account' : 'Sign in' }}</span>
          </button>
        </form>

        <footer class="lg-foot">
          <span>&copy; {{ new Date().getFullYear() }} Finding Memo</span>
          <span>{{ setup ? 'First-time setup' : 'No account yet? Ask your admin.' }}</span>
        </footer>
      </section>
    </div>
  </div>
</template>
