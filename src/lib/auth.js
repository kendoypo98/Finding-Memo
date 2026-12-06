import { supabase, isolatedClient } from './supabase.js';

const BAD_LOGIN = 'Wrong username or password.';

/** 3-20 letters, numbers, dots, underscores or dashes. A username is chosen, never a student number. */
export const USERNAME_RULE = 'Username: 3-20 letters, numbers, dots, underscores or dashes.';
export const isValidUsername = (u) => /^[A-Za-z0-9._-]{3,20}$/.test(String(u || '').trim());

/** The temporary password every new or reset account starts with. People are asked to change it in Settings. */
export const DEFAULT_PASSWORD = 'ncst12345@';

export const ROLES = { admin: 'Admin', supervisor: 'Supervisor', sa: 'Student assistant' };

/** Current account {id, name, username, role, tries} or null. tries is the number of tries left; null = unlimited. */
export async function getProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  let { data, error } = await supabase
    .from('profiles').select('sa_name, student_id, role, tries_left').eq('id', session.user.id).maybeSingle();
  if (error && /tries_left/i.test(error.message || '')) {
    // the roles update (supabase/migrations/006) has not been run yet: keep working the old way
    ({ data, error } = await supabase.from('profiles').select('sa_name, student_id, role').eq('id', session.user.id).maybeSingle());
  }
  if (error) throw new Error(error.message || 'Could not load your profile.'); // a network problem is not a logout
  if (!data) return null;
  const unlimited = data.role !== 'sa';
  return { id: session.user.id, name: data.sa_name, username: data.student_id, role: data.role, tries: unlimited ? null : (data.tries_left ?? 3) };
}

const REGISTRATION_PROBLEMS = {
  sid_taken: 'That username is already taken.',
  name_taken: 'That S.A name already has an account. Log in instead, or ask the admin to reset your password.',
  setup_code_required: 'This is the first account (the admin). Enter the admin setup code.',
  bad_setup_code: 'That admin setup code is not correct.',
};

/** True while no account exists yet, so the Create account form should ask for the admin setup code. */
export async function needsSetup() {
  const { data, error } = await supabase.rpc('needs_setup');
  return !error && data === true;
}

/** First run only: while no account exists the first one becomes the admin. Everyone else is created by the admin (createAccount). */
export async function setupAdmin(username, saName, password, adminCode = '') {
  const sid = username.trim();
  const name = saName.trim().replace(/\s+/g, ' ');
  if (!isValidUsername(sid)) throw new Error(USERNAME_RULE);
  if (name.length < 3) throw new Error('Enter your full S.A name.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');

  // ask the database first: a failed sign-up trigger only ever comes back as an unexplained 500
  const { data: verdict, error: checkError } = await supabase.rpc('check_registration', {
    student_id: sid, sa_name: name, admin_code: adminCode.trim(),
  });
  if (!checkError && verdict && verdict !== 'ok') throw new Error(REGISTRATION_PROBLEMS[verdict] || 'Could not create the account.');

  // the login e-mail is a random, private identifier; people log in with their username or name
  const email = `${crypto.randomUUID()}@freever.app`;
  const { data, error } = await supabase.auth.signUp({
    email, password, options: { data: { student_id: sid, sa_name: name, admin_code: adminCode.trim() } },
  });
  if (error) {
    const m = error.message || '';
    if (/profiles_student_id_key|student_id/i.test(m)) throw new Error('That username is already taken.');
    if (/setup code/i.test(m)) throw new Error(REGISTRATION_PROBLEMS.bad_setup_code);
    if (/profiles_sa_name_key|sa_name/i.test(m)) throw new Error('That S.A name already has an account.');
    if (/database error/i.test(m)) throw new Error('Could not create the account. Likely causes: that username or name is already registered, or the latest database updates (supabase/migrations, 003 and 004) have not been run.');
    throw new Error(m);
  }
  if (!data.session) throw new Error('Account created but e-mail confirmation is on. Turn it off in Supabase (Auth > Providers > Email).');
  return getProfile();
}

/** identifier = username or name */
export async function login(identifier, password) {
  const { data: email, error: lookupError } = await supabase.rpc('resolve_login', { identifier: identifier.trim() });
  if (lookupError) throw new Error('Could not reach the server. Check your connection and try again.');
  if (!email) throw new Error(BAD_LOGIN);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/fetch|network/i.test(error.message || '') ? 'Could not reach the server. Check your connection and try again.' : BAD_LOGIN);
  return getProfile();
}

export const logout = () => supabase.auth.signOut();

/** Signed-in user changes their own password. */
export async function changePassword(password) {
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

/** Admin sets a temporary password for a student who is locked out. */
export async function resetPasswordFor(target) {
  const { error } = await supabase.rpc('admin_reset_password', { target: target.trim(), new_password: DEFAULT_PASSWORD });
  if (error) throw new Error(error.message);
}


// ----- accounts (admin) -----

/**
 * Admin creates an account. The database hands out a one-time invite (admin only) and only accepts a new account
 * that carries it, so nobody else can sign up even by calling the API directly.
 */
export async function createAccount({ username, name = '', role }) {
  const password = DEFAULT_PASSWORD;
  const sid = username.trim();
  // a supervisor needs only a username: it is also their display name
  const nm = (role === 'supervisor' ? name.trim() || sid : name).trim().replace(/\s+/g, ' ');
  if (!isValidUsername(sid)) throw new Error(USERNAME_RULE);
  if (nm.length < 3) throw new Error('Enter the full name.');
  if (!['sa', 'supervisor'].includes(role)) throw new Error('Choose Student assistant or Supervisor.');

  const { data: invite, error: inviteError } = await supabase.rpc('admin_create_invite', { sid, nm, r: role });
  if (inviteError) throw new Error(inviteError.message);

  const email = `${crypto.randomUUID()}@freever.app`;
  const { error } = await isolatedClient().auth.signUp({
    email, password, options: { data: { student_id: sid, sa_name: invite.name, invite: invite.code } },
  });
  if (error) {
    if (/database error/i.test(error.message || '')) throw new Error('The account could not be created. Run the latest database updates (supabase/migrations 006 and 007) and try again.');
    throw new Error(error.message);
  }
  return { name: invite.name, role };
}

/** Everyone, for the admin's People list. */
export async function listAccounts() {
  const { data, error } = await supabase.from('profiles').select('id, student_id, sa_name, role, tries_left, created_at').order('sa_name');
  if (error) throw new Error(error.message);
  return data.map((r) => ({ id: r.id, username: r.student_id, name: r.sa_name, role: r.role, tries: r.role === 'sa' ? r.tries_left : null }));
}

/** Admin adds tries to a student assistant (5 pesos each, collected by the admin). Returns the new total. */
export async function addTries(id, amount) {
  const { data, error } = await supabase.rpc('add_tries', { target: id, amount });
  if (error) throw new Error(error.message);
  return data;
}

/** Spends one try. Returns the tries left (null = unlimited). Throws 'no_tries' when none are left. */
export async function useTry() {
  const { data, error } = await supabase.rpc('use_try');
  if (error) throw new Error(/no_tries/.test(error.message || '') ? 'no_tries' : error.message);
  return data < 0 ? null : data;
}

/** Signed-in user changes their own name. Returns the name as saved (the schedule's spelling when it matches). */
export async function changeName(name) {
  const { data, error } = await supabase.rpc('change_my_name', { new_name: name });
  if (error) throw new Error(error.message);
  return data;
}

/** Signed-in user changes their own username. */
export async function changeUsername(username) {
  if (!isValidUsername(username)) throw new Error(USERNAME_RULE);
  const { data, error } = await supabase.rpc('change_my_username', { new_username: username.trim() });
  if (error) throw new Error(error.message);
  return data;
}

/** Admin sets somebody's username (for example to replace a student number). */
export async function setUsername(id, username) {
  if (!isValidUsername(username)) throw new Error(USERNAME_RULE);
  const { data, error } = await supabase.rpc('admin_set_username', { target: id, new_username: username.trim() });
  if (error) throw new Error(error.message);
  return data;
}
