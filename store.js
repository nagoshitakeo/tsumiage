// データの読み書き。Supabase とローカル（デモ）の2実装を同じ形で提供する。

const HOBBY_FIELDS = ['name', 'icon', 'color', 'sort_order', 'archived', 'heat_basis'];
const GOAL_FIELDS = ['hobby_id', 'parent_id', 'title', 'kind', 'period', 'metric', 'target', 'unit', 'input_mode',
  'direction', 'start_value', 'start_date', 'due_date', 'status', 'done_at', 'sort_order', 'unit_price', 'passive_from'];
const RECORD_FIELDS = ['hobby_id', 'day', 'minutes', 'amounts', 'items', 'mood', 'note', 'photo'];
const EVENT_FIELDS = ['hobby_id', 'goal_id', 'kind', 'title', 'detail', 'reason', 'day'];
const BUCKET = 'hobby-photos';

const pick = (obj, keys) => Object.fromEntries(keys.filter(k => k in obj).map(k => [k, obj[k]]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function createStore(url, key) {
  if (!url || !key) return localStore();
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  return supabaseStore(createClient(url, key));
}

function supabaseStore(sb) {
  const check = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };
  // テーブルごとに一覧・保存・削除の3つを用意する
  const table = (name, fields, order) => ({
    async list() {
      let q = sb.from(name).select('*');
      for (const o of order) q = q.order(o);
      return check(await q);
    },
    async save(row) {
      const body = pick(row, fields);
      const q = row.id ? sb.from(name).update(body).eq('id', row.id) : sb.from(name).insert(body);
      return check(await q.select().single());
    },
    async remove(id) {
      check(await sb.from(name).delete().eq('id', id));
    },
  });
  const userId = async () => (await sb.auth.getSession()).data.session?.user?.id;

  return {
    mode: 'supabase',
    async getUser() { return (await sb.auth.getSession()).data.session?.user ?? null; },
    onAuthChange(fn) { sb.auth.onAuthStateChange((_e, s) => fn(s?.user ?? null)); },
    async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) { return !!check(await sb.auth.signUp({ email, password })).session; },
    async signOut() { await sb.auth.signOut(); },

    hobbies: table('hobbies', HOBBY_FIELDS, ['sort_order', 'created_at']),
    goals: table('hobby_goals', GOAL_FIELDS, ['sort_order', 'created_at']),
    records: table('hobby_records', RECORD_FIELDS, ['day', 'created_at']),
    events: table('hobby_events', EVENT_FIELDS, ['day', 'created_at']),

    // 写真：自分のID/ランダム名.jpg に保存し、パスを返す
    async uploadPhoto(blob) {
      const path = `${await userId()}/${uuid()}.jpg`;
      check(await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' }));
      return path;
    },
    // 非公開なので、表示用に期限つきURLをまとめて発行する
    async photoUrls(paths) {
      if (!paths.length) return {};
      const data = check(await sb.storage.from(BUCKET).createSignedUrls(paths, 60 * 60));
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    },
    async deletePhoto(path) {
      check(await sb.storage.from(BUCKET).remove([path]));
    },
  };
}

// デモ：この端末のブラウザ内だけに保存
export function localStore() {
  const KEY = 'ts.local';
  const empty = () => ({ hobbies: [], goals: [], records: [], events: [], photos: {} });
  let db;
  try { db = { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { db = empty(); }
  const commit = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { /* 容量オーバーなどはメモリ上だけで続ける */ }
  };
  const table = (name, fields, sortKey) => ({
    async list() { return [...db[name]].sort(sortKey).map(x => structuredClone(x)); },
    async save(row) {
      const body = pick(row, fields);
      let saved;
      if (row.id) {
        saved = db[name].find(x => x.id === row.id);
        Object.assign(saved, body);
      } else {
        saved = { id: uuid(), created_at: new Date().toISOString(), ...body };
        db[name].push(saved);
      }
      commit();
      return structuredClone(saved);
    },
    async remove(id) {
      db[name] = db[name].filter(x => x.id !== id);
      // 消した趣味・目標にぶら下がるものも合わせて片付ける
      if (name === 'hobbies') for (const t of ['goals', 'records', 'events']) db[t] = db[t].filter(x => x.hobby_id !== id);
      if (name === 'goals') {
        db.goals.forEach(g => { if (g.parent_id === id) g.parent_id = null; });
        db.events.forEach(e => { if (e.goal_id === id) e.goal_id = null; });
      }
      commit();
    },
  });
  const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.created_at || '').localeCompare(b.created_at || '');
  const byDay = (a, b) => a.day.localeCompare(b.day) || (a.created_at || '').localeCompare(b.created_at || '');

  return {
    mode: 'local',
    async getUser() { return { id: 'local' }; },
    onAuthChange() {},
    async signIn() {},
    async signUp() { return true; },
    async signOut() {},
    hobbies: table('hobbies', HOBBY_FIELDS, bySort),
    goals: table('goals', GOAL_FIELDS, bySort),
    records: table('records', RECORD_FIELDS, byDay),
    events: table('events', EVENT_FIELDS, byDay),
    async uploadPhoto(blob) {
      const path = `local/${uuid()}.jpg`;
      db.photos[path] = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      commit();
      return path;
    },
    async photoUrls(paths) { return Object.fromEntries(paths.filter(p => db.photos[p]).map(p => [p, db.photos[p]])); },
    async deletePhoto(path) { delete db.photos[path]; commit(); },
    // テストデータ投入用（デモのみ）
    replaceAll(data) { db = { ...empty(), ...data }; commit(); },
    isEmpty() { return db.hobbies.length === 0; },
  };
}
