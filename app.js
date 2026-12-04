import { createStore } from './store.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import {
  addDays, diffDays, todayStr, dayLabel, shortDay, weekStartOf, monthStartOf, monthEndOf, parseDay, fmtDay,
  fmtMinutes, fmtNum, fmtYen, MOODS, moodEmoji, GOAL_KINDS, quitDay, habitStats, goalProgress, reachStats, isReached, isBetter,
  hobbyBadges, nextBadge, badgeCatalog, summarize, insights, fmtRate, linkSumGoals, heatLevels, heatMetrics, metricValue, itemNames, isMinuteHabit, periodOf, PERIODS,
} from './logic.js';
import { trophies, earnedTrophies, ALL_HOBBY } from './trophies.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// 小さなDOM組み立て：h('div', {class: 'x', onclick}, 子要素...)
function h(tag, attrs, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const pbar = (pct, color) => h('div', { class: 'pbar', style: color ? `--c:${color}` : null }, h('i', { style: `width:${Math.round(pct * 100)}%` }));

const ls = {
  get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無視 */ } },
};

const hasMouse = matchMedia('(pointer: fine)').matches;
const isNarrow = () => matchMedia('(max-width: 700px)').matches;

const state = {
  hobbies: [], goals: [], records: [], events: [],
  photoUrls: new Map(), // path -> { url, at }
  route: { name: 'home' },
  sum: { unit: ls.get('ts.sumUnit', 'week'), anchor: todayStr() },
  tlFilter: null,
  showAllRecords: false,
  showAllInsights: false,
};
let store;

// ---------- データの参照 ----------
const hobbyById = id => state.hobbies.find(x => x.id === id);
const goalsOf = hid => state.goals.filter(g => g.hobby_id === hid);
const recsOf = hid => state.records.filter(r => r.hobby_id === hid);
const activeHobbies = () => state.hobbies.filter(x => !x.archived);
const habitGoalsOf = hid => goalsOf(hid).filter(g => g.kind === 'habit' && g.status === 'active');

// ---------- 起動 ----------
init();
navigator.serviceWorker?.register('sw.js').catch(() => { /* 使えない環境では普通に動く */ });

async function init() {
  try {
    // URL に ?demo を付けると、本番の設定があっても端末内保存のデモモードで動く（動作確認用）
    const demo = new URLSearchParams(location.search).has('demo');
    store = await createStore(demo ? '' : SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (e) {
    document.body.textContent = '読み込みに失敗しました：' + e.message;
    return;
  }
  bindStatic();
  store.onAuthChange(user => { if (!user) showLogin(); });
  if (await store.getUser()) await startApp(); else showLogin();
}

function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
}

async function startApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#demo-note').hidden = store.mode !== 'local';
  $('#seed-item').hidden = store.mode !== 'local';
  $('#logout-item').hidden = store.mode === 'local';
  if (store.mode === 'local' && store.isEmpty()) await loadSeed();
  await loadAll();
  window.addEventListener('hashchange', route);
  route();
}

async function loadSeed() {
  const { buildSeed } = await import('./seed.js');
  store.replaceAll(await buildSeed(todayStr()));
  state.photoUrls.clear();
}

async function loadAll() {
  try {
    [state.hobbies, state.goals, state.records, state.events] = await Promise.all([
      store.hobbies.list(), store.goals.list(), store.records.list(), store.events.list(),
    ]);
  } catch (e) {
    toast('読み込みに失敗しました：' + e.message);
  }
}

// ---------- 画面の切り替え（#/ #/hobby/ID #/summary #/timeline） ----------
function route() {
  const [, a, b] = (location.hash.slice(1) || '/').split('/');
  const next = a === 'hobby' && hobbyById(b) ? { name: 'hobby', id: b }
    : a === 'summary' ? { name: 'summary' }
    : a === 'timeline' ? { name: 'timeline' }
    : a === 'trophies' ? { name: 'trophies' }
    : { name: 'home' };
  const changed = JSON.stringify(next) !== JSON.stringify(state.route);
  state.route = next;
  if (changed) state.showAllRecords = false;
  render(changed);
}

function render(toTop = false) {
  linkSumGoals(state.goals); // 目標の追加・変更のたびに、大目標の量を数える小目標の印を付け直す
  const view = $('#view');
  const scroll = view.scrollTop;
  const tab = state.route.name === 'hobby' || state.route.name === 'trophies' ? 'home' : state.route.name;
  $$('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  const page = state.route.name === 'hobby' ? renderHobby(state.route.id)
    : state.route.name === 'summary' ? renderSummary()
    : state.route.name === 'timeline' ? renderTimeline()
    : state.route.name === 'trophies' ? renderTrophies()
    : renderHome();
  view.replaceChildren(page);
  view.scrollTop = toTop ? 0 : scroll;
  $$('.heat-scroll', view).forEach(s => { s.scrollLeft = s.scrollWidth; }); // 最近の週が見えるように右端から
  hydratePhotos(view);
}

// ---------- 目標の表示用の文言 ----------
function goalInfo(g, recs, today) {
  const p = goalProgress(g, recs, today);
  const nums = [];
  const pills = [];
  const unit = g.unit || '';
  if (g.kind === 'habit') {
    const per = periodOf(g).now;
    nums.push(per, ' ', h('b', null, `${fmtNum(p.value)}/${fmtNum(p.target)}${p.unitLabel}`));
    if (p.met) pills.push(h('span', { class: 'pill ok' }, '✓ 達成'));
    if (p.stage) pills.push(h('span', { class: 'pill' }, `段階「${p.stage.title}」`));
    if (p.streak) pills.push(h('span', { class: 'pill fire' }, `🔥 ${p.streak}${periodOf(g).unit}連続`));
    if (p.best > 1) pills.push(h('span', { class: 'pill' }, `最長 ${p.best}${periodOf(g).unit}`));
    if (p.weekDays) pills.push(h('span', { class: 'pill' }, `今週 ${p.weekMet}/${p.weekDays}日`));
  } else if (g.kind === 'total') {
    nums.push(h('b', null, `${fmtNum(p.value)} / ${fmtNum(p.target)}${unit}`), ` (${Math.round(p.pct * 100)}%)`);
    if (g.status === 'active' && g.due_date) {
      if (p.daysLeft < 0) pills.push(h('span', { class: 'pill late' }, `期限切れ（${shortDay(g.due_date)}）`));
      else if (p.predicted) {
        pills.push(p.onTrack
          ? h('span', { class: 'pill ok' }, `このペースなら ${shortDay(p.predicted)} 達成`)
          : h('span', { class: 'pill late' }, `このペースだと ${shortDay(p.predicted)}（期限 ${shortDay(g.due_date)}）`));
      }
      if (p.daysLeft >= 0) pills.push(h('span', { class: 'pill' }, `あと${p.daysLeft}日・${fmtRate(p.needPerDay, unit)}ペース`));
    }
  } else if (g.kind === 'reach') {
    nums.push(p.value == null ? '未計測' : h('b', null, `${fmtNum(p.value)}${unit}`));
    nums.push(` → 目標 ${fmtNum(p.target)}${unit}`);
    if (p.base != null) nums.push(`（はじめ ${fmtNum(p.base)}）`);
    if (p.best && p.points.length > 1) pills.push(h('span', { class: 'pill' }, `🏅 ベスト ${fmtNum(p.best.value)}${unit}`));
    if (g.status === 'active' && g.due_date) pills.push(h('span', { class: p.daysLeft < 0 ? 'pill late' : 'pill' }, p.daysLeft < 0 ? `期限切れ（${shortDay(g.due_date)}）` : `期限 ${shortDay(g.due_date)}・あと${p.daysLeft}日`));
  } else if (g.kind === 'quit') {
    // 今日の段階と上限、今日の入力、節約の合計、連続
    const t = p.today;
    nums.push('今日 ', h('b', null, t.stage ? `「${t.stage.title}」${fmtNum(t.limit)}${unit}まで` : `${fmtNum(t.limit)}${unit}まで`));
    nums.push(t.amount == null ? '・まだ記録なし' : `・${fmtNum(t.amount)}${unit}（節約${fmtNum(t.saved)}${unit}）`);
    if (t.met) pills.push(h('span', { class: 'pill ok' }, '✓ 今日は達成'));
    pills.push(h('span', { class: 'pill ok' }, `節約 ${fmtNum(p.saved)}${unit}${p.price ? `・${fmtYen(p.yen)}` : ''}`));
    if (p.streak) pills.push(h('span', { class: 'pill fire' }, `🔥 ${p.streak}日連続で守れた`));
    if (p.zeroStreak) pills.push(h('span', { class: 'pill fire' }, `🌿 ${p.zeroStreak}日${unit === '本' ? '吸わなかった' : 'ゼロ'}`));
    if (p.passive) pills.push(h('span', { class: 'pill' }, `放っておくモード（${shortDay(g.passive_from)}〜）`));
  } else if (g.kind === 'stage' && g._habit) {
    // 習慣の段階：期間・その間の目標・達成した期間の数
    const hg = g._habit;
    const per = periodOf(hg);
    const u = hg.metric === 'amount' ? hg.unit || '' : hg.metric === 'days' ? '日' : '分';
    nums.push(`${shortDay(g.start_date)}〜${g.due_date ? shortDay(g.due_date) : ''}`, '・', h('b', null, `${per.label} ${fmtNum(Number(g.target))}${u}`));
    if (p.state === 'future') pills.push(h('span', { class: 'pill' }, `あと${diffDays(today, g.start_date)}日で開始`));
    else {
      pills.push(h('span', { class: 'pill ok' }, `達成 ${p.met}/${p.days}${p.unit}${p.total ? `（全${p.total}${p.unit}）` : ''}`));
      if (p.state === 'current') pills.push(h('span', { class: 'pill fire' }, 'いまの段階'));
      if (p.cleared) pills.push(h('span', { class: 'pill ok' }, '🏁 クリア'));
      if (p.state === 'ended' && !p.cleared) pills.push(h('span', { class: 'pill' }, '終了'));
    }
  } else if (g.kind === 'stage') {
    // 段階：期間・上限・守れた日数
    const range = `${shortDay(g.start_date)}〜${g.due_date ? shortDay(g.due_date) : ''}`;
    nums.push(range, '・1日 ', h('b', null, `${fmtNum(Number(g.target))}${unit}まで`));
    if (p.state === 'future') pills.push(h('span', { class: 'pill' }, `あと${diffDays(today, g.start_date)}日で開始`));
    else {
      pills.push(h('span', { class: p.missing ? 'pill' : 'pill ok' }, `守れた ${p.met}/${p.days}日${p.total ? `（全${p.total}日）` : ''}`));
      if (p.missing) pills.push(h('span', { class: 'pill warn' }, `記録なし ${p.missing}日`));
      if (p.state === 'current') pills.push(h('span', { class: 'pill fire' }, 'いまの段階'));
      if (p.cleared) pills.push(h('span', { class: 'pill ok' }, '🏁 クリア'));
      if (p.state === 'ended' && !p.cleared) pills.push(h('span', { class: 'pill' }, '終了'));
    }
  } else if (g.status === 'active' && g.due_date) {
    const left = diffDays(today, g.due_date);
    pills.push(h('span', { class: left < 0 ? 'pill late' : 'pill' }, left < 0 ? `期限切れ（${shortDay(g.due_date)}）` : `期限 ${shortDay(g.due_date)}・あと${left}日`));
  }
  if (g.status === 'done') pills.unshift(h('span', { class: 'pill ok' }, `🎉 達成 ${g.done_at ? shortDay(g.done_at) : ''}`));
  if (g.status === 'dropped') pills.unshift(h('span', { class: 'pill' }, 'やめた'));
  return { p, nums, pills };
}

// 到達目標の推移の小さなグラフ
function sparkline(g, points, color) {
  if (points.length < 2) return null;
  const W = 300, H = 56, P = 4;
  const t0 = parseDay(points[0].day), t1 = parseDay(todayStr());
  const span = Math.max(1, (t1 - t0) / 86400000);
  const vals = points.map(p => p.value).concat(Number(g.target));
  const min = Math.min(...vals), max = Math.max(...vals), rng = max - min || 1;
  const x = d => P + ((parseDay(d) - t0) / 86400000 / span) * (W - P * 2);
  const y = v => H - P - ((v - min) / rng) * (H - P * 2);
  const pts = points.map(p => `${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  // 横に伸び縮みさせるので文字は入れない（目標値は点線で示す）
  const svg = h('div', { style: `--c:${color}`, title: `点線＝目標 ${fmtNum(Number(g.target))}${g.unit || ''}` });
  svg.innerHTML = `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line class="target" x1="${P}" x2="${W - P}" y1="${y(g.target)}" y2="${y(g.target)}" vector-effect="non-scaling-stroke"></line>
    <polyline class="line" points="${pts}" vector-effect="non-scaling-stroke"></polyline></svg>`;
  return svg;
}

// カレンダーの塗りつぶし（weeks 週ぶん）
function heatmap(hb, recs, weeks, { small = false, months = false } = {}) {
  const today = todayStr();
  const color = hb.color;
  const goals = goalsOf(hb.id);
  const basis = hb.heat_basis || 'auto';
  const levels = heatLevels(goals, recs, basis);
  const metrics = heatMetrics(goals, recs);
  const quit = goals.find(g => g.kind === 'quit');
  // マウスを乗せたときに、その日の時間と量を出す（減らす・やめるは量と節約）
  const tip = day => {
    if (quit && (basis === 'auto' || basis === 'quit')) {
      const q = quitDay(quit, quit._stages || [], recs, day);
      return `${dayLabel(day)} ${q.amount == null ? '記録なし' : `${fmtNum(q.amount)}${quit.unit || ''}・節約${fmtNum(q.saved)}${quit.unit || ''}`}`;
    }
    const rs = recs.filter(r => r.day === day);
    if (!rs.length) return `${dayLabel(day)} -`;
    const parts = metrics.map(m => {
      const v = metricValue(m, rs);
      return v ? (m.goalIds ? `${fmtNum(v)}${m.label}` : fmtMinutes(v)) : null;
    }).filter(Boolean);
    return `${dayLabel(day)} ${parts.join('・') || `${rs.length}件`}`;
  };
  const first = addDays(weekStartOf(today), -7 * (weeks - 1));
  const cells = [];
  const monthLabels = [];
  let prevMonth = null;
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(first, w * 7);
    const m = parseDay(ws).getMonth();
    monthLabels.push(h('span', { style: `width:var(--cell)` }, m !== prevMonth ? `${m + 1}月` : ''));
    prevMonth = m;
    for (let d = 0; d < 7; d++) {
      const day = addDays(ws, d);
      cells.push(h('i', {
        'data-l': levels.get(day) || 0, class: [day > today && 'future', day === today && 'today'].filter(Boolean).join(' ') || null,
        title: day <= today ? tip(day) : null,
      }));
    }
  }
  const grid = h('div', { class: `heat${small ? ' small' : ''}`, style: `--c:${color}` }, cells);
  if (!months) return grid;
  // 濃さの基準を選ぶ（趣味ごとに保存）
  const opts = [
    ['auto', quit ? `自動（節約した${quit.unit || '量'}）` : `自動（${metrics.map(m => m.label).join('・') || '記録した量'}の平均）`],
    ['minutes', '時間（20・40・60分で区切る）'],
    ...metrics.filter(m => m.goalIds).map(m => [m.key, `${m.label}だけ`]),
  ];
  if (!opts.some(([v]) => v === basis)) opts.push([basis, '（今はない量）']);
  const select = h('select', { class: 'heat-basis', onchange: ev => saveHeatBasis(hb, ev.target.value) },
    opts.map(([v, l]) => h('option', { value: v, selected: v === basis }, l)));
  const legend = h('div', { class: 'heat-legend' }, '少', [0, 1, 2, 3, 4].map(l => h('i', { style: `background:${l ? `color-mix(in srgb, ${color} ${[0, 30, 55, 80, 100][l]}%, var(--heat0))` : 'var(--heat0)'}` })), '多',
    h('span', { class: 'spacer' }), h('label', { class: 'hint' }, '濃さの基準 ', select));
  // 月の見出しとマスは同じ枠で一緒に横スクロール（狭い画面ではみ出さない）
  return h('div', { class: 'heat-wrap' },
    h('div', { class: 'heat-scroll' }, h('div', { class: 'heat-months', style: `--cell:${small ? 9 : 11}px` }, monthLabels), grid),
    legend);
}

async function saveHeatBasis(hb, basis) {
  try {
    Object.assign(hb, await store.hobbies.save({ ...hb, heat_basis: basis }));
  } catch (e) {
    toast('保存できませんでした：' + e.message);
  }
  render();
}

// ---------- ホーム ----------
function renderHome() {
  const today = todayStr();
  const hobbies = activeHobbies();
  const page = h('div', { class: 'page' });

  if (!hobbies.length) {
    page.append(h('div', { class: 'card empty' },
      h('p', null, 'まずは趣味を登録しましょう'),
      h('button', { class: 'primary', onclick: openHobbies }, '＋ 趣味を追加')));
    return page;
  }

  // 気づき（遅れ・期限切れ・途切れそうなこと）。×でその日は隠せる
  const dismissed = ls.get('ts.dismiss', {});
  const ins = insights(state.hobbies, state.goals, state.records, today).filter(i => dismissed[i.key] !== today);
  if (ins.length) {
    const shown = state.showAllInsights ? ins : ins.slice(0, 4);
    page.append(h('section', null,
      h('div', { class: 'section-h' }, h('h2', null, '気づき'), h('span', { class: 'hint' }, '見直すきっかけに。×でその日は表示しません')),
      h('div', { class: 'insights' }, shown.map(i => h('div', { class: `insight ${i.level}`, style: `--c:${i.hobby.color}` },
        h('span', { class: 'icon' }, i.hobby.icon),
        h('span', { class: 'text' }, i.text),
        h('span', { class: 'acts' },
          i.action === 'goal'
            ? h('button', { class: 'small', onclick: () => openGoal(i.goal) }, '見直す')
            : h('button', { class: 'small', onclick: () => openRecord({ hobby_id: i.hobby.id }) }, '記録する'),
          h('button', { class: 'small x', title: '今日は表示しない', onclick: () => dismissInsight(i.key) }, '×'))))),
      ins.length > shown.length ? h('button', { class: 'link', onclick: () => { state.showAllInsights = true; render(); } }, `ほか${ins.length - shown.length}件`) : null));
  }

  // 今日の習慣と、減らす・やめる（放っておくモードの日以降は出さない）
  const habits = hobbies.flatMap(hb => habitGoalsOf(hb.id).map(g => ({ hb, g, s: habitStats(g, recsOf(hb.id), today) })));
  const quits = hobbies.flatMap(hb => goalsOf(hb.id).filter(g => g.kind === 'quit' && g.status === 'active' && g.start_date <= today
    && !(g.passive_from && today >= g.passive_from)).map(g => ({ hb, g, t: quitDay(g, g._stages || [], recsOf(hb.id), today) })));
  const metCount = habits.filter(x => x.s.met).length + quits.filter(x => x.t.met).length;
  const total = habits.length + quits.length;
  // 今日まだ記録していない趣味（放っておくモードの減らす・やめるだけの趣味は除く）
  const quietOnly = hb => { const gs = goalsOf(hb.id).filter(g => g.status === 'active'); return gs.length && gs.every(g => (g.kind === 'quit' && g.passive_from && today >= g.passive_from) || g.kind === 'stage'); };
  const notYet = hobbies.filter(hb => !recsOf(hb.id).some(r => r.day === today) && !quietOnly(hb));
  page.append(h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, `今日 ${dayLabel(today)}`), total ? h('span', { class: 'hint' }, `${metCount}/${total} 達成`) : null),
    h('div', { class: 'not-yet' }, notYet.length
      ? [h('span', { class: 'hint' }, '今日まだ：'), notYet.map(hb => h('button', { type: 'button', class: 'small', style: `--c:${hb.color}`, title: `${hb.name}を記録する`, onclick: () => openRecord({ hobby_id: hb.id }) }, `${hb.icon} ${hb.name}`))]
      : h('span', { class: 'check-mark' }, '✓ 今日は全部の趣味を記録しました')),
    // 減らす・やめるは毎日ボタンを押すので上に残す
    quits.length
      ? h('div', { class: 'today-list' },
        quits.map(({ hb, g, t }) => h('div', { class: `habit-row${t.met ? ' met' : ''}`, style: `--c:${hb.color}`, onclick: () => { location.hash = `#/hobby/${hb.id}`; } },
          h('span', { class: 'icon' }, hb.icon),
          h('span', { class: 'name' }, hb.name, h('small', null, t.stage ? `「${t.stage.title}」${fmtNum(t.limit)}${g.unit || ''}まで` : `${fmtNum(t.limit)}${g.unit || ''}まで`)),
          h('span', { class: 'right' }, t.met ? h('span', { class: 'check-mark' }, '✓') : null),
          quitButtons(g, hb, t))))
      : null));

  // 習慣の進み具合の一覧は、あまり見ないので一番下に（下で append）
  const habitSection = h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, '習慣の進み具合'), habits.length ? h('span', { class: 'hint' }, `${habits.filter(x => x.s.met).length}/${habits.length} 達成`) : null),
    habits.length
      ? h('div', { class: 'today-list' },
        habits.map(({ hb, g, s }) => h('div', {
          class: `habit-row${s.met ? ' met' : ''}`, style: `--c:${hb.color}`,
          onclick: () => openRecord({ hobby_id: hb.id }),
        },
        h('span', { class: 'icon' }, hb.icon),
        h('span', { class: 'name' }, hb.name, h('small', null, g.title)),
        h('span', { class: 'right' },
          s.met ? h('span', { class: 'check-mark' }, '✓') : null,
          h('span', null, `${fmtNum(s.value)}/${fmtNum(s.target)}${s.unitLabel}`),
          s.streak ? h('span', { class: 'pill fire' }, `🔥${s.streak}`) : null),
        pbar(Math.min(1, s.value / s.target), hb.color))))
      : h('p', { class: 'hint' }, '習慣の目標（毎日30分など）を作ると、ここに今日の進み具合が出ます'));

  // 趣味ごとのカード
  page.append(h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, '趣味')),
    h('div', { class: 'hobby-grid' }, hobbies.map(hb => hobbyCard(hb, today)))));

  // 最近の達成
  const since = addDays(today, -30);
  const feed = [
    ...state.events.filter(e => (e.kind === 'goal_done' || e.kind === 'best') && e.day >= since)
      .map(e => ({ day: e.day, hb: hobbyById(e.hobby_id), icon: e.kind === 'best' ? '🏅' : '🎉', text: e.title })),
    ...hobbies.flatMap(hb => hobbyBadges(recsOf(hb.id), goalsOf(hb.id), today)
      .filter(b => b.day >= since).map(b => ({ day: b.day, hb, icon: b.icon, text: b.label }))),
    ...earnedTrophies(allTrophies()).filter(t => t.day >= since).map(t => ({ day: t.day, hb: trophyHobby(t.group), icon: t.group.icon, text: `隠しトロフィー「${t.name}」` })),
  ].filter(x => x.hb).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8);
  const tg = allTrophies();
  const tAll = tg.flatMap(g => g.items);
  page.append(h('a', { href: '#/trophies', class: 'card trophy-link' },
    h('span', { class: 'k' }, '🏆'), h('b', null, '隠しトロフィー'), h('span', null, `${tAll.filter(t => t.day).length}/${tAll.length}`), h('span', { class: 'hint' }, '一覧 ›')));
  if (feed.length) {
    page.append(h('section', null,
      h('div', { class: 'section-h' }, h('h2', null, '最近のプチ達成'), h('a', { href: '#/timeline', class: 'hint' }, '年表を見る ›')),
      h('div', { class: 'card feed' }, feed.map(f => h('div', { class: 'feed-item' },
        h('span', { class: 'd' }, shortDay(f.day)), h('span', { class: 'k' }, f.icon),
        h('span', null, `${f.hb.icon} ${f.text}`))))));
  }
  page.append(habitSection);
  return page;
}

function dismissInsight(key) {
  const today = todayStr();
  // 今日以外の古い「×」は捨てる
  const d = Object.fromEntries(Object.entries(ls.get('ts.dismiss', {})).filter(([, day]) => day === today));
  d[key] = today;
  ls.set('ts.dismiss', d);
  render();
}

function hobbyCard(hb, today) {
  const recs = recsOf(hb.id);
  const habits = habitGoalsOf(hb.id).map(g => habitStats(g, recs, today));
  const streak = Math.max(0, ...habits.map(s => s.streak));
  const weekMin = recs.filter(r => r.day >= weekStartOf(today)).reduce((s, r) => s + (r.minutes || 0), 0);
  const goals = goalsOf(hb.id).filter(g => g.status === 'active' && g.kind !== 'habit' && g.kind !== 'stage')
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999')).slice(0, 3);
  const nb = nextBadge(recs);
  return h('div', { class: 'card hobby-card', style: `--c:${hb.color}`, onclick: () => { location.hash = `#/hobby/${hb.id}`; } },
    h('div', { class: 'head' },
      h('span', { class: 'icon' }, hb.icon), h('h3', null, hb.name),
      streak ? h('span', { class: 'pill fire' }, `🔥 ${streak}`) : null,
      h('span', { class: 'pill' }, `今週 ${fmtMinutes(weekMin)}`)),
    heatmap(hb, recs, isNarrow() ? 22 : 18, { small: true }),
    goals.map(g => {
      const { p } = goalInfo(g, recs, today);
      const right = g.kind === 'quit' ? `節約${fmtNum(p.saved)}${g.unit || ''}${p.price ? `・${fmtYen(p.yen)}` : ''}${p.zeroStreak ? `・🌿${p.zeroStreak}日` : ''}`
        : g.kind === 'total' ? `${fmtNum(p.value)}/${fmtNum(p.target)}${g.unit || ''}`
        : g.kind === 'reach' ? `${p.value == null ? '-' : fmtNum(p.value)}→${fmtNum(p.target)}${g.unit || ''}`
        : g.due_date ? `〜${shortDay(g.due_date)}` : '';
      return h('div', { class: 'mini-goal' },
        h('div', { class: 'lbl' }, h('span', null, `${GOAL_KINDS[g.kind].icon} ${g.title}`), h('span', { class: 'hint' }, right)),
        pbar(p.pct, hb.color));
    }),
    nb ? h('div', { class: 'next-badge' }, `次のバッジ：${nb.label}（${nb.rest}）`) : null);
}

// ---------- 趣味の詳細 ----------
function renderHobby(id) {
  const hb = hobbyById(id);
  const today = todayStr();
  const recs = recsOf(id);
  const goals = goalsOf(id);
  const habits = habitGoalsOf(id).map(g => habitStats(g, recs, today));
  const total = recs.reduce((s, r) => s + (r.minutes || 0), 0);
  const weekMin = recs.filter(r => r.day >= weekStartOf(today)).reduce((s, r) => s + (r.minutes || 0), 0);
  const page = h('div', { class: 'page', style: `--c:${hb.color}` });

  page.append(h('div', { class: 'hobby-head' },
    h('a', { href: '#/', class: 'hint' }, '‹ ホーム'),
    h('span', { class: 'icon' }, hb.icon), h('h2', null, hb.name),
    h('span', { class: 'spacer' }),
    h('button', { onclick: () => openGoal(null, { hobby_id: id }) }, '＋ 目標'),
    h('button', { class: 'primary', onclick: () => openRecord({ hobby_id: id }) }, '＋ 記録')));

  const stat = (v, l) => h('div', { class: 'stat' }, h('b', null, v), h('span', null, l));
  const quitGoal = goals.find(g => g.kind === 'quit' && g.status === 'active');
  if (quitGoal) {
    // 減らす・やめるの趣味は、時間ではなく節約と連続を並べる
    const q = goalProgress(quitGoal, recs, today);
    const u = quitGoal.unit || '';
    page.append(h('div', { class: 'stats' },
      stat(`${fmtNum(q.saved)}${u}`, `節約した${u || '量'}`),
      q.price ? stat(fmtYen(q.yen), '節約額') : null,
      stat(`${q.streak}日`, '連続で守れた'),
      stat(`${q.zeroStreak}日`, `連続で${u === '本' ? '吸わなかった' : 'ゼロ'}（最長${q.bestZero}日）`),
      stat(`${new Set(recs.map(r => r.day)).size}日`, '記録した日')));
  } else {
    page.append(h('div', { class: 'stats' },
      stat(fmtMinutes(total), '累計時間'),
      stat(`${new Set(recs.map(r => r.day)).size}日`, '記録した日'),
      stat(fmtMinutes(weekMin), '今週'),
      stat(habits.length ? `${Math.max(...habits.map(s => s.best))}` : '-', '最長連続'),
      stat(`${goals.filter(g => g.status === 'done').length}`, '達成した目標')));
  }

  page.append(h('section', { class: 'card' }, heatmap(hb, recs, isNarrow() ? 22 : 40, { months: true })));

  // 目標（進行中は大目標→小目標の入れ子、終わったものは折りたたみ）
  const active = goals.filter(g => g.status === 'active');
  const closed = goals.filter(g => g.status !== 'active').sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
  const isTop = g => !g.parent_id || !goals.some(p => p.id === g.parent_id && p.status === 'active');
  const tops = active.filter(isTop);
  page.append(h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, '目標'), h('span', { class: 'hint' }, 'タップで編集。変更は年表に残ります')),
    tops.length ? h('div', { class: 'goal-tree' }, tops.map(g => {
      const kids = active.filter(k => k.parent_id === g.id).sort(byPeriod);
      const folded = isFolded(g.id);
      return h('div', { class: 'goal-tree' }, goalCard(g, recs, today, hb, true),
        kids.length && !folded ? h('div', { class: 'children' }, kids.map(k => goalCard(k, recs, today, hb, false))) : null);
    })) : h('p', { class: 'hint' }, 'まだ目標がありません。「＋ 目標」から作れます'),
    closed.length ? h('details', { class: 'closed-goals' }, h('summary', null, `達成・やめた目標（${closed.length}）`),
      h('div', { class: 'goal-tree' }, closed.map(g => goalCard(g, recs, today, hb, false)))) : null));

  // バッジ
  // 取ったものは色付きで日付、まだのものは薄く「あと◯」。種類ごとの次の1つには進捗バー
  const catalog = badgeCatalog(recs, goalsOf(id), today);
  const all = catalog.flatMap(c => c.items);
  page.append(h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, 'バッジ'), h('span', { class: 'hint' }, `${all.filter(b => b.day).length}/${all.length} 獲得`)),
    h('div', { class: 'card badge-catalog' }, catalog.map(c => h('div', { class: 'badge-group' },
      h('div', { class: 'badge-group-h' }, `${c.icon} ${c.title}`, h('span', { class: 'hint' }, `${c.items.filter(b => b.day).length}/${c.items.length}`)),
      h('div', { class: 'badges' }, c.items.map(b => h('span', { class: `badge-chip${b.day ? '' : ' locked'}`, title: b.day ? `${dayLabel(b.day)} に獲得` : b.rest },
        h('b', null, b.label),
        h('small', null, b.day ? shortDay(b.day) : b.rest),
        b.ratio != null ? pbar(Math.min(1, b.ratio), hb.color) : null))))))));

  // この趣味の隠しトロフィー
  const myTrophies = allTrophies().filter(g => g.hobby === id);
  if (myTrophies.length) {
    const ts = myTrophies.flatMap(g => g.items);
    page.append(h('section', null,
      h('div', { class: 'section-h' }, h('h2', null, '隠しトロフィー'), h('span', { class: 'hint' }, `${ts.filter(t => t.day).length}/${ts.length} 獲得`), h('a', { href: '#/trophies', class: 'hint' }, '全体も見る ›')),
      trophyGroups(myTrophies)));
  }

  // 記録
  const sorted = [...recs].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at || '').localeCompare(a.created_at || ''));
  const shown = state.showAllRecords ? sorted : sorted.slice(0, 20);
  page.append(h('section', null,
    h('div', { class: 'section-h' }, h('h2', null, '記録'), h('span', { class: 'hint' }, `${recs.length}件`)),
    shown.length ? h('div', { class: 'records' }, shown.map(r => recordItem(r, hb))) : h('p', { class: 'hint' }, 'まだ記録がありません'),
    sorted.length > shown.length ? h('button', { class: 'link', onclick: () => { state.showAllRecords = true; render(); } }, `すべて表示（あと${sorted.length - shown.length}件）`) : null));

  // この趣味の年表
  const items = timelineItems(id).slice(0, 12);
  if (items.length) {
    page.append(h('section', null,
      h('div', { class: 'section-h' }, h('h2', null, '年表'), h('a', { href: '#/timeline', class: 'hint', onclick: () => { state.tlFilter = id; } }, 'すべて見る ›')),
      h('div', { class: 'tl' }, items.map(tlItem))));
  }
  return page;
}

// 減らす・やめるの「今日」のボタン：達成（上限まで＝その本数で記録）／本数を入れる。記録済みなら内容と「直す」
function quitButtons(g, hb, t) {
  const unit = g.unit || '';
  const stop = ev => ev.stopPropagation();
  if (t.amount != null && !(g.passive_from && t.day >= g.passive_from && !recsOf(hb.id).some(r => r.day === t.day))) {
    const rec = recsOf(hb.id).filter(r => r.day === t.day && r.amounts?.[g.id] != null).pop();
    return h('div', { class: 'quit-btns', onclick: stop },
      h('span', { class: t.met ? 'check-mark' : 'hint' }, t.met ? `✓ 今日は記録済み（${fmtNum(t.amount)}${unit}）` : `今日は ${fmtNum(t.amount)}${unit}（上限 ${fmtNum(t.limit)}${unit}）`),
      rec ? h('button', { type: 'button', class: 'small', onclick: () => openRecord({ record: rec }) }, '直す') : null);
  }
  return h('div', { class: 'quit-btns', onclick: stop },
    h('button', { type: 'button', class: 'primary small', onclick: () => quickQuit(g, hb, t.limit) },
      t.limit === 0 ? '✓ 今日は0で達成' : `✓ 達成（${fmtNum(t.limit)}${unit}以内）`),
    h('button', { type: 'button', class: 'small', onclick: () => openRecord({ hobby_id: hb.id }) }, `${unit || '量'}を入れる`));
}

// 「達成」は、今日の上限まで（=上限の量）で記録する。実際に少なかった日は「量を入れる」で
async function quickQuit(g, hb, limit) {
  const day = todayStr();
  const before = snapshot(hb.id, day);
  try {
    const saved = await store.records.save({ hobby_id: hb.id, day, minutes: null, amounts: { [g.id]: limit }, mood: null, note: null, photo: null });
    state.records.push(saved);
    await afterRecord(saved, before);
    render();
  } catch (e) {
    toast('保存できませんでした：' + e.message);
  }
}

// 子の目標（段階・小目標）は開始日→終了日の順
const byPeriod = (a, b) => (a.start_date || '').localeCompare(b.start_date || '') || (a.due_date || '9999').localeCompare(b.due_date || '9999');

function goalCard(g, recs, today, hb, big) {
  const { p, nums, pills } = goalInfo(g, recs, today);
  const kids = state.goals.filter(k => k.parent_id === g.id);
  // 段階は status ではなく「期間を最後まで守れたか」で数える
  const isQuit = g.kind === 'quit';
  const hasStages = isQuit || g.kind === 'habit'; // 子は「段階」
  const kidsDone = g.kind === 'quit' ? (p.stageResults || []).filter(r => r.cleared).length
    : g.kind === 'habit' ? kids.filter(k => goalProgress(k, recs, today).cleared).length
    : kids.filter(k => k.status === 'done').length;
  const card = h('div', { class: `goal${big ? ' big' : ''} ${g.status}`, style: `--c:${hb.color}`, onclick: () => openGoal(g) },
    h('div', { class: 'top' },
      h('span', { class: 'kind', title: GOAL_KINDS[g.kind].label }, GOAL_KINDS[g.kind].icon),
      h('span', { class: 'title' }, g.title),
      g.kind === 'check' && g.status !== 'dropped' ? h('button', {
        class: `check-btn${g.status === 'done' ? ' on' : ''}`, title: g.status === 'done' ? '未達成に戻す' : '達成にする',
        onclick: ev => { ev.stopPropagation(); setGoalStatus(g, g.status === 'done' ? 'active' : 'done'); },
      }, '✓') : null,
      big && kids.some(k => k.status === 'active') ? h('button', {
        class: 'small', title: isFolded(g.id) ? '小目標を開く' : '小目標をたたむ',
        onclick: ev => { ev.stopPropagation(); toggleFold(g.id); },
      }, `${isFolded(g.id) ? '▸' : '▾'} ${hasStages ? '段階' : '小目標'} ${kids.filter(k => k.status === 'active').length}`) : null,
      big && g.status === 'active' ? h('button', { class: 'small', onclick: ev => { ev.stopPropagation(); openGoal(null, { hobby_id: g.hobby_id, parent_id: g.id }); } }, hasStages ? '＋段階' : '＋小目標') : null),
    g.kind !== 'check' ? pbar(p.pct, hb.color) : null,
    h('div', { class: 'nums' }, nums, kids.length ? h('span', null, hasStages ? `段階 ${kidsDone}/${kids.length} クリア` : `小目標 ${kidsDone}/${kids.length} 達成`) : null, pills),
    isQuit && g.status === 'active' && !p.passive ? quitButtons(g, hb, p.today) : null);
  if (g.kind === 'reach') card.append(sparkline(g, p.points, hb.color) || '');
  return card;
}

// 小目標の開閉（たたんだ大目標のIDを端末に覚えておく）
const isFolded = id => ls.get('ts.folded', []).includes(id);
function toggleFold(id) {
  const s = new Set(ls.get('ts.folded', []));
  if (s.has(id)) s.delete(id); else s.add(id);
  ls.set('ts.folded', [...s]);
  render();
}

function recordItem(r, hb) {
  const amts = Object.entries(r.amounts || {}).map(([gid, v]) => {
    const g = state.goals.find(x => x.id === gid);
    if (!g) return null;
    const adds = (g.kind === 'total' && g.input_mode !== 'total') || g.kind === 'habit';
    const sign = adds ? '+' : '';
    return h('span', { class: 'pill' }, `${g.title}：${sign}${fmtNum(Number(v))}${g.unit || (isMinuteHabit(g) ? '分' : '')}`);
  });
  return h('div', { class: 'rec', onclick: () => openRecord({ record: r }) },
    h('div', { class: 'h' }, h('b', null, dayLabel(r.day)), r.minutes ? h('span', null, fmtMinutes(r.minutes)) : null, r.mood ? h('span', null, moodEmoji(r.mood)) : null,
      state.route.name !== 'hobby' ? h('span', { class: 'hint' }, `${hb.icon} ${hb.name}`) : null),
    amts.some(Boolean) ? h('div', { class: 'amts' }, amts) : null,
    r.items?.length ? h('div', { class: 'items', style: `--c:${hb.color}` }, r.items.map(it => {
      const g = it.goal_id && state.goals.find(x => x.id === it.goal_id);
      return h('span', { class: 'pill', title: g ? `「${g.title}」の内訳` : '目標なし（履歴）' }, itemText(it), g ? h('small', { class: 'hint' }, ` → ${g.title}`) : null);
    })) : null,
    r.note ? h('div', { class: 'note' }, r.note) : null,
    r.photo ? photoImg(r, hb) : null);
}

const itemText = it => `${it.name}${it.value != null && it.value !== '' ? ` ${fmtNum(Number(it.value))}${it.unit || ''}` : ''}`;

function photoImg(r, hb) {
  return h('img', { class: 'thumb', 'data-photo': r.photo, alt: '', loading: 'lazy',
    onclick: ev => { ev.stopPropagation(); openPhoto(r, hb); } });
}

// ---------- 年表 ----------
const TL_ICONS = { goal_created: '🚩', goal_changed: '✏️', goal_done: '🎉', best: '🏅', goal_dropped: '🍂', goal_reopened: '↩️' };

function timelineItems(hobbyId) {
  const today = todayStr();
  const hobbies = hobbyId ? [hobbyById(hobbyId)] : state.hobbies;
  const items = [
    ...state.events.filter(e => !hobbyId || e.hobby_id === hobbyId).map(e => ({
      day: e.day, at: e.created_at || '', hb: hobbyById(e.hobby_id), icon: TL_ICONS[e.kind] || '・', title: e.title,
      detail: e.detail, reason: e.reason, big: e.kind === 'goal_done' || e.kind === 'best',
    })),
    ...hobbies.flatMap(hb => hobbyBadges(recsOf(hb.id), goalsOf(hb.id), today)
      .map(b => ({ day: b.day, at: '', hb, icon: b.icon, title: `バッジ「${b.label}」`, big: true }))),
    ...earnedTrophies(allTrophies()).filter(t => !hobbyId || t.group.hobby === hobbyId)
      .map(t => ({ day: t.day, at: '', hb: trophyHobby(t.group), icon: t.group.icon, title: `隠しトロフィー「${t.name}」`, big: true })),
  ];
  return items.filter(x => x.hb).sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
}

function tlItem(x) {
  return h('div', { class: `tl-item${x.big ? ' big' : ''}`, style: `--c:${x.hb.color}` },
    h('div', { class: 'top' }, h('span', { class: 'd' }, dayLabel(x.day)), h('span', null, x.icon), h('b', null, x.title), h('span', { class: 'hint' }, `${x.hb.icon} ${x.hb.name}`)),
    x.detail ? h('div', { class: 'detail' }, x.detail) : null,
    x.reason ? h('div', { class: 'reason' }, x.reason) : null);
}

function renderTimeline() {
  const page = h('div', { class: 'page' });
  const f = state.tlFilter && hobbyById(state.tlFilter) ? state.tlFilter : null;
  page.append(h('div', { class: 'section-h' }, h('h2', null, '年表'), h('span', { class: 'hint' }, '目標を立てた・変えた・達成した・自己ベスト・バッジ')));
  page.append(h('div', { class: 'filter' },
    h('button', { class: f ? null : 'on', onclick: () => { state.tlFilter = null; render(); } }, 'すべて'),
    state.hobbies.map(hb => h('button', { class: f === hb.id ? 'on' : null, onclick: () => { state.tlFilter = hb.id; render(); } }, `${hb.icon} ${hb.name}`))));
  const items = timelineItems(f);
  if (!items.length) { page.append(h('p', { class: 'empty' }, 'まだ何もありません')); return page; }
  const byMonth = new Map();
  for (const x of items) {
    const k = x.day.slice(0, 7);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k).push(x);
  }
  for (const [k, xs] of byMonth) {
    const [y, m] = k.split('-');
    page.append(h('section', { class: 'tl-month' }, h('h3', null, `${y}年${Number(m)}月`), h('div', { class: 'tl' }, xs.map(tlItem))));
  }
  return page;
}

// ---------- サマリ ----------
function sumRange() {
  const { unit, anchor } = state.sum;
  if (unit === 'week') { const s = weekStartOf(anchor); return [s, addDays(s, 6), `${shortDay(s)} 〜 ${shortDay(addDays(s, 6))}`]; }
  if (unit === 'month') { const d = parseDay(anchor); return [monthStartOf(anchor), monthEndOf(anchor), `${d.getFullYear()}年${d.getMonth() + 1}月`]; }
  if (unit === 'year') { const y = anchor.slice(0, 4); return [`${y}-01-01`, `${y}-12-31`, `${y}年`]; }
  const first = state.records.reduce((m, r) => (r.day < m ? r.day : m), todayStr());
  return [first, todayStr(), '全期間'];
}

function moveSum(step) {
  const { unit, anchor } = state.sum;
  const d = parseDay(anchor);
  if (unit === 'week') state.sum.anchor = addDays(anchor, step * 7);
  else if (unit === 'month') state.sum.anchor = fmtDay(new Date(d.getFullYear(), d.getMonth() + step, 1));
  else if (unit === 'year') state.sum.anchor = fmtDay(new Date(d.getFullYear() + step, 0, 1));
  render();
}

// 期間内の時間を、日別（週・月）か月別（年・全期間）の積み上げ棒グラフに
function sumChart(from, to, hobbies) {
  const byMonth = state.sum.unit === 'year' || state.sum.unit === 'all';
  const buckets = [];
  if (byMonth) {
    for (let d = monthStartOf(from); d <= to; d = fmtDay(new Date(parseDay(d).getFullYear(), parseDay(d).getMonth() + 1, 1))) {
      buckets.push({ from: d, to: monthEndOf(d), label: `${parseDay(d).getMonth() + 1}月` });
    }
  } else {
    for (let d = from; d <= to; d = addDays(d, 1)) buckets.push({ from: d, to: d, label: state.sum.unit === 'week' ? dayLabel(d).slice(-3) : String(parseDay(d).getDate()) });
  }
  const data = buckets.map(b => hobbies.map(hb => state.records.filter(r => r.hobby_id === hb.id && r.day >= b.from && r.day <= b.to).reduce((s, r) => s + (r.minutes || 0), 0)));
  // 目盛りがきりのいい時間になるよう、最大値を偶数時間に切り上げる
  const max = Math.ceil(Math.max(60, ...data.map(xs => xs.reduce((a, c) => a + c, 0))) / 120) * 120;
  const W = 640, H = 160, L = 30, B = 18, bw = (W - L) / buckets.length;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
  for (const f of [0.5, 1]) {
    const y = H - B - (H - B - 6) * f;
    svg += `<line class="grid" x1="${L}" x2="${W}" y1="${y}" y2="${y}"></line><text x="0" y="${y + 3}">${Math.round(max * f / 60)}h</text>`;
  }
  buckets.forEach((b, i) => {
    let acc = 0;
    hobbies.forEach((hb, j) => {
      const v = data[i][j];
      if (!v) return;
      const hgt = (H - B - 6) * v / max;
      const y = H - B - (H - B - 6) * acc / max - hgt;
      svg += `<rect x="${L + i * bw + bw * 0.15}" y="${y}" width="${bw * 0.7}" height="${hgt}" fill="${hb.color}"><title>${b.label} ${hb.name} ${fmtMinutes(v)}</title></rect>`;
      acc += v;
    });
    const every = buckets.length > 16 ? Math.ceil(buckets.length / 10) : 1;
    if (i % every === 0) svg += `<text x="${L + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${b.label}</text>`;
  });
  const wrap = h('div', { class: 'card' });
  wrap.innerHTML = svg + '</svg>';
  return wrap;
}

function renderSummary() {
  const [from, to, label] = sumRange();
  const s = summarize(state.hobbies, state.records, state.events, from, to, state.goals, todayStr());
  const page = h('div', { class: 'page' });
  const unit = state.sum.unit;
  page.append(h('div', { class: 'period-bar' },
    h('div', { class: 'seg' }, [['week', '週'], ['month', '月'], ['year', '年'], ['all', '全期間']].map(([u, l]) =>
      h('button', { class: unit === u ? 'on' : null, onclick: () => { state.sum.unit = u; ls.set('ts.sumUnit', u); render(); } }, l))),
    h('span', { class: 'spacer' }),
    unit !== 'all' ? h('button', { class: 'icon', onclick: () => moveSum(-1) }, '‹') : null,
    h('span', { class: 'label' }, label),
    unit !== 'all' ? h('button', { class: 'icon', onclick: () => moveSum(1) }, '›') : null,
    unit !== 'all' ? h('button', { onclick: () => { state.sum.anchor = todayStr(); render(); } }, '今') : null));

  page.append(h('div', { class: 'stats' },
    h('div', { class: 'stat' }, h('b', null, fmtMinutes(s.minutes)), h('span', null, '合計時間')),
    h('div', { class: 'stat' }, h('b', null, `${s.days}日`), h('span', null, '記録した日')),
    h('div', { class: 'stat' }, h('b', null, `${s.done}`), h('span', null, '達成した目標')),
    h('div', { class: 'stat' }, h('b', null, `${s.bests}`), h('span', null, '自己ベスト'))));

  const activeRows = s.rows.filter(r => r.count || r.done.length || r.quits.some(q => q.saved));
  page.append(sumChart(from, to, state.hobbies));

  if (activeRows.length) {
    const maxMin = Math.max(1, ...activeRows.map(r => r.minutes));
    page.append(h('div', { class: 'card', style: 'display:grid;gap:8px' }, activeRows.map(r => h('div', { class: 'hbar', style: `--c:${r.hobby.color}` },
      h('span', null, `${r.hobby.icon} ${r.hobby.name}`), pbar(r.minutes / maxMin, r.hobby.color), h('span', { class: 'hint' }, `${fmtMinutes(r.minutes)}・${r.days}日`)))));
  }

  for (const r of activeRows) {
    const photos = state.records.filter(x => x.hobby_id === r.hobby.id && x.day >= from && x.day <= to && x.photo).slice(-12);
    page.append(h('section', { class: 'card sum-hobby', style: `--c:${r.hobby.color}` },
      h('div', { class: 'head' }, h('span', null, r.hobby.icon), h('h3', null, r.hobby.name), h('span', { class: 'pill' }, fmtMinutes(r.minutes)), h('span', { class: 'pill' }, `${r.days}日`)),
      r.quits.map(q => h('div', null, `🚭 ${q.goal.title}：節約 `, h('b', null, `${fmtNum(q.saved)}${q.goal.unit || ''}${q.yen ? `・${fmtYen(q.yen)}` : ''}`), `（守れた日 ${q.met}/${q.days}日）`)),
      r.moods.some(Boolean) ? h('div', { class: 'mood-dist' }, '気分', MOODS.map(([v, e]) => r.moods[5 - v] ? h('span', null, `${e}×${r.moods[5 - v]}`) : null)) : null,
      r.done.length ? h('div', null, r.done.map(e => h('div', null, `🎉 ${shortDay(e.day)} ${e.title}`))) : null,
      r.bests.length ? h('div', null, r.bests.map(e => h('div', null, `🏅 ${shortDay(e.day)} ${e.title}`))) : null,
      r.items.length ? h('div', { class: 'items', style: `--c:${r.hobby.color}` }, h('span', { class: 'hint' }, '内訳'),
        r.items.map(it => h('span', { class: 'pill', title: `${it.days.size}日` }, `${it.name} ${it.value ? fmtNum(it.value) + it.unit : `${it.days.size}日`}`))) : null,
      r.notes.length ? h('div', { class: 'sum-notes' }, r.notes.slice(-5).reverse().map(x => h('div', null, `${shortDay(x.day)} ${moodEmoji(x.mood)} ${x.note}`))) : null,
      photos.length ? h('div', { class: 'photo-strip' }, photos.map(x => photoImg(x, r.hobby))) : null));
  }
  const rest = s.rows.filter(r => !r.count && !r.done.length && !r.quits.some(q => q.saved) && !r.hobby.archived);
  if (rest.length) page.append(h('p', { class: 'hint' }, `お休み：${rest.map(r => `${r.hobby.icon}${r.hobby.name}`).join('、')}`));
  if (!activeRows.length) page.append(h('p', { class: 'empty' }, 'この期間の記録はありません'));
  return page;
}

// ---------- 写真 ----------
async function hydratePhotos(root) {
  const imgs = $$('img[data-photo]', root).filter(i => !i.getAttribute('src'));
  const fresh = p => { const c = state.photoUrls.get(p); return c && Date.now() - c.at < 50 * 60 * 1000; };
  const need = [...new Set(imgs.map(i => i.dataset.photo))].filter(p => !fresh(p));
  if (need.length) {
    try {
      const urls = await store.photoUrls(need);
      for (const [p, url] of Object.entries(urls)) state.photoUrls.set(p, { url, at: Date.now() });
    } catch { /* 表示できないだけなので無視 */ }
  }
  for (const i of imgs) { const c = state.photoUrls.get(i.dataset.photo); if (c) i.src = c.url; }
}

// 長い辺1280px・画質60%のJPGに縮める
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('画像を読み込めませんでした'));
      i.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(res, 'image/jpeg', 0.6));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openPhoto(r, hb) {
  const c = state.photoUrls.get(r.photo);
  $('#photo-big').src = c?.url || '';
  $('#photo-cap').textContent = `${hb.icon} ${hb.name}　${dayLabel(r.day)}${r.note ? `　${r.note}` : ''}`;
  openDialog($('#photo-dlg'));
}

// ---------- 記録ダイアログ ----------
const recordDlg = $('#record-dlg');
const recordForm = $('#record-form');
let rec = null; // 編集中の状態 { record, hobbyId, mood, photoBlob, photoPath, removedPhoto }

function renderStamps(container, initial, onChange) {
  let value = initial ?? null;
  const mark = () => $$('button', container).forEach(b => b.classList.toggle('on', Number(b.dataset.v) === value));
  container.replaceChildren(...MOODS.map(([v, e]) => h('button', { type: 'button', 'data-v': v, onclick: () => { value = value === v ? null : v; mark(); onChange?.(value); } }, e)));
  mark();
  return () => value;
}

// 同じ趣味・同じ日の記録（1日1件にまとめる。昔の記録で複数あるときは最後のもの）
const sameDayRecord = (hobbyId, day) => recsOf(hobbyId).filter(r => r.day === day).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '')).pop() || null;

function openRecord({ record = null, hobby_id = null } = {}) {
  const hobbies = activeHobbies();
  if (!hobbies.length) { openHobbies(); return; }
  let hobbyId = record?.hobby_id || hobby_id || (state.route.name === 'hobby' ? state.route.id : ls.get('ts.lastHobby', hobbies[0].id));
  if (!hobbyById(hobbyId)) hobbyId = hobbies[0].id;
  fillRecord(record, hobbyId, record?.day || todayStr());
  openDialog(recordDlg);
}

// ＋記録で開いたとき（auto）は、選んだ趣味・日付にもう記録があればそれを開いて書き足す形にする
function fillRecord(record, hobbyId, day, auto = !record) {
  if (auto && !record) record = sameDayRecord(hobbyId, day);
  rec = {
    record, auto, hobbyId,
    photoBlob: null, photoPath: record?.photo || null, removedPhoto: null,
  };
  $('#record-title').textContent = record ? (auto ? `${dayLabel(day)}の記録に書き足す` : '記録を直す') : '記録する';
  recordForm.day.value = day;
  recordForm.minutes.value = record?.minutes ?? '';
  recordForm.note.value = record?.note || '';
  $('#record-msg').textContent = '';
  $('#record-del').hidden = !record;
  rec.getMood = renderStamps($('#record-moods'), record?.mood);
  $('#minute-quick').replaceChildren(...[15, 30, 45, 60, 90].map(m => h('button', { type: 'button', onclick: () => { recordForm.minutes.value = m; recordForm.minutes.dataset.manual = '1'; } }, `${m}`)));
  // 保存済みの時間が目標ごとの分の合計と違うなら、自分で入れた時間とみなす
  const minuteSum = Object.entries(record?.amounts || {}).filter(([id]) => isMinuteHabit(state.goals.find(g => g.id === id))).reduce((s, [, v]) => s + Number(v), 0);
  recordForm.minutes.dataset.manual = record?.minutes != null && record.minutes !== minuteSum ? '1' : '';
  renderRecordHobbies();
  $('#record-goals').replaceChildren(); // 前回開いたときの入力を持ち越さない
  renderRecordGoals();
  $('#record-items').replaceChildren();
  for (const it of record?.items || []) addItemRow(it);
  renderItemSuggestions();
  showPhotoPreview();
}

function renderRecordHobbies() {
  const list = state.hobbies.filter(x => !x.archived || x.id === rec.hobbyId);
  $('#record-hobbies').replaceChildren(...list.map(hb => h('button', {
    type: 'button', class: hb.id === rec.hobbyId ? 'on' : null, style: `--c:${hb.color}`,
    onclick: () => {
      if (rec.auto) { fillRecord(null, hb.id, recordForm.day.value || todayStr()); return; }
      rec.hobbyId = hb.id;
      renderRecordHobbies();
      renderRecordGoals();
      renderItemSuggestions();
      $$('.item-row').forEach(row => fillItemGoalSelect($('.i-goal', row)));
      syncGoalInputs();
    },
  }, `${hb.icon} ${hb.name}`)));
}

// ---------- 内訳（名前・数値・単位・どの目標の内訳か） ----------
// 名前の候補は、その趣味の過去の記録から（よく使う順）。候補の名前を入れると前回の単位と目標が入る
const knownItems = () => itemNames(recsOf(rec.hobbyId));
// 内訳にできる目標：量を足していくもの（積み上げの「足す」、量で数える習慣）。期間で数える小目標は大目標の側で
const linkableGoals = () => goalsOf(rec.hobbyId).filter(g => g.status === 'active' && !g._sumFrom
  && ((g.kind === 'total' && g.input_mode !== 'total') || (g.kind === 'habit' && g.metric === 'amount')));

function fillItemGoalSelect(sel, goalId = sel.value) {
  const goals = linkableGoals();
  sel.replaceChildren(h('option', { value: '' }, '履歴'), ...goals.map(g => h('option', { value: g.id }, g.title)));
  sel.value = goals.some(g => g.id === goalId) ? goalId : '';
  sel.hidden = !goals.length;
}

function addItemRow({ name = '', value = '', unit = '', goal_id = null } = {}, focus = null) {
  const nameIn = h('input', { type: 'text', class: 'i-name', list: 'item-names', maxlength: 30, placeholder: '名前（例：プッシュアップ）', value: name, autocomplete: 'off' });
  const valueIn = h('input', { type: 'number', class: 'i-value', step: 'any', inputmode: 'decimal', placeholder: '数値', value: value ?? '' });
  const unitIn = h('input', { type: 'text', class: 'i-unit', maxlength: 10, placeholder: '単位', value: unit || '', autocomplete: 'off' });
  const goalSel = h('select', { class: 'i-goal', title: 'どの目標の内訳か' });
  fillItemGoalSelect(goalSel, goal_id);
  // 単位を自分で直していなければ、名前に合わせて自動で入れ替える
  unitIn.dataset.auto = unit ? '' : '1';
  unitIn.addEventListener('input', () => { unitIn.dataset.auto = ''; });
  nameIn.addEventListener('input', () => {
    const k = knownItems().find(x => x.name === nameIn.value.trim());
    if (!k) return;
    if (unitIn.dataset.auto || !unitIn.value) { unitIn.value = k.unit; unitIn.dataset.auto = '1'; }
    fillItemGoalSelect(goalSel, k.goal_id); // 前回と同じ目標の内訳に
    syncGoalInputs();
  });
  valueIn.addEventListener('input', syncGoalInputs);
  goalSel.addEventListener('change', syncGoalInputs);
  const row = h('div', { class: 'item-row' }, nameIn, valueIn, unitIn, goalSel,
    h('button', { type: 'button', class: 'x', title: 'この行を消す', onclick: () => { row.remove(); syncGoalInputs(); } }, '×'));
  $('#record-items').append(row);
  syncGoalInputs();
  if (focus === 'name') nameIn.focus();
  if (focus === 'value') valueIn.focus();
  return row;
}

// 内訳がひもづいている目標は、その合計を自動で入れて手入力できないようにする（同じ量の二度入力を防ぐ）
function syncGoalInputs() {
  const sums = new Map();
  for (const row of $$('.item-row', recordForm)) {
    const gid = $('.i-goal', row).value;
    if (!gid || !$('.i-name', row).value.trim()) continue;
    sums.set(gid, (sums.get(gid) || 0) + (Number($('.i-value', row).value) || 0));
  }
  for (const input of $$('[data-goal]', recordForm)) {
    const hint = input.closest('.rg').querySelector('.auto-hint');
    if (sums.has(input.dataset.goal)) {
      input.value = sums.get(input.dataset.goal) || '';
      input.readOnly = true;
      input.classList.add('auto');
      if (hint) hint.hidden = false;
    } else if (input.classList.contains('auto')) {
      input.value = '';
      input.readOnly = false;
      input.classList.remove('auto');
      if (hint) hint.hidden = true;
    }
  }
}

function renderItemSuggestions() {
  const known = knownItems();
  $('#item-names').replaceChildren(...known.map(k => h('option', { value: k.name }, k.unit)));
  $('#item-quick').replaceChildren(...known.slice(0, 8).map(k => h('button', {
    type: 'button', class: 'small', title: `前回の単位：${k.unit || 'なし'}`,
    onclick: () => addItemRow({ name: k.name, unit: k.unit, goal_id: k.goal_id }, hasMouse ? 'value' : null),
  }, `${k.name}${k.unit ? `（${k.unit}）` : ''}`)));
}

$('#item-add').addEventListener('click', () => addItemRow({}, hasMouse ? 'name' : null));

const collectItems = () => $$('.item-row', recordForm).map(row => ({
  name: $('.i-name', row).value.trim(),
  value: $('.i-value', row).value === '' ? null : Number($('.i-value', row).value),
  unit: $('.i-unit', row).value.trim() || null,
  goal_id: $('.i-goal', row).value || null,
})).filter(it => it.name);

// その趣味の積み上げ・到達・やめる・習慣（量・時間）の目標ごとに、量や測定値の入力欄を出す
const takesAmount = g => g.kind === 'total' || g.kind === 'reach' || g.kind === 'quit' || (g.kind === 'habit' && g.metric !== 'days');

function renderRecordGoals() {
  const saved = rec.record?.hobby_id === rec.hobbyId ? rec.record.amounts || {} : {};
  // 日付を変えて描き直すときは、入力途中の値を残す
  const typed = Object.fromEntries($$('[data-goal]', recordForm).map(i => [i.dataset.goal, i.value]));
  const amounts = { ...saved, ...typed };
  const recs = recsOf(rec.hobbyId).filter(r => r.id !== rec.record?.id);
  const day = recordForm.day.value || todayStr();
  // 大目標の量・測定値で動く小目標は、大目標の欄に入れれば済むので欄を出さない
  const goals = goalsOf(rec.hobbyId).filter(g => takesAmount(g) && (g.status === 'active' || amounts[g.id] != null)
    && !((g._sumFrom || g._measureFrom) && amounts[g.id] == null));
  $('#record-goals').replaceChildren(...goals.map(g => {
    let hint;
    if (g.kind === 'quit') {
      const t = quitDay(g, g._stages || [], recs, day);
      hint = `この日の量を入力・上限 ${fmtNum(t.limit)}${g.unit || ''}${t.stage ? `（「${t.stage.title}」）` : ''}・基準 ${fmtNum(Number(g.target))}${g.unit || ''}。ゼロの日は 0`;
    } else if (g.kind === 'habit') {
      const s = habitStats(g, recs, day);
      hint = isMinuteHabit(g)
        ? `やった分数を入力・${periodOf(g).this} ${fmtNum(s.value)}/${fmtNum(s.target)}分（上の「やった時間」に合計が自動で入ります）`
        : `やった分を入力・${periodOf(g).this} ${fmtNum(s.value)}/${fmtNum(s.target)}${g.unit || ''}`;
    } else if (g.kind === 'total' && g.input_mode !== 'total') {
      const p = goalProgress(g, recs, todayStr());
      hint = `やった分を入力・いま ${fmtNum(p.value)}/${fmtNum(p.target)}${g.unit || ''}`;
    } else if (g.kind === 'total') {
      hint = `今の合計を入力・前回 ${fmtNum(goalProgress(g, recs, todayStr()).value)}${g.unit || ''}`;
    } else {
      const s = reachStats(g, recs);
      hint = `測った値を入力${s.latest != null ? `・前回 ${fmtNum(s.latest)}${g.unit || ''}` : ''}${s.best ? `・ベスト ${fmtNum(s.best.value)}` : ''}`;
    }
    return h('div', { class: 'rg' },
      h('span', { class: 't' }, `${GOAL_KINDS[g.kind].icon} ${g.title}`),
      h('span', { class: 'in' }, h('input', { type: 'number', step: 'any', inputmode: 'decimal', class: 'num', 'data-goal': g.id, 'data-minute': isMinuteHabit(g) || null, value: amounts[g.id] ?? '', oninput: isMinuteHabit(g) ? syncMinutes : null }), g.unit || (isMinuteHabit(g) ? '分' : '')),
      h('span', { class: 'hint' }, hint),
      h('span', { class: 'hint auto-hint', hidden: true }, '↑ 下の内訳の合計を自動で入れています'));
  }));
  syncGoalInputs();
}

// 時間の習慣（ストレッチ朝・夜など）の欄を入れたら、「やった時間」に合計を入れる（自分で入れた時間は上書きしない）
function syncMinutes() {
  const f = recordForm.minutes;
  if (f.dataset.manual === '1') return;
  const ins = $$('[data-minute]', recordForm).filter(i => i.value !== '');
  f.value = ins.length ? ins.reduce((s, i) => s + (Number(i.value) || 0), 0) : '';
}

function showPhotoPreview() {
  const img = $('#photo-preview');
  const has = rec.photoBlob || rec.photoPath;
  img.hidden = !has;
  $('#photo-remove').hidden = !has;
  if (rec.photoBlob) img.src = URL.createObjectURL(rec.photoBlob);
  else if (rec.photoPath) { img.removeAttribute('src'); img.dataset.photo = rec.photoPath; hydratePhotos(img.parentNode); }
}

recordForm.minutes.addEventListener('input', () => { recordForm.minutes.dataset.manual = recordForm.minutes.value === '' ? '' : '1'; });
recordForm.day.addEventListener('change', () => {
  if (rec.auto && recordForm.day.value) { fillRecord(null, rec.hobbyId, recordForm.day.value); return; }
  renderRecordGoals();
}); // 描き直したあと内訳の合計も入れ直す（renderRecordGoals の中で）

$('#photo-input').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const blob = await compressImage(file);
    if (rec.photoPath) rec.removedPhoto = rec.photoPath;
    rec.photoPath = null;
    rec.photoBlob = blob;
    showPhotoPreview();
    $('#record-msg').textContent = '';
    toast(`写真を${Math.round(blob.size / 1024)}KBに縮めました`);
  } catch (e) {
    $('#record-msg').textContent = e.message;
  }
});
$('#photo-remove').addEventListener('click', () => {
  if (rec.photoPath) rec.removedPhoto = rec.photoPath;
  rec.photoPath = null;
  rec.photoBlob = null;
  delete $('#photo-preview').dataset.photo;
  showPhotoPreview();
});

recordForm.addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#record-msg');
  const amounts = {};
  for (const i of $$('[data-goal]', recordForm)) if (i.value !== '') amounts[i.dataset.goal] = Number(i.value);
  const minutes = recordForm.minutes.value === '' ? null : Math.round(Number(recordForm.minutes.value));
  const items = collectItems();
  const row = {
    id: rec.record?.id, hobby_id: rec.hobbyId, day: recordForm.day.value, minutes, amounts,
    mood: rec.getMood(), note: recordForm.note.value.trim() || null, photo: rec.photoPath,
  };
  // 内訳は、入れたときか、元の記録に内訳があったとき（全部消した場合）だけ送る
  if (items.length || rec.record?.items?.length) row.items = items;
  if (!row.day) { msg.textContent = '日付を入れてください'; return; }
  if (minutes == null && !Object.keys(amounts).length && !items.length && !row.mood && !row.note && !rec.photoBlob && !row.photo) {
    msg.textContent = '何かひとつ入れてください（時間・量・内訳・気分・ひとこと・写真のどれか）';
    return;
  }
  const before = { ...snapshot(rec.hobbyId, row.day), prevAmounts: rec.record?.amounts || {} }; // 直す前の値（同じ値のまま保存し直しても自己ベストにしない）
  try {
    if (rec.photoBlob) row.photo = await store.uploadPhoto(rec.photoBlob);
    const saved = await store.records.save(row);
    if (rec.removedPhoto) await store.deletePhoto(rec.removedPhoto).catch(() => {});
    state.records = state.records.filter(r => r.id !== saved.id).concat(saved);
    if (rec.photoBlob) state.photoUrls.set(saved.photo, { url: URL.createObjectURL(rec.photoBlob), at: Date.now() });
    ls.set('ts.lastHobby', rec.hobbyId);
    recordDlg.close();
    await afterRecord(saved, before);
    render();
  } catch (e) {
    msg.textContent = e.message;
  }
});

$('#record-del').addEventListener('click', async () => {
  const r = rec.record;
  if (!confirm(`${dayLabel(r.day)} の記録を削除しますか？`)) return;
  try {
    await store.records.remove(r.id);
    if (r.photo) await store.deletePhoto(r.photo).catch(() => {});
    state.records = state.records.filter(x => x.id !== r.id);
    recordDlg.close();
    render();
    toast('削除しました');
  } catch (e) {
    $('#record-msg').textContent = e.message;
  }
});

// ---------- 隠しトロフィー ----------
const allTrophies = () => trophies({ hobbies: state.hobbies, goals: state.goals, records: state.records, today: todayStr() });
const trophyHobby = g => (g.hobby ? hobbyById(g.hobby) : ALL_HOBBY);

// グループごとに、取ったものは名前と日付、まだのものは「？？？」とヒント
function trophyGroups(groups) {
  return h('div', { class: 'card badge-catalog trophies' }, groups.map(g => {
    const got = g.items.filter(t => t.day);
    const hb = trophyHobby(g);
    return h('div', { class: 'badge-group', style: `--c:${hb.color}` },
      h('div', { class: 'badge-group-h' }, `${g.icon} ${got.length ? g.title : '？？？'}`, h('span', { class: 'hint' }, `${got.length}/${g.items.length}`), got.length ? null : h('span', { class: 'hint' }, `ヒント：${g.hint}`)),
      h('div', { class: 'badges' }, g.items.map(t => h('span', { class: `badge-chip${t.day ? ' got' : ' locked'}`, title: t.day ? `${dayLabel(t.day)} に獲得（${t.need}）` : `ヒント：${g.hint}` },
        h('b', null, t.day ? `🏆 ${t.name}` : '？？？'),
        h('small', null, t.day ? shortDay(t.day) : got.length ? t.need : '')))));
  }));
}

function renderTrophies() {
  const page = h('div', { class: 'page' });
  const groups = allTrophies();
  const all = groups.flatMap(g => g.items);
  page.append(h('div', { class: 'section-h' }, h('h2', null, '🏆 隠しトロフィー'), h('span', { class: 'hint' }, `${all.filter(t => t.day).length}/${all.length} 獲得。取るまで名前はひみつ`)));
  const owners = [ALL_HOBBY, ...activeHobbies()];
  for (const o of owners) {
    const gs = groups.filter(g => g.hobby === o.id);
    if (!gs.length) continue;
    const ts = gs.flatMap(g => g.items);
    page.append(h('section', null,
      h('div', { class: 'section-h' }, h('h2', null, `${o.icon} ${o.name}`), h('span', { class: 'hint' }, `${ts.filter(t => t.day).length}/${ts.length}`)),
      trophyGroups(gs)));
  }
  return page;
}

// ---------- 達成の判定とお祝い ----------
// 記録の前の状態（バッジ・その日の習慣の達成）を覚えておく
function snapshot(hobbyId, day) {
  const recs = recsOf(hobbyId);
  return {
    badges: new Set(hobbyBadges(recs, goalsOf(hobbyId), todayStr()).map(b => b.key)),
    trophies: new Set(earnedTrophies(allTrophies()).map(t => t.key)),
    habits: new Map(habitGoalsOf(hobbyId).map(g => [g.id, habitStats(g, recs, day).met])),
  };
}

async function afterRecord(r, before) {
  const recs = recsOf(r.hobby_id);
  const others = recs.filter(x => x.id !== r.id);
  const msgs = [];
  for (const g of goalsOf(r.hobby_id).filter(g => g.status === 'active' && (g.kind === 'total' || g.kind === 'reach'))) {
    const from = g._sumFrom || g._measureFrom; // 大目標に入れた量・測定値で動く小目標
    if (r.amounts?.[g.id] == null && !(from && r.amounts?.[from] != null)) continue;
    if (isReached(g, recs)) {
      await setGoalStatus(g, 'done', r.day, false);
      msgs.push(`🎉「${g.title}」達成！`);
    } else if (g.kind === 'reach' && !g._measureFrom) { // 自己ベストは大目標の側で1回だけ
      const prev = reachStats(g, others).best;
      const v = Number(r.amounts[g.id]);
      if (prev && isBetter(g, v, prev.value) && Number(before.prevAmounts?.[g.id]) !== v) {
        await addEvent({ hobby_id: g.hobby_id, goal_id: g.id, kind: 'best', title: `${g.title} 自己ベスト ${fmtNum(v)}${g.unit || ''}`, day: r.day });
        msgs.push(`🏅 自己ベスト更新！${fmtNum(v)}${g.unit || ''}`);
      }
    }
  }
  for (const g of habitGoalsOf(r.hobby_id)) {
    const s = habitStats(g, recs, r.day);
    if (s.met && !before.habits.get(g.id)) msgs.push(`✓「${g.title}」${periodOf(g).now}のぶん達成${s.streak > 1 ? `（🔥${s.streak}${periodOf(g).unit}連続）` : ''}`);
  }
  for (const g of goalsOf(r.hobby_id).filter(g => g.kind === 'quit' && g.status === 'active')) {
    if (r.amounts?.[g.id] == null) continue;
    const t = quitDay(g, g._stages || [], recs, r.day);
    const s = goalProgress(g, recs, todayStr());
    if (t.met) msgs.push(`✓ ${t.stage ? `「${t.stage.title}」` : ''}守れた！節約 ${fmtNum(t.saved)}${g.unit || ''}${s.streak > 1 ? `（🔥${s.streak}日連続）` : ''}`);
  }
  for (const b of hobbyBadges(recs, goalsOf(r.hobby_id), todayStr())) {
    if (!before.badges.has(b.key)) msgs.push(`${b.icon} バッジ「${b.label}」`);
  }
  for (const t of earnedTrophies(allTrophies())) {
    if (!before.trophies.has(t.key)) msgs.push(`🏆 隠しトロフィー「${t.name}」`);
  }
  if (msgs.length) celebrate(msgs, hobbyById(r.hobby_id)?.color);
}

async function addEvent(e) {
  const saved = await store.events.save({ goal_id: null, detail: null, reason: null, day: todayStr(), ...e });
  state.events.push(saved);
  return saved;
}

const STATUS_EVENTS = { done: ['goal_done', 'を達成'], dropped: ['goal_dropped', 'をやめた'], active: ['goal_reopened', 'を再開'] };

async function setGoalStatus(g, status, day = todayStr(), redraw = true) {
  const saved = await store.goals.save({ ...g, status, done_at: status === 'done' ? day : null });
  Object.assign(g, saved);
  const [kind, verb] = STATUS_EVENTS[status];
  await addEvent({ hobby_id: g.hobby_id, goal_id: g.id, kind, title: `「${g.title}」${verb}`, day });
  if (redraw) {
    if (status === 'done') celebrate([`🎉「${g.title}」達成！`], hobbyById(g.hobby_id)?.color);
    render();
  }
}

function celebrate(msgs, color) {
  toast(msgs.join('\n'), 4500);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('#confetti');
  cv.hidden = false;
  const dpr = devicePixelRatio || 1;
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const colors = [color || '#2da44e', '#ffd33d', '#4f7cff', '#e5534b', '#d97bd0'];
  const ps = Array.from({ length: 120 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.4, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 3, r: Math.random() * 6 + 3,
    c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * Math.PI,
  }));
  const t0 = performance.now();
  (function frame(t) {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.a += 0.2;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore();
    }
    if (t - t0 < 1800) requestAnimationFrame(frame); else { g.clearRect(0, 0, innerWidth, innerHeight); cv.hidden = true; }
  })(t0);
}

// ---------- 目標ダイアログ ----------
const goalDlg = $('#goal-dlg');
const goalForm = $('#goal-form');
let goalEdit = null; // { goal, hobbyId, kind }

const KIND_HINTS = {
  habit: '指標：何をどのペースで（例：毎日30分、週3日、月3000rep）。達成した回数・連続・大幅超え・累計が隠しトロフィーになります',
  total: '指標：期間なしで積み上げる合計（例：単語10000語）。期限は任意。節目が隠しトロフィーになります',
  reach: '測った値をそこまで持っていく（例：体重70kg、TOEIC800点）。推移と自己ベストが出ます',
  check: 'やったら達成（例：問題集1周、試験合格）',
  quit: '減らす・やめる（例：禁煙、禁酒）。何本減らせたか・節約額・やめられた連続日数が出ます',
  stage: '段階：この期間だけの目標（減らす・やめるなら1日の上限）',
};

function openGoal(goal, { hobby_id = null, parent_id = null } = {}) {
  const hobbyId = goal?.hobby_id || hobby_id;
  // 減らす・やめるの下に足す小目標は「段階」
  const parent = state.goals.find(x => x.id === (goal ? goal.parent_id : parent_id));
  const kind = goal?.kind || (parent?.kind === 'quit' || parent?.kind === 'habit' ? 'stage' : 'habit');
  goalEdit = { goal, hobbyId, kind, parent };
  const hb = hobbyById(hobbyId);
  $('#goal-title-h').textContent = `${hb.icon} ${hb.name}：${goal ? '目標を編集' : '目標を追加'}`;
  const f = goalForm;
  // 大目標に選べるのは、同じ趣味の進行中の一番上の目標（自分と、子を持つ目標は1段まで）
  const hasKids = goal && state.goals.some(k => k.parent_id === goal.id);
  const tops = goalsOf(hobbyId).filter(g => !g.parent_id && g.id !== goal?.id && (g.status === 'active' || g.id === goal?.parent_id));
  f.parent_id.replaceChildren(h('option', { value: '' }, 'なし（これが大目標）'), ...tops.map(g => h('option', { value: g.id }, g.title)));
  f.parent_id.value = goal ? goal.parent_id || '' : parent_id || '';
  f.parent_id.disabled = !!hasKids;
  f.elements.title.value = goal?.title || '';
  f.period.value = goal?.period || 'day';
  f.metric.value = goal?.metric || 'minutes';
  f.habit_target.value = goal?.kind === 'habit' ? goal.target : 30;
  f.habit_unit.value = goal?.kind === 'habit' ? goal.unit || '' : '';
  f.total_target.value = goal?.kind === 'total' ? goal.target : '';
  f.total_unit.value = goal?.kind === 'total' ? goal.unit || '' : '';
  f.input_mode.value = goal?.input_mode || 'add';
  f.start_value.value = goal?.start_value ?? '';
  f.reach_target.value = goal?.kind === 'reach' ? goal.target : '';
  f.reach_unit.value = goal?.kind === 'reach' ? goal.unit || '' : '';
  f.direction.value = goal?.direction || 'up';
  f.quit_base.value = goal?.kind === 'quit' ? goal.target : '';
  f.quit_unit.value = goal?.kind === 'quit' ? goal.unit || '' : '本';
  f.unit_price.value = goal?.unit_price ?? '';
  f.passive_from.value = goal?.passive_from || '';
  f.stage_limit.value = goal?.kind === 'stage' ? goal.target : '';
  // 段階の言い方：減らす・やめるは「1日◯本まで」、習慣は「◯rep／月」
  const habitParent = parent?.kind === 'habit';
  $('#stage-pre').textContent = habitParent ? 'この期間の目標' : 'この期間は1日';
  $('#stage-unit').textContent = habitParent ? (parent.metric === 'amount' ? parent.unit || '' : parent.metric === 'days' ? '日' : '分') : parent?.unit || '';
  $('#stage-post').textContent = habitParent ? `／${periodOf(parent).unit === 'か月' ? '月' : periodOf(parent).unit}` : 'まで';
  // 新しい段階は、前の段階の次の日から始まるようにしておく
  const lastStage = kind === 'stage' && !goal ? (parent?._stages || []).at(-1) : null;
  f.start_date.value = goal?.start_date || (lastStage?.due_date ? addDays(lastStage.due_date, 1) : todayStr());
  f.due_date.value = goal?.due_date || '';
  f.reason.value = '';
  $('#reason-field').hidden = !goal;
  $('#goal-del').hidden = !goal;
  $('#goal-msg').textContent = '';
  renderGoalStatus();
  setKind(goalEdit.kind);
  openDialog(goalDlg);
}

function setKind(kind) {
  goalEdit.kind = kind;
  $$('#goal-kinds button').forEach(b => b.classList.toggle('on', b.dataset.kind === kind));
  $$('.kind-fields', goalForm).forEach(d => d.classList.toggle('on', d.dataset.for === kind));
  $('#kind-hint').textContent = KIND_HINTS[kind];
  $('#due-field').hidden = kind === 'habit' || kind === 'quit';
  // 段階は「減らす・やめる」の下にだけ作るので、種類と大目標は選ばせない
  $('#goal-kinds').hidden = kind === 'stage';
  $('#kind-label').hidden = kind === 'stage';
  $('#title-label').textContent = kind === 'stage' ? '段階の名前' : '目標';
  goalForm.elements.title.placeholder = kind === 'stage' ? '例：12月、助走期間' : '例：単語 2000個、毎日30分';
  goalForm.parent_id.closest('.field').hidden = kind === 'stage';
  updateHabitUnit();
}
$$('#goal-kinds button').forEach(b => { b.onclick = () => setKind(b.dataset.kind); });
// 量で数えるときだけ単位を自分で入れる
const updateHabitUnit = () => {
  const m = goalForm.metric.value;
  $('#habit-unit').hidden = m === 'amount';
  goalForm.habit_unit.hidden = m !== 'amount';
  $('#habit-unit').textContent = m === 'days' ? '日' : '分';
};
goalForm.metric.addEventListener('change', updateHabitUnit);

function renderGoalStatus() {
  const g = goalEdit.goal;
  const row = $('#goal-status-row');
  if (!g) { row.replaceChildren(); return; }
  const act = (label, status, cls) => h('button', { type: 'button', class: cls, onclick: async () => { goalDlg.close(); await setGoalStatus(g, status); } }, label);
  row.replaceChildren(
    h('span', { class: 'hint' }, `状態：${{ active: '進行中', done: `達成（${g.done_at ? shortDay(g.done_at) : ''}）`, dropped: 'やめた' }[g.status]}`),
    ...(g.status === 'active' ? [act('🎉 達成にする', 'done'), act('やめる', 'dropped')]
      : g.status === 'done' ? [act('進行中に戻す', 'active')] : [act('再開する', 'active')]));
}

// 変更点を「目標 5000回 → 3000回」のような文にする
function describeChanges(a, b) {
  const unitOf = g => g.unit || (g.kind === 'habit' ? (g.metric === 'days' ? '日' : g.metric === 'amount' ? '' : '分') : '');
  const fmt = (k, g) => {
    const v = g[k];
    if (v == null || v === '') return 'なし';
    if (k === 'due_date' || k === 'start_date' || k === 'passive_from') return shortDay(v);
    if (k === 'unit_price') return `${fmtNum(Number(v))}円`;
    if (k === 'target' || k === 'start_value') return `${fmtNum(Number(v))}${unitOf(g)}`;
    if (k === 'period') return (PERIODS[v] || PERIODS.day).label;
    if (k === 'metric') return v === 'days' ? '日数' : '時間';
    if (k === 'direction') return v === 'down' ? '下げる' : '上げる';
    if (k === 'input_mode') return v === 'total' ? '今の合計' : '足していく';
    if (k === 'kind') return GOAL_KINDS[v].label;
    if (k === 'parent_id') return state.goals.find(x => x.id === v)?.title || 'なし';
    return String(v);
  };
  const LABELS = { title: '名前', kind: '種類', target: '目標', unit: '単位', period: '頻度', metric: '数え方', input_mode: '入れ方', direction: '方向', start_value: 'はじめ', start_date: '開始日', due_date: '期限', parent_id: '大目標', unit_price: '値段', passive_from: '放っておく開始' };
  return Object.keys(LABELS).filter(k => String(a[k] ?? '') !== String(b[k] ?? '') && !(k === 'unit' && a.kind !== b.kind))
    .map(k => `${LABELS[k]} ${fmt(k, a)} → ${fmt(k, b)}`).join(' / ');
}

goalForm.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = goalForm;
  const msg = $('#goal-msg');
  const kind = goalEdit.kind;
  const num = v => (v === '' ? null : Number(v));
  const row = {
    id: goalEdit.goal?.id, hobby_id: goalEdit.hobbyId, parent_id: f.parent_id.value || null,
    title: f.elements.title.value.trim(), kind, period: null, metric: null, target: null, unit: null,
    input_mode: null, direction: null, start_value: null,
    start_date: f.start_date.value, due_date: kind === 'habit' ? null : f.due_date.value || null,
    status: goalEdit.goal?.status || 'active', done_at: goalEdit.goal?.done_at || null,
    sort_order: goalEdit.goal?.sort_order ?? state.goals.length,
  };
  if (kind === 'habit') {
    Object.assign(row, { period: f.period.value, metric: f.metric.value, target: num(f.habit_target.value) });
    if (row.metric === 'amount') row.unit = f.habit_unit.value.trim() || null;
  }
  if (kind === 'total') Object.assign(row, { target: num(f.total_target.value), unit: f.total_unit.value.trim() || null, input_mode: f.input_mode.value });
  if (kind === 'reach') Object.assign(row, { target: num(f.reach_target.value), unit: f.reach_unit.value.trim() || null, direction: f.direction.value, start_value: num(f.start_value.value) });
  if (kind === 'quit') {
    Object.assign(row, { target: num(f.quit_base.value), unit: f.quit_unit.value.trim() || null, unit_price: num(f.unit_price.value), passive_from: f.passive_from.value || null });
  }
  if (kind === 'stage') Object.assign(row, { target: num(f.stage_limit.value), unit: goalEdit.parent?.unit || null, parent_id: goalEdit.parent?.id || row.parent_id });
  if (!row.title) { msg.textContent = '目標の名前を入れてください'; return; }
  const habitStage = kind === 'stage' && goalEdit.parent?.kind === 'habit';
  const targetOk = kind === 'check' || row.target > 0 || ((kind === 'reach' || (kind === 'stage' && !habitStage)) && row.target != null && row.target >= 0);
  if (!targetOk) { msg.textContent = kind === 'stage' && !habitStage ? '1日の上限を入れてください（0も可）' : '目標の数値を入れてください'; return; }
  if (!row.start_date) { msg.textContent = '開始日を入れてください'; return; }
  try {
    const prev = goalEdit.goal ? { ...goalEdit.goal } : null;
    const saved = await store.goals.save(row);
    if (prev) Object.assign(goalEdit.goal, saved); else state.goals.push(saved);
    const g = prev ? goalEdit.goal : saved;
    if (!prev) {
      await addEvent({ hobby_id: g.hobby_id, goal_id: g.id, kind: 'goal_created', title: `目標「${g.title}」を立てた`, day: g.start_date > todayStr() ? todayStr() : g.start_date });
    } else {
      const detail = describeChanges(prev, g);
      if (detail) await addEvent({ hobby_id: g.hobby_id, goal_id: g.id, kind: 'goal_changed', title: `目標「${g.title}」を変更`, detail, reason: f.reason.value.trim() || null });
    }
    goalDlg.close();
    // 目標を下げた結果すでに届いていれば、その場で達成にする
    if (g.status === 'active' && isReached(g, recsOf(g.hobby_id))) await setGoalStatus(g, 'done');
    else render();
  } catch (e) {
    msg.textContent = e.message;
  }
});

$('#goal-del').addEventListener('click', async () => {
  const g = goalEdit.goal;
  if (!confirm(`目標「${g.title}」を削除しますか？\n記録そのものは残りますが、この目標の進み具合は表示されなくなります。\n（やめただけなら「やめる」にすると年表に残ります）`)) return;
  try {
    await store.goals.remove(g.id);
    state.goals = state.goals.filter(x => x.id !== g.id);
    state.goals.forEach(x => { if (x.parent_id === g.id) x.parent_id = null; });
    goalDlg.close();
    render();
  } catch (e) {
    $('#goal-msg').textContent = e.message;
  }
});

// ---------- 趣味の管理 ----------
const hobbyDlg = $('#hobby-dlg');

function openHobbies() {
  renderHobbyList();
  openDialog(hobbyDlg);
}

function renderHobbyList() {
  const list = state.hobbies;
  $('#hobby-list').replaceChildren(...list.map((hb, i) => {
    const update = patch => guardHobby(async () => Object.assign(hb, await store.hobbies.save({ ...hb, ...patch })));
    return h('li', { class: hb.archived ? 'archived' : null },
      h('input', { type: 'text', class: 'emoji-in', maxlength: 4, value: hb.icon, onchange: ev => update({ icon: ev.target.value.trim() || '⭐' }) }),
      h('input', { type: 'text', maxlength: 20, value: hb.name, onchange: ev => { const v = ev.target.value.trim(); if (v) update({ name: v }); else ev.target.value = hb.name; } }),
      h('input', { type: 'color', value: hb.color, onchange: ev => update({ color: ev.target.value }) }),
      h('button', { type: 'button', disabled: i === 0, title: '上へ', onclick: () => swapHobby(i, i - 1) }, '↑'),
      h('button', { type: 'button', disabled: i === list.length - 1, title: '下へ', onclick: () => swapHobby(i, i + 1) }, '↓'),
      h('label', null, h('input', { type: 'checkbox', checked: !hb.archived, onchange: ev => update({ archived: !ev.target.checked }) }), '表示'),
      h('button', { type: 'button', class: 'danger', onclick: () => deleteHobby(hb) }, '削除'));
  }));
}

async function guardHobby(fn) {
  try { await fn(); } catch (e) { toast(e.message); }
  renderHobbyList();
  render();
}

async function swapHobby(i, j) {
  const list = state.hobbies;
  [list[i], list[j]] = [list[j], list[i]];
  await guardHobby(async () => {
    for (const [k, hb] of list.entries()) if (hb.sort_order !== k) { hb.sort_order = k; await store.hobbies.save(hb); }
  });
}

async function deleteHobby(hb) {
  const n = recsOf(hb.id).length;
  if (!confirm(`「${hb.name}」を削除しますか？\n記録${n}件・目標・年表もすべて消え、元に戻せません。\n（しばらくやらないだけなら「表示」を外すのがおすすめです）`)) return;
  await guardHobby(async () => {
    for (const r of recsOf(hb.id)) if (r.photo) await store.deletePhoto(r.photo).catch(() => {});
    await store.hobbies.remove(hb.id);
    state.hobbies = state.hobbies.filter(x => x.id !== hb.id);
    for (const k of ['goals', 'records', 'events']) state[k] = state[k].filter(x => x.hobby_id !== hb.id);
    if (state.route.name === 'hobby' && state.route.id === hb.id) location.hash = '#/';
  });
}

$('#hobby-add').addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.target;
  const name = f.elements.hname.value.trim();
  if (!name) return;
  await guardHobby(async () => {
    const max = Math.max(-1, ...state.hobbies.map(x => x.sort_order));
    state.hobbies.push(await store.hobbies.save({ name, icon: f.elements.icon.value.trim() || '⭐', color: f.color.value, sort_order: max + 1, archived: false }));
    f.elements.hname.value = '';
  });
});

// ---------- 共通 ----------
// スマホでは開いた直後に入力欄へフォーカスが当たると、ピッカーやキーボードが勝手に出るので外す
function openDialog(d) {
  d.showModal();
  if (!hasMouse && document.activeElement?.matches('input, select, textarea')) document.activeElement.blur();
}

let toastTimer;
function toast(text, ms = 2500) {
  const t = $('#toast');
  t.textContent = text;
  t.style.whiteSpace = 'pre-line';
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function bindStatic() {
  $('#add-record').onclick = () => openRecord();
  $('#add-record-b').onclick = () => openRecord();
  $('#bottom-hobbies').onclick = openHobbies;
  const menu = $('#menu');
  $('#menu-btn').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.addEventListener('click', async e => {
    const act = e.target.dataset.act;
    if (act === 'hobbies') openHobbies();
    if (act === 'logout') await store.signOut();
    if (act === 'seed' && confirm('デモのデータを消して、テストデータを入れ直しますか？')) {
      await loadSeed();
      await loadAll();
      render(true);
    }
  });
  // デモで開いているときは timeboxing もデモで開く
  if (location.search.includes('demo')) $('[data-act=timeboxing]').href += '?demo';

  $$('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  // ダイアログは外側をクリックしても閉じない（入力中のミス閉じを防ぐ。閉じるのはボタンか Esc）
  // 写真の拡大表示だけは失うものがないので、どこを押しても閉じる
  $('#photo-dlg').addEventListener('click', () => $('#photo-dlg').close());

  // 別の端末で入れた記録を、画面に戻ってきたときに反映する
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && !$('#app').hidden && !$('dialog[open]')) {
      await loadAll();
      render();
    }
  });

  const lf = $('#login-form');
  lf.addEventListener('submit', async ev => {
    ev.preventDefault();
    $('#login-msg').textContent = '';
    try {
      await store.signIn(lf.email.value, lf.password.value);
      await startApp();
    } catch (e) { $('#login-msg').textContent = e.message; }
  });
}
