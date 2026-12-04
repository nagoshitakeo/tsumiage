// 隠しトロフィー：自分で狙っていないところで、ある日ふっと取れる「おまけの達成」
// 取るまでは名前を伏せて「？？？」とヒントだけ見せる。段階のあるものは、まとめて1つのグループにする
import { addDays, diffDays, goalPoints, habitMinutes, quitDay, fmtNum, fmtMinutes, habitPeriods, periodOf } from './logic.js';

// 全体のトロフィーをまとめる仮の「趣味」（表示用）
export const ALL_HOBBY = { id: null, name: '全体', icon: '🏆', color: '#d4a017' };

// [{day, v}] を日付順に足していき、n に届いた日
function cumDay(points, n) {
  let s = 0;
  for (const p of [...points].sort((a, b) => a.day.localeCompare(b.day))) {
    s += p.v;
    if (s >= n) return p.day;
  }
  return null;
}
// [{day, v}] の v（その時点までの最大）が n に届いた日
function maxDay(points, n) {
  for (const p of [...points].sort((a, b) => a.day.localeCompare(b.day))) if (p.v >= n) return p.day;
  return null;
}
const count = days => days.sort().map(day => ({ day, v: 1 })); // 「こういう日が何回」用
const sumBy = (recs, f) => recs.map(r => ({ day: r.day, v: Number(f(r)) || 0 })).filter(p => p.v);
const localHour = r => (r.created_at ? new Date(r.created_at).getHours() : null);
const uniq = xs => [...new Set(xs)];

// 段階のあるトロフィーのグループ。steps：[[n, 名前], ...]、reach(n) → 取った日
function group(out, { key, hobby, icon, title, hint, steps, reach, unit = '' }) {
  out.push({
    key, hobby, icon, title, hint,
    items: steps.map(([n, name]) => ({ key: `${key}-${n}`, n, name, need: `${fmtNum(n)}${unit}`, day: reach(n) })),
  });
}

export function trophies({ hobbies, goals, records, today }) {
  const out = [];
  const active = hobbies.filter(h => !h.archived);
  const recsOf = id => records.filter(r => r.hobby_id === id);
  const goalsOf = id => goals.filter(g => g.hobby_id === id);
  const all = records.filter(r => r.day <= today);

  // ===== 全体 =====
  group(out, {
    key: 'rec', hobby: null, icon: '📝', title: '記録の数', hint: '記録をつけた回数', unit: '件',
    steps: [[10, 'はじめの十歩'], [30, '積み上げ始め'], [50, '半百'], [100, '百の記録'], [200, '二百の足跡'], [300, '三百の石段'], [500, '五百羅漢'], [800, '八百万の記録']],
    reach: n => cumDay(all.map(r => ({ day: r.day, v: 1 })), n),
  });
  group(out, {
    key: 'photo', hobby: null, icon: '📷', title: '写真', hint: '写真に関係あり', unit: '枚',
    steps: [[10, 'シャッターを切る'], [25, '撮る習慣'], [50, 'フォトログ'], [100, 'アルバム1冊'], [200, '写真家'], [300, '個展が開ける']],
    reach: n => cumDay(all.filter(r => r.photo).map(r => ({ day: r.day, v: 1 })), n),
  });
  group(out, {
    key: 'note', hobby: null, icon: '💬', title: 'ひとこと', hint: 'ひとことに関係あり', unit: '件',
    steps: [[10, 'つぶやき'], [30, '日記帳'], [50, 'エッセイスト'], [100, '百の言葉'], [200, '自叙伝']],
    reach: n => cumDay(all.filter(r => r.note).map(r => ({ day: r.day, v: 1 })), n),
  });
  group(out, {
    key: 'lol', hobby: null, icon: '🤣', title: 'ワロ', hint: 'ひとことの言い回しに関係あり', unit: '回',
    steps: [[3, 'ワロタ'], [10, '大草原'], [30, '草不可避'], [50, '笑う門には福来る']],
    reach: n => cumDay(all.filter(r => /ワロ|笑|草/.test(r.note || '')).map(r => ({ day: r.day, v: 1 })), n),
  });

  // 何かしら記録した日の連続（最長）
  const recDays = uniq(all.map(r => r.day)).sort();
  const runPts = [];
  for (let i = 0, run = 0; i < recDays.length; i++) {
    run = i && diffDays(recDays[i - 1], recDays[i]) === 1 ? run + 1 : 1;
    runPts.push({ day: recDays[i], v: run });
  }
  group(out, {
    key: 'run', hobby: null, icon: '📆', title: '皆勤', hint: '毎日つづけること', unit: '日連続',
    steps: [[4, '三日坊主卒業'], [7, '一週間皆勤'], [14, '二週間皆勤'], [30, 'ひと月皆勤'], [60, 'ふた月皆勤'], [100, '百日連続'], [180, '半年皆勤']],
    reach: n => maxDay(runPts, n),
  });

  // 全部の趣味を1日で（その日すでにあった趣味だけで数える。3つ以上のとき）
  const fullDays = recDays.filter(d => {
    const there = active.filter(h => (h.created_at || '').slice(0, 10) <= d || recsOf(h.id).some(r => r.day <= d));
    return there.length >= 3 && there.every(h => all.some(r => r.hobby_id === h.id && r.day === d));
  });
  group(out, {
    key: 'full', hobby: null, icon: '🎪', title: '全員集合', hint: '1日でたくさんの趣味を', unit: '日',
    steps: [[1, '全員集合'], [3, 'チーム結成'], [7, 'フルメンバーの一週間'], [14, 'レギュラー陣'], [30, 'オールスター'], [60, 'ドリームチーム'], [100, '百日の大所帯']],
    reach: n => cumDay(count(fullDays), n),
  });

  // パーフェクトデー：その日に数える毎日の習慣（2つ以上）を全部達成
  const dailyHabits = goals.filter(g => g.kind === 'habit' && (!g.period || g.period === 'day') && g.status !== 'dropped' && active.some(h => h.id === g.hobby_id));
  const habitDayVal = (g, d) => {
    const rs = all.filter(r => r.hobby_id === g.hobby_id && r.day === d);
    if (g.metric === 'days') return rs.length;
    if (g.metric === 'amount') return rs.reduce((s, r) => s + (Number(r.amounts?.[g.id]) || 0), 0);
    return rs.reduce((s, r) => s + habitMinutes(g, r), 0);
  };
  const perfectDays = recDays.filter(d => {
    const hs = dailyHabits.filter(g => g.start_date <= d && (!g.done_at || g.done_at >= d));
    return hs.length >= 2 && hs.every(g => habitDayVal(g, d) >= g.target);
  });
  group(out, {
    key: 'perfect', hobby: null, icon: '💯', title: 'パーフェクトデー', hint: '毎日の習慣を全部', unit: '日',
    steps: [[1, 'パーフェクトデー'], [7, '完璧が板につく'], [14, '完璧主義者'], [30, 'ひと月ぶんの完璧'], [60, '完璧の常連'], [100, '百の完璧']],
    reach: n => cumDay(count(perfectDays), n),
  });
  const pWeeks = [];
  for (let i = 0, run = 0; i < perfectDays.length; i++) {
    run = i && diffDays(perfectDays[i - 1], perfectDays[i]) === 1 ? run + 1 : 1;
    if (run % 7 === 0) pWeeks.push(perfectDays[i]);
  }
  group(out, {
    key: 'pweek', hobby: null, icon: '👑', title: 'パーフェクトウィーク', hint: '完璧な日を続けて', unit: '週',
    steps: [[1, 'パーフェクトウィーク'], [4, 'パーフェクトマンス'], [12, 'パーフェクトシーズン']],
    reach: n => cumDay(count(pWeeks), n),
  });

  // 時間帯（記録をつけた時刻）
  group(out, {
    key: 'morning', hobby: null, icon: '🌅', title: '朝の記録', hint: '時間帯に関係あり', unit: '回',
    steps: [[1, '朝活の人'], [5, '早起きは三文の徳'], [10, '朝型人間'], [30, '朝の支配者'], [50, '日の出とともに'], [100, '夜明けの番人']],
    reach: n => cumDay(all.filter(r => { const hr = localHour(r); return hr != null && hr >= 4 && hr < 7; }).map(r => ({ day: r.day, v: 1 })), n),
  });
  group(out, {
    key: 'night', hobby: null, icon: '🌙', title: '夜の記録', hint: '時間帯に関係あり', unit: '回',
    steps: [[1, '夜ふかし職人'], [5, '夜の住人'], [10, 'ミッドナイト'], [30, 'フクロウ']],
    reach: n => cumDay(all.filter(r => { const hr = localHour(r); return hr != null && (hr >= 23 || hr < 4); }).map(r => ({ day: r.day, v: 1 })), n),
  });

  // 気分
  group(out, {
    key: 'happy', hobby: null, icon: '😆', title: 'ごきげん', hint: '気分に関係あり', unit: '回',
    steps: [[10, 'ごきげん'], [30, '上機嫌'], [100, '幸せの百回']],
    reach: n => cumDay(all.filter(r => r.mood === 5).map(r => ({ day: r.day, v: 1 })), n),
  });
  const downDays = uniq(all.filter(r => r.mood && r.mood <= 2).map(r => r.day));
  const bounce = downDays.filter(d => recDays.includes(addDays(d, 1))).map(d => addDays(d, 1));
  group(out, {
    key: 'bounce', hobby: null, icon: '🌱', title: '立ち直り', hint: 'つらい日のあとに', unit: '回',
    steps: [[1, '落ち込んでも来た'], [5, '折れない心'], [10, '七転び八起き']],
    reach: n => cumDay(count(bounce), n),
  });
  // おかえり：7日以上あいたあと、また記録
  const back = [];
  for (const h of active) {
    const ds = uniq(recsOf(h.id).filter(r => r.day <= today).map(r => r.day)).sort();
    for (let i = 1; i < ds.length; i++) if (diffDays(ds[i - 1], ds[i]) > 7) back.push(ds[i]);
  }
  group(out, {
    key: 'back', hobby: null, icon: '🏠', title: 'おかえり', hint: 'しばらくぶりに', unit: '回',
    steps: [[1, 'おかえり'], [3, 'また来たね']],
    reach: n => cumDay(count(back), n),
  });
  // 季節
  const onMD = md => recDays.find(d => d.slice(5) === md) || null;
  group(out, {
    key: 'season', hobby: null, icon: '🎍', title: '特別な日', hint: '暦に関係あり',
    steps: [[1, '聖夜の努力'], [2, '大晦日も積む'], [3, '書き初め']],
    reach: n => onMD({ 1: '12-24', 2: '12-31', 3: '01-01' }[n]),
  });

  // ===== 趣味ごと =====
  for (const h of active) {
    const recs = recsOf(h.id).filter(r => r.day <= today);
    const gs = goalsOf(h.id);
    const tops = gs.filter(g => !g.parent_id);
    const items = recs.flatMap(r => (r.items || []).map(it => ({ ...it, day: r.day })));

    // 指標（習慣・積み上げ）から自動で作るトロフィー
    for (const g of tops.filter(g => g.kind === 'habit' && g.status !== 'dropped')) metricTrophies(out, h, g, recs, today);
    for (const g of tops.filter(g => g.kind === 'total' && g.input_mode !== 'total' && g.status !== 'dropped')) totalTrophies(out, h, g, recs);

    // ビフォーアフター：最初の写真から◯日たって、また写真つきの記録
    const photoDays = uniq(recs.filter(r => r.photo).map(r => r.day)).sort();
    if (photoDays.length) {
      const first = photoDays[0];
      group(out, {
        key: `ba${h.id}`, hobby: h.id, icon: '🖼', title: 'ビフォーアフター', hint: '写真と、時のながれ',
        steps: [[30, 'ひと月前の自分'], [90, '季節がひとつ'], [180, '半年前の自分'], [365, '一年前の自分']],
        reach: n => photoDays.find(d => diffDays(first, d) >= n) || null,
      });
    }

    // 歩数（単位「歩」の目標）
    const stepIds = gs.filter(g => g.unit === '歩').map(g => g.id);
    if (stepIds.length) {
      const daySteps = new Map();
      for (const r of recs) {
        const v = stepIds.reduce((s, id) => Math.max(s, Number(r.amounts?.[id]) || 0), 0); // 同じ日に毎日・毎週の両方へ入れても二重にしない
        if (v) daySteps.set(r.day, (daySteps.get(r.day) || 0) + v);
      }
      const pts = [...daySteps].map(([day, v]) => ({ day, v }));
      group(out, {
        key: `walkday${h.id}`, hobby: h.id, icon: '👟', title: '1万歩の日', hint: '1日でたくさん歩く', unit: '日',
        steps: [[1, '1万歩の日'], [7, '1万歩の一週間'], [30, '健脚'], [60, '韋駄天'], [100, '百日一万歩']],
        reach: n => cumDay(count(pts.filter(p => p.v >= 10000).map(p => p.day)), n),
      });
      group(out, {
        key: `walkbig${h.id}`, hobby: h.id, icon: '🦶', title: '2万歩の日', hint: '1日でとてもたくさん歩く',
        steps: [[1, 'スーパーウォーカー']],
        reach: () => maxDay(pts, 20000),
      });
    }

    // 膝つきから卒業
    if (items.some(it => /膝/.test(it.name) && /プッシュアップ|腕立て/.test(it.name))) {
      group(out, {
        key: `knee${h.id}`, hobby: h.id, icon: '🦵', title: '膝卒業', hint: '内訳の名前に関係あり',
        steps: [[1, '膝卒業']],
        reach: () => items.filter(it => /プッシュアップ|腕立て/.test(it.name) && !/膝/.test(it.name)).map(it => it.day).sort()[0] || null,
      });
    }

    // 減らす到達（体重など）
    for (const g of tops.filter(g => g.kind === 'reach' && g.direction === 'down' && g.start_value != null)) {
      const pts = goalPoints(g, recs);
      const start = Number(g.start_value);
      const u = g.unit || '';
      const loss = pts.map(p => ({ day: p.day, v: start - p.value }));
      group(out, {
        key: `loss${g.id}`, hobby: h.id, icon: '⚖️', title: `${g.title}の減り`, hint: 'はじめからどれだけ減ったか', unit: u,
        steps: [[1, `最初の1${u}`], [3, `3${u}の手応え`], [5, `5${u}の壁`], [10, `二桁減`], [15, `15${u}の景色`], [20, `別人級`], [25, `生まれ変わり`]].filter(([n]) => n <= start - Number(g.target) + 0.001),
        reach: n => maxDay(loss, n - 1e-9),
      });
      // 10 の区切りを下回る（110 → 100台、100 → 二桁…）
      const marks = [];
      for (let m = Math.floor(start / 10) * 10; m > Number(g.target); m -= 10) marks.push(m);
      if (marks.length) {
        group(out, {
          key: `line${g.id}`, hobby: h.id, icon: '📉', title: `${g.title}の区切り`, hint: 'キリのいい数字を下回る',
          steps: marks.map(m => [m, m === 100 ? '二桁の世界へ' : `${m - 10}${u}台へ`]),
          reach: m => (pts.find(p => p.value < m) || {}).day || null,
        });
      }
      // 増えたあと、次の計測で押し返した
      const pushes = [];
      for (let i = 2; i < pts.length; i++) if (pts[i - 1].value > pts[i - 2].value && pts[i].value < pts[i - 1].value) pushes.push(pts[i].day);
      group(out, {
        key: `push${g.id}`, hobby: h.id, icon: '🛡', title: '押し返し', hint: '増えたあとに', unit: '回',
        steps: [[1, '押し返した'], [5, '粘り腰'], [10, '不屈']],
        reach: n => cumDay(count(pushes), n),
      });
    }

    // 時間の習慣が2つ以上（ストレッチ朝・夜）：同じ日に全部達成
    const minuteHabits = gs.filter(g => g.kind === 'habit' && (g.metric || 'minutes') === 'minutes' && (!g.period || g.period === 'day') && g.status !== 'dropped');
    if (minuteHabits.length >= 2) {
      const both = uniq(recs.map(r => r.day)).filter(d => minuteHabits.every(g => g.start_date <= d && habitDayVal(g, d) >= g.target));
      group(out, {
        key: `combo${h.id}`, hobby: h.id, icon: '🔁', title: `${minuteHabits.map(g => g.title).join('・')}`, hint: '時間の習慣を同じ日に全部', unit: '日',
        steps: [[1, 'コンプリート'], [7, '朝晩コンプ'], [30, 'ひと月コンプ'], [60, 'ふた月コンプ'], [100, '百日コンプ']],
        reach: n => cumDay(count(both), n),
      });
    }

    // 量の習慣が2つ以上（英語のテキスト・hapa）：同じ日に両方
    const amountHabits = gs.filter(g => g.kind === 'habit' && g.metric === 'amount' && (!g.period || g.period === 'day') && g.status !== 'dropped');
    if (amountHabits.length >= 2) {
      const both = uniq(recs.map(r => r.day)).filter(d => amountHabits.every(g => g.start_date <= d && habitDayVal(g, d) >= g.target));
      group(out, {
        key: `dual${h.id}`, hobby: h.id, icon: '⚔️', title: `${amountHabits.map(g => g.title).join('と')}`, hint: '同じ日に全部', unit: '日',
        steps: [[1, '二刀流'], [7, '二刀流の一週間'], [30, '二刀流の達人'], [60, '宮本武蔵'], [100, '百日二刀流']],
        reach: n => cumDay(count(both), n),
      });
    }

    // 中学やり直し（全34レッスン）
    const redo = items.filter(it => /中学やり直し/.test(it.name));
    if (redo.length) {
      group(out, {
        key: `redo${h.id}`, hobby: h.id, icon: '🎒', title: '中学やり直し（全34レッスン）', hint: '教材の進み具合', unit: 'レッスン',
        steps: [[1, '入学式'], [5, '1学期'], [10, '夏休み明け'], [17, '折り返し'], [25, '受験生'], [30, 'ラストスパート'], [34, '中学卒業（2回目）']],
        reach: n => cumDay(redo.map(it => ({ day: it.day, v: Number(it.value) || 0 })), n),
      });
    }
    // 並行読書：同じ週に2冊以上の本（内訳の名前）
    if (gs.some(g => g.unit === '冊')) {
      const weeks = new Map();
      for (const it of items) {
        const k = addDays(it.day, -((new Date(it.day).getDay() + 6) % 7));
        if (!weeks.has(k)) weeks.set(k, new Set());
        weeks.get(k).add(it.name);
        if (weeks.get(k).size >= 2 && !weeks.get(k).day) weeks.get(k).day = it.day;
      }
      group(out, {
        key: `para${h.id}`, hobby: h.id, icon: '📑', title: '並行読書', hint: '内訳の本の名前に関係あり',
        steps: [[1, '並行読書']],
        reach: () => [...weeks.values()].map(s => s.day).filter(Boolean).sort()[0] || null,
      });
    }
    // 線の練習から文字へ（ペン字）
    if (items.some(it => /線の練習/.test(it.name))) {
      group(out, {
        key: `line2char${h.id}`, hobby: h.id, icon: '🖋', title: '線から文字へ', hint: '内訳の名前に関係あり',
        steps: [[1, '線から文字へ']],
        reach: () => items.filter(it => !/線/.test(it.name)).map(it => it.day).sort()[0] || null,
      });
    }

    // 減らす・やめる：ゼロの日、節約額
    for (const g of tops.filter(g => g.kind === 'quit')) {
      const days = [];
      for (let d = g.start_date; d <= today; d = addDays(d, 1)) days.push(quitDay(g, g._stages || [], recs, d));
      group(out, {
        key: `zero${g.id}`, hobby: h.id, icon: '🌬', title: 'ゼロの日', hint: '1本もの日', unit: '日',
        steps: [[1, 'ゼロの日'], [7, '澄んだ一週間'], [14, '肺が喜ぶ'], [30, 'ひと月ゼロ'], [60, 'ふた月ゼロ'], [90, '吸わない人']],
        reach: n => cumDay(count(days.filter(d => d.amount === 0).map(d => d.day)), n),
      });
      const price = Number(g.unit_price) || 0;
      if (price) {
        group(out, {
          key: `yen${g.id}`, hobby: h.id, icon: '🍜', title: '浮いたお金で', hint: '節約したお金', unit: '円',
          steps: [[1000, 'ラーメン1杯'], [1500, 'タバコ代で本1冊'], [3000, '本2冊と喫茶店'], [5000, 'ちょっといい焼肉'], [10000, 'ラーメン10杯分'],
            [20000, '新しいスニーカー'], [30000, 'ジムの3か月分'], [50000, '温泉旅行'], [80000, '新しいスマホの頭金'], [100000, '十万円の煙']],
          reach: n => cumDay(days.filter(d => d.saved).map(d => ({ day: d.day, v: d.saved * price })), n),
        });
      }
    }
  }
  return out.filter(gr => gr.items.length);
}

// 取ったトロフィーを平らに（日付順）
export const earnedTrophies = groups => groups.flatMap(gr => gr.items.filter(t => t.day).map(t => ({ ...t, group: gr })))
  .sort((a, b) => a.day.localeCompare(b.day));

// ===== 指標から自動で作るトロフィー =====
// 期間の種類ごとの刻み（理想のペースで3か月〜半年、2倍ペースなら1年ぶんまで）
const METRIC_STEPS = {
  day: { count: [1, 7, 30, 60, 100, 180], streak: [3, 7, 14, 30, 60, 100, 180], total: [7, 30, 90, 180, 360] },
  week: { count: [1, 4, 13, 26], streak: [2, 4, 8, 13, 26], total: [4, 13, 26, 52] },
  month: { count: [1, 3, 6, 12], streak: [2, 3, 6, 12], total: [1, 3, 6, 12] },
};
const MEDALS = ['はじめての達成', 'ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤモンド'];
const STREAK_WORDS = ['火がついた', '習慣の芽', '根を張る', 'もはや日常', '鉄人', '不動', '伝説'];
const TOTAL_WORDS = ['積み上げ開始', 'ひと山越え', '大台', '金字塔', '天井知らず'];

// 単位ごとの、名前つきの節目（[数, 名前]）。この単位の指標の累計はこれを使う
const NAMED_TOTALS = {
  '歩': [[60000, 'フルマラソン（42km）'], [143000, 'ウルトラマラソン（100km）'], [285000, '東京→静岡（200km）'], [500000, '東京→名古屋（350km）'],
    [715000, '東京→大阪（500km）'], [1000000, '百万歩'], [1570000, '東京→福岡（1100km）'], [2000000, '東京→鹿児島（1400km）'], [3000000, '三百万歩'], [3600000, '日本縦断（2500km）'], [5000000, '五百万歩'], [6600000, '東京→バンコク（4600km）']],
  'rep': [[100, '百回の汗'], [500, '五百の腕'], [1000, '千本ノック'], [3000, '三千世界'], [5000, '鉄の意志'], [10000, '一万回の鍛錬'], [20000, '二万回の鍛錬'], [30000, '三万の頂'], [36000, '鋼の肉体']],
  '冊': [[1, '1冊読了'], [3, '三冊の山'], [5, '本の虫'], [10, '十冊の棚'], [15, '読書家'], [20, '小さな図書館'], [24, '年24冊の書斎']],
  '話': [[10, '常連リスナー'], [30, 'ヘビーリスナー'], [50, '耳が慣れてきた'], [100, '百話の耳'], [180, '英語耳'], [365, '一年分の会話']],
};
NAMED_TOTALS['回'] = NAMED_TOTALS.rep;

// キリのいい数に丸める（上2桁）
const round2 = v => { if (v < 100) return Math.round(v); const m = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; };

function metricTrophies(out, h, g, recs, today) {
  const per = periodOf(g);
  const named = TROPHY_NAMES[`${h.name}/${g.title}`] || {}; // 指標ごとの、意味をこめた名前
  const steps = METRIC_STEPS[g.period || 'day'];
  const ps = habitPeriods(g, recs, today);
  const unit = g.metric === 'amount' ? g.unit || '' : g.metric === 'days' ? '日' : '分';
  const fmtV = v => (g.metric === 'minutes' || !g.metric ? fmtMinutes(v) : `${fmtNum(v)}${unit}`);
  const T = `${g.title} `;

  // 達成した期間の数
  const metDays = ps.filter(p => p.metDay).map(p => p.metDay).sort();
  group(out, {
    key: `mc${g.id}`, hobby: h.id, icon: '🎯', title: `${g.title}：達成した${per.unit === "か月" ? "月" : per.unit}`, hint: `「${g.title}」を達成した回数`, unit: `${per.unit}`,
    steps: steps.count.map((n, i) => [n, named.count?.[i] || `${T}${MEDALS[i]}`]),
    reach: n => metDays[n - 1] || null,
  });
  // 連続で達成（期間が続けて達成になった日）
  const runs = [];
  let run = 0;
  for (const p of ps) {
    if (p.met) { run++; runs.push({ day: p.metDay, v: run }); } else if (p.k !== ps.at(-1).k) run = 0;
  }
  group(out, {
    key: `ms${g.id}`, hobby: h.id, icon: '🔥', title: `${g.title}：連続`, hint: `「${g.title}」を続けて達成`, unit: `${per.unit}連続`,
    steps: steps.streak.map((n, i) => [n, named.streak?.[i] || `${T}${STREAK_WORDS[i]}`]),
    reach: n => maxDay(runs, n),
  });
  // 大幅超え：1つの期間で目標の1.5倍・2倍
  const x15 = ps.filter(p => p.x15Day).map(p => p.x15Day).sort();
  const x2 = ps.filter(p => p.x2Day).map(p => p.x2Day).sort();
  group(out, {
    key: `mx${g.id}`, hobby: h.id, icon: '🚀', title: `${g.title}：大幅超え`, hint: `${per.now}の目標を大きく超える`,
    steps: [[15, `${T}期待以上`], [150, `${T}上振れ常連`], [20, `${T}倍ペース`], [200, `${T}倍々ゲーム`], [210, `${T}規格外`]].map(([n, d], i) => [n, named.over?.[i] || d]),
    reach: n => ({ 15: x15[0], 150: x15[4], 20: x2[0], 200: x2[2], 210: x2[9] }[n] || null),
  });
  // 名前の「need」を読みやすく
  out.at(-1).items.forEach(t => { t.need = { 15: `1.5倍を1回`, 150: `1.5倍を5回`, 20: `2倍を1回`, 200: `2倍を3回`, 210: `2倍を10回` }[t.n]; });

  // 累計（名前つきの単位はその節目、ほかは「目標×期間の数」）
  const daily = new Map();
  for (const r of recs.filter(r => r.day >= g.start_date && r.day <= today)) {
    const v = g.metric === 'amount' ? Number(r.amounts?.[g.id]) || 0 : g.metric === 'days' ? 1 : habitMinutes(g, r);
    if (v) daily.set(r.day, g.metric === 'days' ? 1 : (daily.get(r.day) || 0) + v);
  }
  const pts = [...daily].map(([day, v]) => ({ day, v }));
  const base = Number(g.target) || 0;
  const isMin = !g.metric || g.metric === 'minutes';
  const sumAll = pts.reduce((a, p) => a + p.v, 0);
  const totalSteps = g.metric === 'amount' && /語/.test(g.unit || '') ? wordSteps(sumAll) // 単語は100語ごとにずっと
    : (!named.total && g.metric === 'amount' && NAMED_TOTALS[g.unit])
    || steps.total.map((n, i) => {
      const v = isMin ? Math.max(1, round2(base * n / 60)) * 60 : round2(base * n); // 時間は「◯時間」のキリのいい数に
      return [v, named.total?.[i] || `${T}${TOTAL_WORDS[i] || `累計${fmtV(v)}`}`];
    });
  group(out, {
    key: `mt${g.id}`, hobby: h.id, icon: '⛰', title: `${g.title}：累計`, hint: `「${g.title}」の合計`,
    steps: totalSteps, reach: n => cumDay(pts, n),
  });
  out.at(-1).items.forEach(t => { t.need = `累計${fmtV(t.n)}`; });
}

// 期間なしの積み上げ（単語10000語など）：節目。単位が「語」なら100ごとにずっと
function totalTrophies(out, h, g, recs) {
  const pts = goalPoints(g, recs).map(p => ({ day: p.day, v: p.value }));
  const target = Number(g.target) || 0;
  const u = g.unit || '';
  let steps;
  if (/語/.test(u)) {
    steps = wordSteps(pts.reduce((s, p) => s + p.v, 0));
  } else if (NAMED_TOTALS[u]) {
    steps = NAMED_TOTALS[u];
  } else {
    const words = [[0.1, 'スタート'], [0.25, '4分の1'], [0.5, '折り返し'], [0.75, 'あと一息'], [1, '達成'], [1.5, 'その先へ'], [2, '倍達成']];
    steps = words.map(([r, w]) => [round2(target * r), `${g.title} ${w}`]);
  }
  group(out, {
    key: `tt${g.id}`, hobby: h.id, icon: '🧱', title: `${g.title}：積み上げ`, hint: `「${g.title}」の合計`, unit: u,
    steps, reach: n => cumDay(pts, n),
  });
}

// 単語：100語ごとにずっと（今の数の次の100まで出す）。キリのいいところは名前つき
const WORD_NAMES = { 100: '最初の100語', 300: 'ひと月ぶんの語彙', 500: '単語帳の主', 1000: '千語の壁', 1800: '半年で1800語', 2000: '二千語の森', 3000: '三千語の海',
  3600: '一年で3600語', 5000: '語彙の鬼', 7200: '倍速の一年', 7500: 'ことばの山脈', 10000: '歩く辞書' };
function wordSteps(total) {
  const steps = [];
  for (let n = 100; n <= Math.max(1000, Math.floor(total / 100) * 100 + 100); n += 100) steps.push([n, WORD_NAMES[n] || `${n}語`]);
  return steps;
}

// ===== 指標ごとの名前（「趣味の名前/指標の名前」）=====
// count：達成した回数、streak：連続、over：[1.5倍を1回, 1.5倍を5回, 2倍を1回, 2倍を3回, 2倍を10回]、total：累計（単位が 歩・rep・冊・話・語 のときは単位の節目を使う）
// 刻みは METRIC_STEPS（日：達成1・7・30・60・100・180、連続3・7・14・30・60・100・180、累計 目標×7・30・90・180・360日ぶん／月：達成1・3・6・12、連続2・3・6・12）
const TROPHY_NAMES = {
  'ボディメイク/総rep数': {
    count: ['最初のひと月', '筋肉は裏切らない', '半年の鍛錬', '一年分の汗'],
    streak: ['継続は筋なり', '三か月の鉄人', '半年不敗', '一年無敗の肉体'],
    over: ['パンプアップ', 'オーバーワーク常習犯', '限界突破', 'リミッター解除', '人間やめました'],
  },
  'ボディメイク/ストレッチ': {
    count: ['最初のひと伸び', '体がほぐれてきた', '柔軟の月', 'しなやかな体', '百日の柔', '開脚への道'],
    streak: ['伸ばしきった三日', '一週間ゆるまず', '二週間のしなやかさ', 'ひと月の柔軟', '軟体動物', '百日開脚', 'ゴム人間'],
    over: ['念入り', 'ストレッチ沼', 'ヨガマスター', '伸びしろしかない', '仙人の柔らかさ'],
    total: ['伸ばし始め', '柔軟体操部', 'しなやかの達人', '90時間の柔', '柔よく剛を制す'],
  },
  'ボディメイク/ウォーキング': {
    count: ['30万歩の月', '季節を歩く', '半年歩き通す', '一年歩き通す'],
    streak: ['歩くのが当たり前', '健脚の三か月', '歩く人', '伊能忠敬の弟子'],
    over: ['寄り道上手', '歩きすぎ注意', '韋駄天の月', '歩く伝説', '地球を歩く人'],
  },
  // 英語は 2026-12 から全部「毎月」（達成1・3・6・12か月、連続2・3・6・12か月、累計 目標×1・3・6・12か月ぶん）
  '英語学習/テキスト学習': {
    count: ['15レッスンの月', '一学期の優等生', '半年の学び舎', '一年皆勤の卒業生'],
    streak: ['ふた月続いた教科書', '三か月の学級委員', '半年の生徒会長', '一年の卒業生代表'],
    over: ['予習もばっちり', '自習室の主', '倍速の授業', '一夜漬け常習', '教科書を食べる人'],
    total: ['ABCの先へ', '文法の扉', '90レッスンの蓄積', '英語で考える人'],
  },
  '英語学習/hapa英会話': {
    count: ['Hello, hapa', '耳慣らしの季節', 'ネイティブの気配', '英語で雑談できる気がする'],
    streak: ['Keep going', 'Three months streak', 'Half year fluent', 'A year with hapa'],
    over: ['おかわり', '止まらない', '二本立て', '一気見', 'ビンジリスナー'],
  },
  '英語学習/Reading': {
    count: ['8本読んだ月', '多読の季節', '半年の多読家', '一年の多読家'],
    streak: ['ページをめくる習慣', '三か月の読み手', '半年の速読家', '英文が友だち'],
    over: ['もう一本', '読むのが止まらない', '倍読み', '活字ハンター', '英文の大海'],
    total: ['最初の8本', '読解24本', '英文48本の厚み', '英語で読める人'],
  },
  '英語学習/Listening': {
    count: ['聞き取れた月', '耳が開く季節', '半年の英語耳', '一年の英語耳'],
    streak: ['耳が覚えている', '三か月の聞き込み', '半年の書き起こし', '字幕いらず'],
    over: ['もう一回聞く', '耳コピ職人', '倍聞き', '書き起こしの鬼', 'Whisper いらず'],
    total: ['8本完走', '書き起こし24本', '48本の耳', '字幕なしの世界'],
  },
  '英語学習/Writing': {
    count: ['添削デビューの月', '書く季節', '半年の英作文', '一年の書き手'],
    streak: ['ペンが止まらない（英語）', '三か月の英文日記', '半年の書き手', '英語で考える手'],
    over: ['もう一文', '添削待ちの列', '倍書き', '英作文マシーン', '英文の職人'],
    total: ['8本の英作文', '添削24本', '48本の文章力', 'English writer'],
  },
  '英語学習/英単語': {
    count: ['300語の月', '語彙が増える季節', '半年の単語帳', '一年の語彙'],
    streak: ['単語帳が手放せない', '単語の習慣', '語彙の貯金', '一年の語彙力'],
    over: ['詰め込み上手', '暗記マシーン', '倍速暗記', '記憶の怪物', '歩く辞書予備軍'],
  },
  'ペン字練習/毎日30分': {
    count: ['筆おろし', '一週間の手習い', 'ひと月の手習い', '美文字の芽', '百日の筆', '達筆への道'],
    streak: ['墨が乾かない', '一週間の写経', '二週間の運筆', 'ひと月の精進', '筆まめ', '百日写経', '書の道'],
    over: ['もう一枚', '没頭', '時を忘れて', '書道部', '書に生きる'],
    total: ['筆ならし', '15時間の線', 'ナナメ丸が書けた', '美文字検定', '師範代'],
  },
  '読書/日30分': {
    count: ['しおりを挟む', '一週間の読書', '本のある暮らし', '読書は日課', '百日の頁', '半年の書斎'],
    streak: ['続きが気になる', '一週間の夜ふかし読書', 'めくる手が止まらない', 'ひと月の物語', '活字中毒', '百夜の読書', '本の虫の王'],
    over: ['あと1章だけ', '積読が減っていく', '読み耽る', '時を忘れる読書', '一晩で読破'],
    total: ['最初の一冊ぶん', '文庫5冊ぶん', '本棚一段', '90時間の旅', '図書館の住人'],
  },
  '読書/月2冊': {
    count: ['2冊読了の月', '季節の読書', '半年で12冊', '年24冊'],
    streak: ['次の本が待ち遠しい', '読書の三か月', '半年の本棚', '一年の読書家'],
    over: ['積読崩し', '月3冊の常連', '一気読み', '乱読家', '本に溺れる'],
  },
};
