// 計算まわり（画面やデータ保存には触れない純粋な関数だけ）

// ---------- 日付 ----------
export const pad = n => String(n).padStart(2, '0');
export const fmtDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return fmtDay(d); };
export const diffDays = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000); // b - a
// 1日の区切りは朝5時（0〜5時に記録したものは前の日の分）
export const DAY_START_HOUR = 5;
export const todayStr = () => fmtDay(new Date(Date.now() - DAY_START_HOUR * 3600 * 1000));
export const WD = ['日', '月', '火', '水', '木', '金', '土'];
export const dayLabel = s => { const d = parseDay(s); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
// 今年なら「5/20」、ほかの年なら「2029/5/20」（予測日や期限が来年以降でも取り違えないように）
export const shortDay = s => {
  const d = parseDay(s);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}/${md}`;
};
// 週は月曜はじまり
export const weekStartOf = day => addDays(day, -((parseDay(day).getDay() + 6) % 7));
export const monthStartOf = day => day.slice(0, 8) + '01';
export const monthEndOf = day => { const d = parseDay(day); return fmtDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };

export const fmtMinutes = m => {
  if (!m) return '0分';
  const h = Math.floor(m / 60), mm = Math.round(m % 60);
  return h ? (mm ? `${h}時間${mm}分` : `${h}時間`) : `${mm}分`;
};
export const fmtNum = v => (v == null || Number.isNaN(v) ? '-' : Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));

// ペースを読みやすい単位で（1日1未満なら週、週1未満なら月あたりにする）
// 2つのペースを比べるときは scaleBy に同じ値を渡して単位をそろえる
export function fmtRate(perDay, unit = '', scaleBy = perDay) {
  const r = v => fmtNum(Math.ceil(v * 10) / 10);
  if (scaleBy >= 1 || scaleBy === 0) return `1日${r(perDay)}${unit}`;
  if (scaleBy * 7 >= 1) return `週${r(perDay * 7)}${unit}`;
  return `月${r(perDay * 30)}${unit}`;
}

// 気分スタンプ（timeboxing と同じ並び）
export const MOODS = [[5, '😆'], [4, '🙂'], [3, '😐'], [2, '😟'], [1, '😣']];
export const moodEmoji = v => MOODS.find(([m]) => m === v)?.[1] ?? '';

// ---------- 目標の種類 ----------
export const GOAL_KINDS = {
  habit: { label: '習慣', icon: '↻' },
  total: { label: '積み上げ', icon: '▲' },
  reach: { label: '到達', icon: '◎' },
  check: { label: 'チェック', icon: '✓' },
  quit: { label: '減らす・やめる', icon: '🚭' },
  stage: { label: '段階', icon: '▸' },
};

export const fmtYen = v => `${Math.round(v).toLocaleString('ja-JP')}円`;

// ---------- 減らす・やめる（禁煙など） ----------
// quit 目標：target = 以前の1日の量（基準）、unit = 単位、unit_price = 1単位の値段、passive_from = この日以降は記録なしでも0とみなす
// stage 小目標：start_date〜due_date（なければ以降ずっと）の間、1日 target まで
// 記録は amounts[quit目標のID] に「その日の量（吸った本数）」を入れる

export const QUIT_STREAK_BADGES = [[1, '1日'], [3, '3日'], [7, '1週間'], [14, '2週間'], [30, '1か月'], [90, '3か月'], [180, '半年'], [365, '1年']];
export const QUIT_SAVED_BADGES = [100, 500, 1000, 3000, 7300];
export const QUIT_YEN_BADGES = [10000, 50000, 100000, 200000];

// その日に有効な段階（なければ null）
export function stageOn(stages, day) {
  let cur = null;
  for (const s of stages) if (s.start_date <= day && (!s.due_date || day <= s.due_date)) cur = s;
  return cur;
}

// その日の量（記録の合計）。記録がなく「放っておく」日以降なら0、それ以外は null（入力なし）
export function quitAmount(goal, recs, day) {
  const rs = recs.filter(r => r.day === day && r.amounts?.[goal.id] != null && r.amounts[goal.id] !== '');
  if (rs.length) return rs.reduce((s, r) => s + Number(r.amounts[goal.id]), 0);
  if (goal.passive_from && day >= goal.passive_from) return 0;
  return null;
}

// 1日ぶんの状態：上限・量・節約・達成
export function quitDay(goal, stages, recs, day) {
  const base = Number(goal.target) || 0;
  const stage = stageOn(stages, day);
  const limit = stage ? Number(stage.target) : base;
  const amount = quitAmount(goal, recs, day);
  return {
    day, stage, limit, amount,
    saved: amount == null ? null : Math.max(0, base - amount),
    met: amount != null && amount <= limit,
  };
}

// 全体の状況：今日、連続、節約の合計、段階ごとの結果、バッジ
export function quitStats(goal, stages, recs, today) {
  const base = Number(goal.target) || 0;
  const price = Number(goal.unit_price) || 0;
  const days = [];
  for (let d = goal.start_date; d <= today; d = addDays(d, 1)) days.push(quitDay(goal, stages, recs, d));
  const todayInfo = days.length ? days[days.length - 1] : quitDay(goal, stages, recs, today);

  // 連続：今日がまだ入力なしなら昨日まででも途切れていない扱い
  const streakOf = ok => {
    let n = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (i === days.length - 1 && days[i].amount == null) continue;
      if (!ok(days[i])) break;
      n++;
    }
    return n;
  };
  const streak = streakOf(d => d.met); // 段階の上限を守れた日
  const zeroStreak = streakOf(d => d.amount === 0); // 1本も吸わなかった日

  let saved = 0, bestZero = 0, run = 0;
  const badges = [];
  let si = 0, yi = 0;
  for (const d of days) {
    if (d.saved != null) saved += d.saved;
    while (si < QUIT_SAVED_BADGES.length && saved >= QUIT_SAVED_BADGES[si]) {
      badges.push({ key: `qs${goal.id}-${QUIT_SAVED_BADGES[si]}`, icon: '🚭', label: `節約${QUIT_SAVED_BADGES[si]}${goal.unit || ''}`, day: d.day });
      si++;
    }
    while (price && yi < QUIT_YEN_BADGES.length && saved * price >= QUIT_YEN_BADGES[yi]) {
      badges.push({ key: `qy${goal.id}-${QUIT_YEN_BADGES[yi]}`, icon: '💰', label: `節約${fmtYen(QUIT_YEN_BADGES[yi])}`, day: d.day });
      yi++;
    }
    run = d.amount === 0 ? run + 1 : 0;
    if (run > bestZero) {
      bestZero = run;
      const b = QUIT_STREAK_BADGES.find(([n]) => n === run);
      if (b) badges.push({ key: `qz${goal.id}-${b[0]}`, icon: '🌿', label: `${b[1]}吸わなかった`, day: d.day });
    }
  }

  // 段階ごと：期間のうち今日までの日数、守れた日数、入力なしの日数。最後まで守れたら「クリア」
  const stageResults = stages.map(s => {
    const end = s.due_date && s.due_date < today ? s.due_date : today;
    const inStage = days.filter(d => d.day >= s.start_date && d.day <= end);
    const met = inStage.filter(d => d.met).length;
    const finished = !!s.due_date && s.due_date < today;
    const cleared = finished && inStage.length > 0 && met === inStage.length;
    if (cleared) badges.push({ key: `qc${s.id}`, icon: '🏁', label: `段階クリア「${s.title}」`, day: s.due_date });
    return {
      stage: s, days: inStage.length, met, missing: inStage.filter(d => d.amount == null).length,
      state: s.start_date > today ? 'future' : finished ? (cleared ? 'cleared' : 'ended') : 'current', cleared,
    };
  });

  return {
    today: todayInfo, streak, zeroStreak, bestZero, saved, yen: saved * price, base, price,
    stageResults, badges: badges.sort((a, b) => a.day.localeCompare(b.day)),
    passive: !!goal.passive_from && today >= goal.passive_from,
  };
}

// 習慣の頻度ごとの言い方（今日／今週／今月、連続の単位）
export const PERIODS = {
  day: { label: '毎日', now: '今日', this: 'この日', unit: '日' },
  week: { label: '毎週', now: '今週', this: 'この週', unit: '週' },
  month: { label: '毎月', now: '今月', this: 'この月', unit: 'か月' },
};
export const periodOf = goal => PERIODS[goal.period] || PERIODS.day;
// 習慣の1期間の区切り（日単位なら日付、週単位なら週の月曜、月単位なら1日）
export const periodKey = (goal, day) => (goal.period === 'week' ? weekStartOf(day) : goal.period === 'month' ? monthStartOf(day) : day);
// 期間の区切りを n 個ずらす
export const shiftPeriod = (goal, k, n) => {
  if (goal.period === 'month') { const d = parseDay(k); return fmtDay(new Date(d.getFullYear(), d.getMonth() + n, 1)); }
  return addDays(k, n * (goal.period === 'week' ? 7 : 1));
};
// 期間の最終日（連続バッジを取った日にする）
export const periodEnd = (goal, k) => (goal.period === 'week' ? addDays(k, 6) : goal.period === 'month' ? monthEndOf(k) : k);

export const STREAK_BADGES = [3, 7, 14, 30, 60, 100, 200, 365];
export const MONTH_STREAK_BADGES = [3, 6, 12, 24, 36, 60];
export const streakBadgesOf = goal => (goal.period === 'month' ? MONTH_STREAK_BADGES : STREAK_BADGES);

// 時間で数える習慣の、その記録での分数。目標ごとの欄（amounts[目標id]）に入れていればその値。
// 欄が空のとき「やった時間」で数えるのは、その趣味の時間の習慣が1つだけのときだけ
// （ストレッチ朝・夜のように複数あると、ウォーキングの45分まで両方に数えてしまうため）
export function habitMinutes(goal, r) {
  const a = r.amounts || {};
  if (a[goal.id] != null) return Number(a[goal.id]) || 0;
  const ids = goal._minuteIds || [goal.id];
  if (ids.length > 1 || ids.some(id => a[id] != null)) return 0;
  return r.minutes || 0;
}
export const isMinuteHabit = g => g?.kind === 'habit' && (g.metric || 'minutes') === 'minutes';

// 習慣（指標）のその期間の目標。段階（この期間はこの目標）があればそれを使う
// 期間の初日か最終日が段階の中にあれば、その段階（週の途中から始まる段階でも、その週から効く）
export function habitTargetAt(goal, k) {
  const stages = goal._stages || [];
  const st = stages.length ? stageOn(stages, k) || stageOn(stages, periodEnd(goal, k)) : null;
  return st ? Number(st.target) : Number(goal.target);
}
export const habitStageAt = (goal, k) => {
  const stages = goal._stages || [];
  return stages.length ? stageOn(stages, k) || stageOn(stages, periodEnd(goal, k)) : null;
};

// 記録の1件が、その習慣の量としていくつになるか（時間・日数・量）
const habitRecValue = (goal, r) => (goal.metric === 'amount' ? Number(r.amounts?.[goal.id]) || 0 : goal.metric === 'days' ? 0 : habitMinutes(goal, r));

// 習慣の期間ごとの記録：値・目標・達成したか、目標・1.5倍・2倍に届いた日（トロフィー用）
export function habitPeriods(goal, recs, today) {
  const map = new Map();
  const first = periodKey(goal, goal.start_date);
  const cur = periodKey(goal, today);
  for (let k = first; k <= cur; k = shiftPeriod(goal, k, 1)) map.set(k, { k, value: 0, target: habitTargetAt(goal, k), days: new Set(), metDay: null, x15Day: null, x2Day: null });
  const sorted = recs.filter(r => r.day >= goal.start_date && r.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  for (const r of sorted) {
    const p = map.get(periodKey(goal, r.day));
    if (!p) continue;
    if (goal.metric === 'days') { p.days.add(r.day); p.value = p.days.size; } else p.value += habitRecValue(goal, r);
    if (p.target > 0) {
      if (!p.metDay && p.value >= p.target) p.metDay = r.day;
      if (!p.x15Day && p.value >= p.target * 1.5) p.x15Day = r.day;
      if (!p.x2Day && p.value >= p.target * 2) p.x2Day = r.day;
    }
  }
  return [...map.values()].map(p => ({ ...p, met: !!p.metDay }));
}

// 習慣の状況：今期間の値、連続数、最長、今週の達成日数、連続バッジの到達日
export function habitStats(goal, recs, today) {
  const map = new Map();
  for (const r of recs) {
    if (r.day < goal.start_date || r.day > today) continue;
    const k = periodKey(goal, r.day);
    const e = map.get(k) || { minutes: 0, amount: 0, days: new Set() };
    e.minutes += habitMinutes(goal, r);
    e.amount += Number(r.amounts?.[goal.id]) || 0;
    e.days.add(r.day);
    map.set(k, e);
  }
  // 数え方：minutes（時間）／ days（やった日数）／ amount（歩・回などの量の合計）
  const val = k => {
    const e = map.get(k);
    if (!e) return 0;
    return goal.metric === 'days' ? e.days.size : goal.metric === 'amount' ? e.amount : e.minutes;
  };
  const met = k => val(k) >= habitTargetAt(goal, k);
  const first = periodKey(goal, goal.start_date);
  const cur = periodKey(goal, today);

  // 今の連続：今期間がまだ未達でも、前の期間まで続いていれば途切れていない扱い
  let streak = 0;
  let k = met(cur) ? cur : shiftPeriod(goal, cur, -1);
  while (k >= first && met(k)) { streak++; k = shiftPeriod(goal, k, -1); }

  // 最長記録と、連続バッジの到達日
  let best = 0, run = 0;
  const streakBadges = [];
  const steps = streakBadgesOf(goal);
  for (let p = first; p <= cur; p = shiftPeriod(goal, p, 1)) {
    if (met(p)) {
      run++;
      if (run > best) {
        best = run;
        if (steps.includes(run)) streakBadges.push({ n: run, day: periodEnd(goal, p) });
      }
    } else if (p !== cur) run = 0;
  }

  // 毎日の習慣なら「今週 何日/何日」
  let weekMet = 0, weekDays = 0;
  if (!goal.period || goal.period === 'day') {
    for (let d = weekStartOf(today); d <= today; d = addDays(d, 1)) {
      if (d < goal.start_date) continue;
      weekDays++;
      if (met(d)) weekMet++;
    }
  }
  return { value: val(cur), target: habitTargetAt(goal, cur), stage: habitStageAt(goal, cur), met: met(cur), streak, best, weekMet, weekDays, streakBadges, unitLabel: goal.metric === 'days' ? '日' : goal.metric === 'amount' ? goal.unit || '' : '分' };
}

// 記録のうち、その目標の量・測定値が入っているもの（日付順）
// 到達の小目標で _measureFrom（大目標のID）があれば、大目標の測定値も同じものとして使う
export const goalPoints = (goal, recs) => {
  const ids = [goal.id, goal._measureFrom].filter(Boolean);
  const pts = [];
  for (const r of recs) {
    for (const id of ids) {
      const v = r.amounts?.[id];
      if (v != null && v !== '') pts.push({ day: r.day, value: Number(v), at: r.created_at || '' });
    }
  }
  return pts.sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
};

// 積み上げの今の値（足していく／今の合計を入れる）
export function totalValue(goal, recs) {
  const pts = goalPoints(goal, recs);
  if (goal.input_mode === 'total') return pts.length ? pts[pts.length - 1].value : 0;
  let sum = pts.reduce((s, p) => s + p.value, 0);
  // 大目標の量を期間で区切って数える小目標（linkSumGoals で印を付けたもの）
  if (goal._sumFrom) {
    const end = goal.due_date || '9999-12-31';
    for (const p of goalPoints({ id: goal._sumFrom }, recs)) if (p.day >= goal.start_date && p.day <= end) sum += p.value;
  }
  return sum;
}

// 小目標が「大目標と同じ量を、自分の期間だけ数える」ものなら、大目標のIDを _sumFrom に入れる
// 条件：どちらも「やった分を足す」積み上げで、単位が同じ。こうすると記録は大目標に入れるだけで済む
// 到達の小目標も、大目標が到達で単位と方向が同じなら _measureFrom に大目標のIDを入れる（体重85kgの下の105kg・100kg…）
// 測った値は1つなので、記録は大目標に入れるだけで全部の小目標に効く
export function linkSumGoals(goals) {
  const byId = new Map(goals.map(g => [g.id, g]));
  const adds = g => g && g.kind === 'total' && g.input_mode !== 'total';
  const sameUnit = (a, b) => (a.unit || '') === (b.unit || '');
  for (const g of goals) {
    const p = byId.get(g.parent_id);
    g._sumFrom = adds(g) && adds(p) && sameUnit(g, p) ? p.id : null;
    // 単位に加えて「上げる／下げる」も同じときだけ（体重(下げる)の下のベンチプレス(上げる)を同じ値と取り違えない）
    g._measureFrom = g.kind === 'reach' && p?.kind === 'reach' && sameUnit(g, p) && (g.direction || 'up') === (p.direction || 'up') ? p.id : null;
    // 減らす・やめる：段階（小目標）を開始日順に、段階からは親を引けるように
    g._quit = g.kind === 'stage' && p?.kind === 'quit' ? p : null;
    g._habit = g.kind === 'stage' && p?.kind === 'habit' ? p : null; // 習慣（指標）の段階：この期間はこの目標
    // 同じ趣味の「時間で数える習慣」（ストレッチ朝・夜のように複数あるとき、記録で分けて入れられる）
    if (isMinuteHabit(g)) g._minuteIds = goals.filter(o => o.hobby_id === g.hobby_id && isMinuteHabit(o)).map(o => o.id);
    if (g.kind === 'quit' || g.kind === 'habit') g._stages = goals.filter(s => s.parent_id === g.id && s.kind === 'stage').sort((a, b) => a.start_date.localeCompare(b.start_date));
  }
  return goals;
}

export const isBetter = (goal, a, b) => (goal.direction === 'down' ? a < b : a > b);

// 到達目標の状況：最新値・自己ベスト・推移
export function reachStats(goal, recs) {
  const pts = goalPoints(goal, recs);
  let best = null;
  for (const p of pts) if (best == null || isBetter(goal, p.value, best.value)) best = p;
  return { points: pts, latest: pts.length ? pts[pts.length - 1].value : null, best };
}

// 目標の進み具合をひとまとめに（画面表示用）
export function goalProgress(goal, recs, today) {
  if (goal.kind === 'habit') {
    const s = habitStats(goal, recs, today);
    return { ...s, pct: Math.min(1, s.value / (s.target || 1)) };
  }
  if (goal.kind === 'check') return { pct: goal.status === 'done' ? 1 : 0, reached: goal.status === 'done' };
  if (goal.kind === 'quit') {
    const s = quitStats(goal, goal._stages || [], recs, today);
    const cur = s.stageResults.find(r => r.state === 'current');
    return { ...s, pct: cur && cur.days ? cur.met / cur.days : s.today.met ? 1 : 0 };
  }
  if (goal.kind === 'stage' && goal._habit) {
    // 習慣の段階：この段階の期間のうち、目標を達成した期間の数
    const hgoal = goal._habit;
    const end = goal.due_date || '9999-12-31';
    const ps = habitPeriods(hgoal, recs, today).filter(p => periodEnd(hgoal, p.k) >= goal.start_date && p.k <= end);
    let total = null;
    if (goal.due_date) { total = 0; for (let k = periodKey(hgoal, goal.start_date); k <= goal.due_date; k = shiftPeriod(hgoal, k, 1)) total++; }
    const finished = !!goal.due_date && goal.due_date < today;
    const met = ps.filter(p => p.met).length;
    const cleared = finished && ps.length > 0 && met === ps.length;
    return {
      days: ps.length, met, missing: 0, total, cleared, unit: periodOf(hgoal).unit,
      state: goal.start_date > today ? 'future' : finished ? (cleared ? 'cleared' : 'ended') : 'current',
      pct: total ? met / total : ps.length ? met / ps.length : 0,
    };
  }
  if (goal.kind === 'stage') {
    const q = goal._quit;
    if (!q) return { pct: 0 };
    const r = quitStats(q, q._stages || [goal], recs, today).stageResults.find(x => x.stage.id === goal.id);
    const total = goal.due_date ? diffDays(goal.start_date, goal.due_date) + 1 : null;
    return { ...r, total, pct: total ? r.met / total : r.days ? r.met / r.days : 0 };
  }
  if (goal.kind === 'total') {
    const value = totalValue(goal, recs);
    const target = Number(goal.target) || 0;
    const res = { value, target, pct: target ? Math.min(1, value / target) : 0, reached: target > 0 && value >= target };
    if (goal.due_date && !res.reached && goal.status === 'active') Object.assign(res, pace(goal, value, target, today));
    return res;
  }
  // reach
  const s = reachStats(goal, recs);
  const target = Number(goal.target);
  const base = goal.start_value != null ? Number(goal.start_value) : s.points[0]?.value ?? null;
  const cur = s.latest;
  let pct = 0;
  if (cur != null && base != null && target !== base) pct = Math.max(0, Math.min(1, (cur - base) / (target - base)));
  const reached = cur != null && (goal.direction === 'down' ? cur <= target : cur >= target);
  if (reached) pct = 1;
  const res = { ...s, value: cur, target, base, pct, reached };
  if (goal.due_date) res.daysLeft = diffDays(today, goal.due_date);
  return res;
}

// 期限つき積み上げのペース：このままだといつ達成か、1日あとどれだけ必要か
export function pace(goal, value, target, today) {
  const elapsed = Math.max(1, diffDays(goal.start_date, today) + 1);
  const rate = value / elapsed;
  const remaining = Math.max(0, target - value);
  const daysLeft = diffDays(today, goal.due_date);
  const needPerDay = daysLeft > 0 ? remaining / daysLeft : remaining;
  const predicted = rate > 0 ? addDays(today, Math.ceil(remaining / rate)) : null;
  return { daysLeft, needPerDay, predicted, onTrack: predicted != null && predicted <= goal.due_date, rate };
}

// 目標が達成状態か（自動判定する積み上げ・到達のみ）
export function isReached(goal, recs) {
  if (goal.kind === 'total') return goalProgress(goal, recs, '9999-12-31').reached;
  if (goal.kind === 'reach') return reachStats(goal, recs).latest != null && goalProgress(goal, recs, '9999-12-31').reached;
  return false;
}

// ---------- バッジ ----------
export const HOUR_BADGES = [1, 5, 10, 25, 50, 100, 200, 500, 1000];
export const DAY_BADGES = [5, 10, 30, 50, 100, 200, 365, 500, 1000];

// 趣味ごとのバッジ（到達した日つき）：累計時間・記録した日数・習慣の連続・減らす／やめるの節目
// goals はその趣味の目標（習慣と減らす・やめるを中から拾う）
export function hobbyBadges(recs, goals, today) {
  const habitGoals = goals.filter(g => g.kind === 'habit');
  const out = [];
  const sorted = [...recs].sort((a, b) => a.day.localeCompare(b.day));
  let minutes = 0, hi = 0;
  const days = new Set();
  let di = 0;
  for (const r of sorted) {
    minutes += r.minutes || 0;
    while (hi < HOUR_BADGES.length && minutes >= HOUR_BADGES[hi] * 60) {
      out.push({ key: `h${HOUR_BADGES[hi]}`, icon: '⏱', label: `累計${HOUR_BADGES[hi]}時間`, day: r.day });
      hi++;
    }
    days.add(r.day);
    while (di < DAY_BADGES.length && days.size >= DAY_BADGES[di]) {
      out.push({ key: `d${DAY_BADGES[di]}`, icon: '📅', label: `${DAY_BADGES[di]}日記録`, day: r.day });
      di++;
    }
  }
  for (const g of habitGoals) {
    const unit = periodOf(g).unit;
    for (const b of habitStats(g, recs, today).streakBadges) {
      out.push({ key: `s${g.id}-${b.n}`, icon: '🔥', label: `${b.n}${unit}連続（${g.title}）`, day: b.day });
    }
  }
  for (const g of goals.filter(g => g.kind === 'quit')) out.push(...quitStats(g, g._stages || [], recs, today).badges);
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// バッジの一覧（取ったものも、まだのものも）。種類ごとに全段階を並べる
// 各段階：{ label, day（取った日。まだなら null）, rest（まだなら「あと◯」）, ratio（次の1つだけ進み具合 0〜1） }
export function badgeCatalog(recs, goals, today) {
  const got = new Map(hobbyBadges(recs, goals, today).map(b => [b.key, b.day]));
  const habitGoals = goals.filter(g => g.kind === 'habit' && g.status === 'active');
  const minutes = recs.reduce((s, r) => s + (r.minutes || 0), 0);
  const days = new Set(recs.map(r => r.day)).size;
  const group = (title, icon, steps) => {
    let nextMarked = false;
    return {
      title, icon,
      items: steps.map(s => {
        const day = got.get(s.key) ?? null;
        const item = { label: s.label, day, rest: day ? null : s.rest };
        if (!day && !nextMarked) { item.ratio = s.ratio; nextMarked = true; }
        return item;
      }),
    };
  };
  const groups = [
    group('累計時間', '⏱', HOUR_BADGES.map(n => ({ key: `h${n}`, label: `${n}時間`, rest: `あと${fmtMinutes(n * 60 - minutes)}`, ratio: minutes / (n * 60) }))),
    group('記録した日数', '📅', DAY_BADGES.map(n => ({ key: `d${n}`, label: `${n}日`, rest: `あと${n - days}日`, ratio: days / n }))),
  ];
  // 時間を記録しない「減らす・やめる」の趣味では、累計時間のバッジは出さない
  if (!minutes && goals.some(g => g.kind === 'quit')) groups.shift();
  for (const g of habitGoals) {
    const s = habitStats(g, recs, today);
    const unit = periodOf(g).unit;
    groups.push(group(`連続（${g.title}）`, '🔥', streakBadgesOf(g).map(n => ({
      key: `s${g.id}-${n}`, label: `${n}${unit}`,
      rest: `いま${s.streak}${unit}・あと${n - s.streak}${unit}`, ratio: s.streak / n,
    }))));
  }
  // 減らす・やめる：吸わなかった連続・節約した量・節約額
  for (const g of goals.filter(g => g.kind === 'quit')) {
    const s = quitStats(g, g._stages || [], recs, today);
    const u = g.unit || '';
    groups.unshift(
      group(`${g.title}：やめられた連続`, '🌿', QUIT_STREAK_BADGES.map(([n, l]) => ({
        key: `qz${g.id}-${n}`, label: l, rest: `いま${s.zeroStreak}日・あと${n - s.zeroStreak}日`, ratio: s.zeroStreak / n,
      }))),
      group(`${g.title}：節約した${u || '量'}`, '🚭', QUIT_SAVED_BADGES.map(n => ({
        key: `qs${g.id}-${n}`, label: `${n}${u}`, rest: `あと${fmtNum(n - s.saved)}${u}`, ratio: s.saved / n,
      }))),
    );
    if (s.price) {
      groups.splice(2, 0, group(`${g.title}：節約額`, '💰', QUIT_YEN_BADGES.map(n => ({
        key: `qy${g.id}-${n}`, label: fmtYen(n), rest: `あと${fmtYen(n - s.yen)}`, ratio: s.yen / n,
      }))));
    }
  }
  return groups;
}

// 次に届きそうなバッジ（あとどれだけか）
export function nextBadge(recs) {
  const minutes = recs.reduce((s, r) => s + (r.minutes || 0), 0);
  const days = new Set(recs.map(r => r.day)).size;
  const h = HOUR_BADGES.find(n => minutes < n * 60);
  const d = DAY_BADGES.find(n => days < n);
  const cands = [];
  if (h) cands.push({ label: `累計${h}時間`, rest: `あと${fmtMinutes(h * 60 - minutes)}`, ratio: minutes / (h * 60) });
  if (d) cands.push({ label: `${d}日記録`, rest: `あと${d - days}日`, ratio: days / d });
  return cands.sort((a, b) => b.ratio - a.ratio)[0] || null;
}

// ---------- 気づき ----------
// 目標が遅れていそうなこと・途切れそうなことを集める。level: late（期限切れ）/ warn（注意）/ info（お知らせ）
// key はその日のうちに「×」で隠すための識別子
export function insights(hobbies, goals, records, today) {
  const out = [];
  const add = (level, hobby, goal, kind, text, action) => out.push({ level, hobby, goal, key: `${kind}:${goal?.id || hobby.id}`, text, action });
  for (const hb of hobbies.filter(x => !x.archived)) {
    const recs = records.filter(r => r.hobby_id === hb.id);
    const active = goals.filter(g => g.hobby_id === hb.id && g.status === 'active');
    for (const g of active) {
      // 減らす・やめるの段階は期間が過ぎるのが普通なので「期限切れ」扱いしない（毎日の入力はホームの「今日」で促す）
      if (g.kind === 'quit' || g.kind === 'stage') continue;
      const unit = g.unit || '';
      const p = goalProgress(g, recs, today);
      const overdue = g.due_date && g.due_date < today && g.kind !== 'habit' && !p.reached;
      if (overdue) {
        const now = g.kind === 'total' ? `（${fmtNum(p.value)}/${fmtNum(p.target)}${unit}）` : g.kind === 'reach' && p.value != null ? `（いま ${fmtNum(p.value)}${unit}）` : '';
        add('late', hb, g, 'overdue', `「${g.title}」の期限を${diffDays(g.due_date, today)}日過ぎています${now}`, 'goal');
        continue;
      }
      if (g.kind === 'total' && g.due_date && !p.reached && p.predicted && !p.onTrack && diffDays(g.start_date, today) >= 7) {
        // 期限まで2か月以上あるものは急ぎではないのでお知らせ扱い
        add(p.daysLeft > 60 ? 'info' : 'warn', hb, g, 'pace', `「${g.title}」このままだと期限（${shortDay(g.due_date)}）に間に合いません。あと${p.daysLeft}日で${fmtNum(p.target - p.value)}${unit}、${fmtRate(p.needPerDay, unit)}ペースが必要（いまは${fmtRate(p.rate, unit, p.needPerDay)}）`, 'goal');
      }
      if (g.kind === 'check' && g.due_date && diffDays(today, g.due_date) <= 7) {
        add('warn', hb, g, 'due', `「${g.title}」の期限まであと${diffDays(today, g.due_date)}日`, 'goal');
      }
      if (g.kind === 'reach' && !g._measureFrom) { // 大目標の測定値を使う小目標は、大目標の側で1回だけ知らせる
        const last = p.points.length ? p.points[p.points.length - 1].day : null;
        const since = last ? diffDays(last, today) : diffDays(g.start_date, today);
        if (since >= 14) add('info', hb, g, 'measure', last ? `「${g.title}」最後に測ってから${since}日たっています` : `「${g.title}」まだ一度も測っていません`, 'record');
      }
      if (g.kind === 'habit') {
        const s = habitStats(g, recs, today);
        if ((!g.period || g.period === 'day') && !s.met && s.streak >= 3) {
          add('warn', hb, g, 'streak', `「${g.title}」今日まだです（🔥${s.streak}日連続中・あと${fmtNum(s.target - s.value)}${s.unitLabel}）`, 'record');
        }
        if (g.period === 'week' && !s.met) {
          const left = 7 - diffDays(weekStartOf(today), today); // 今日を含む今週の残り日数
          const need = s.target - s.value;
          const tight = g.metric === 'days' ? need >= left : left <= 2;
          if (tight) add('warn', hb, g, 'week', `「${g.title}」今週あと${left}日で${fmtNum(need)}${s.unitLabel}${g.metric === 'days' ? '必要' : '足りていません'}${s.streak ? `（🔥${s.streak}週連続中）` : ''}`, 'record');
        }
        if (g.period === 'month' && !s.met) {
          const left = diffDays(today, monthEndOf(today)) + 1; // 今日を含む今月の残り日数
          const need = s.target - s.value;
          const tight = g.metric === 'days' ? need >= left : left <= 7;
          if (tight) add('warn', hb, g, 'month', `「${g.title}」今月あと${left}日で${fmtNum(need)}${s.unitLabel}${g.metric === 'days' ? '必要' : '足りていません'}${s.streak ? `（🔥${s.streak}か月連続中）` : ''}`, 'record');
        }
      }
    }
    if (active.length) {
      const last = recs.reduce((m, r) => (r.day > m ? r.day : m), '');
      const since = last ? diffDays(last, today) : null;
      if (since != null && since >= 7) add('info', hb, null, 'idle', `${since}日間記録がありません`, 'record');
    }
  }
  const order = { late: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

// ---------- サマリ ----------
// 期間内の趣味ごとの集計
export function summarize(hobbies, records, events, from, to, goals = [], today = to) {
  const inRange = d => d >= from && d <= to;
  const rows = hobbies.map(h => {
    const recs = records.filter(r => r.hobby_id === h.id && inRange(r.day));
    const moods = [0, 0, 0, 0, 0];
    for (const r of recs) if (r.mood) moods[5 - r.mood]++;
    const evs = events.filter(e => e.hobby_id === h.id && inRange(e.day));
    // 減らす・やめるの、期間内に節約できた量と金額
    const quits = goals.filter(g => g.hobby_id === h.id && g.kind === 'quit').map(g => {
      const all = records.filter(r => r.hobby_id === h.id);
      let saved = 0, met = 0, n = 0;
      const end = to < today ? to : today;
      for (let d = from > g.start_date ? from : g.start_date; d <= end; d = addDays(d, 1)) {
        const q = quitDay(g, g._stages || [], all, d);
        n++;
        if (q.saved != null) saved += q.saved;
        if (q.met) met++;
      }
      return { goal: g, saved, yen: saved * (Number(g.unit_price) || 0), met, days: n };
    }).filter(q => q.days);
    return {
      quits,
      hobby: h,
      minutes: recs.reduce((s, r) => s + (r.minutes || 0), 0),
      days: new Set(recs.map(r => r.day)).size,
      count: recs.length,
      moods,
      photos: recs.filter(r => r.photo).length,
      done: evs.filter(e => e.kind === 'goal_done'),
      bests: evs.filter(e => e.kind === 'best'),
      notes: recs.filter(r => r.note),
      items: itemTotals(recs),
    };
  });
  const all = records.filter(r => inRange(r.day));
  return {
    rows,
    minutes: rows.reduce((s, r) => s + r.minutes, 0),
    days: new Set(all.map(r => r.day)).size,
    done: rows.reduce((s, r) => s + r.done.length, 0),
    bests: rows.reduce((s, r) => s + r.bests.length, 0),
  };
}

// ---------- 内訳（プッシュアップ30回 など） ----------
// 過去の記録の内訳から、名前の候補を作る（よく使う順、同じ回数なら最近の順）。単位は最後に使ったもの
export function itemNames(recs) {
  const m = new Map();
  for (const r of [...recs].sort((a, b) => a.day.localeCompare(b.day))) {
    for (const it of r.items || []) {
      if (!it.name) continue;
      const e = m.get(it.name) || { name: it.name, unit: '', goal_id: null, count: 0, last: '' };
      e.count++;
      e.last = r.day;
      if (it.unit) e.unit = it.unit;
      e.goal_id = it.goal_id || null; // 前回どの目標の内訳にしたか
      m.set(it.name, e);
    }
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

// 内訳の合計（名前と単位ごと）
export function itemTotals(recs) {
  const m = new Map();
  for (const r of recs) {
    for (const it of r.items || []) {
      if (!it.name) continue;
      const k = `${it.name}|${it.unit || ''}`;
      const e = m.get(k) || { name: it.name, unit: it.unit || '', value: 0, days: new Set() };
      e.value += Number(it.value) || 0;
      e.days.add(r.day);
      m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => b.days.size - a.days.size);
}

// ---------- カレンダーの濃さ ----------
// その趣味で「どれだけやったか」を表す量の種類。時間と、量を足していく目標の単位ごと（同じ単位は1つにまとめる）
// 測定値（到達）や「今の合計を入れる」積み上げは、その日の頑張りの量ではないので入れない
// 内訳（プッシュアップ30回など）も単位ごとに入れる。内訳の単位が目標と同じなら同じ種類にまとめる
export function heatMetrics(goals, recs) {
  const metrics = [];
  if (recs.some(r => r.minutes > 0)) metrics.push({ key: 'min', label: '時間', goalIds: null, unit: null });
  const byUnit = new Map();
  for (const g of goals) {
    const adds = (g.kind === 'total' && g.input_mode !== 'total' && !g._sumFrom) || (g.kind === 'habit' && g.metric === 'amount');
    if (!adds) continue;
    const unit = g.unit || g.title;
    if (!byUnit.has(unit)) byUnit.set(unit, []);
    byUnit.get(unit).push(g.id);
  }
  // 目標の内訳にした行は目標の量に含まれているので、ここでは目標なし（履歴）の行だけを見る
  for (const r of recs) for (const it of r.items || []) if (it.name && !it.goal_id && !byUnit.has(it.unit || it.name)) byUnit.set(it.unit || it.name, []);
  for (const [unit, goalIds] of byUnit) {
    const m = { key: `u:${unit}`, label: unit, goalIds, unit };
    if (recs.some(r => metricValue(m, [r]) > 0)) metrics.push(m);
  }
  return metrics;
}

// ある日（その日の記録 rs）の、その種類の量
// 目標の量は目標ごとに合計して大きいほう（毎日の歩数と毎週の歩数の二重計上を防ぐ）。
// 内訳は「目標なし（履歴）」の行だけを同じ単位で足す（目標の内訳にした行は目標の量にもう入っている）
export function metricValue(m, rs) {
  if (!m.goalIds) return rs.reduce((s, r) => s + (r.minutes || 0), 0);
  const goalPart = Math.max(0, ...m.goalIds.map(id => rs.reduce((s, r) => s + (Number(r.amounts?.[id]) || 0), 0)));
  const itemPart = rs.reduce((s, r) => s + (r.items || [])
    .filter(it => !it.goal_id && (it.unit || it.name) === m.unit).reduce((t, it) => t + (Number(it.value) || 0), 0), 0);
  return goalPart + itemPart;
}

// 日ごとの濃さ（0〜4）。basis: 'auto'（全部の平均）／'minutes'（時間の固定の区切り）／'u:単位'（その量だけ）
export function heatLevels(goals, recs, basis = 'auto') {
  const act = activityByDay(recs);
  const levels = new Map();
  // 減らす・やめる：節約できた量で塗る（基準どおり全部節約＝一番濃い、節約0＝一番薄い、入力なし＝色なし）
  const quit = goals.find(g => g.kind === 'quit');
  if (quit && (basis === 'auto' || basis === 'quit')) {
    const base = Number(quit.target) || 1;
    for (let d = quit.start_date, end = todayStr(); d <= end; d = addDays(d, 1)) {
      const q = quitDay(quit, quit._stages || [], recs, d);
      if (q.saved == null) continue;
      levels.set(d, q.saved >= base ? 4 : Math.max(1, Math.ceil((q.saved / base) * 4)));
    }
    return levels;
  }
  if (basis === 'minutes') {
    for (const [day, a] of act) levels.set(day, a.minutes === 0 ? 1 : a.minutes <= 20 ? 1 : a.minutes <= 40 ? 2 : a.minutes <= 60 ? 3 : 4);
    return levels;
  }
  let metrics = heatMetrics(goals, recs);
  if (basis !== 'auto') metrics = metrics.filter(m => m.key === basis);
  // 種類ごとの日ごとの量
  const recsByDay = new Map();
  for (const r of recs) { if (!recsByDay.has(r.day)) recsByDay.set(r.day, []); recsByDay.get(r.day).push(r); }
  const daily = metrics.map(m => {
    const byDay = new Map();
    for (const [day, rs] of recsByDay) { const v = metricValue(m, rs); if (v) byDay.set(day, v); }
    return byDay;
  });
  // 種類ごとの「ふだんの量」＝記録した日の量の上位25%の境目
  const refs = daily.map(per => {
    const vals = [...per.values()].sort((a, b) => a - b);
    return vals.length ? vals[Math.floor((vals.length - 1) * 0.75)] || vals[vals.length - 1] : 1;
  });
  for (const day of act.keys()) {
    if (!metrics.length) { levels.set(day, 1); continue; }
    const score = daily.reduce((s, per, i) => s + Math.min(1, (per.get(day) || 0) / refs[i]), 0) / metrics.length;
    levels.set(day, Math.max(1, Math.min(4, Math.ceil(score * 4))));
  }
  return levels;
}

// 日ごとの合計時間と記録件数（カレンダーの塗りつぶし用。時間なしの記録も「やった日」に数える）
export function activityByDay(recs) {
  const m = new Map();
  for (const r of recs) {
    const e = m.get(r.day) || { minutes: 0, count: 0 };
    e.minutes += r.minutes || 0;
    e.count++;
    m.set(r.day, e);
  }
  return m;
}
