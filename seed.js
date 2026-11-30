// デモ用のテストデータ（5つの趣味、約100日分）。デモモードでだけ使う。
import { addDays, parseDay } from './logic.js';

// 毎回同じ内容になるよう、乱数は種つき
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ペン字の清書っぽい写真を描く
async function penPhoto(text, day, n) {
  const c = document.createElement('canvas');
  c.width = 480; c.height = 360;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f3e8'; g.fillRect(0, 0, 480, 360);
  g.strokeStyle = '#e0b4a8'; g.lineWidth = 1;
  for (let x = 40; x < 480; x += 80) { g.strokeRect(x, 60, 80, 80); g.strokeRect(x, 180, 80, 80); }
  g.fillStyle = '#222';
  g.font = `${56 + (n % 3) * 2}px "Yu Mincho", "Hiragino Mincho ProN", serif`;
  [...text].slice(0, 10).forEach((ch, i) => g.fillText(ch, 52 + (i % 5) * 80, i < 5 ? 122 : 242));
  g.font = '18px sans-serif'; g.fillStyle = '#666';
  g.fillText(`${day}  練習 ${n}回目`, 40, 320);
  return c.toDataURL('image/jpeg', 0.6);
}

async function bookPhoto(title, color) {
  const c = document.createElement('canvas');
  c.width = 360; c.height = 480;
  const g = c.getContext('2d');
  g.fillStyle = '#ddd8cf'; g.fillRect(0, 0, 360, 480);
  g.fillStyle = color; g.fillRect(70, 50, 220, 330);
  g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif';
  [...title].forEach((ch, i) => g.fillText(ch, 165, 110 + i * 32));
  return c.toDataURL('image/jpeg', 0.6);
}

export async function buildSeed(today) {
  const rand = rng(20261130);
  const pickOne = arr => arr[Math.floor(rand() * arr.length)];
  let n = 0;
  const id = p => `${p}-${(++n).toString(36)}`;
  const at = (day, h = 21) => `${day}T${String(h).padStart(2, '0')}:00:00.000Z`;
  const start = addDays(today, -99);

  const hobbies = [];
  const goals = [];
  const records = [];
  const events = [];
  const photos = {};

  const hobby = (name, icon, color) => {
    const h = { id: id('h'), name, icon, color, sort_order: hobbies.length, archived: false, created_at: at(start, 0) };
    hobbies.push(h);
    return h;
  };
  const goal = (h, g) => {
    const row = {
      id: id('g'), hobby_id: h.id, parent_id: null, period: null, metric: null, target: null, unit: null,
      input_mode: null, direction: null, start_value: null, due_date: null, status: 'active', done_at: null,
      sort_order: goals.length, start_date: start, ...g,
    };
    row.created_at = at(row.start_date, 1);
    goals.push(row);
    events.push({ id: id('e'), hobby_id: h.id, goal_id: row.id, kind: 'goal_created', title: `目標「${row.title}」を立てた`, detail: null, reason: null, day: row.start_date, created_at: at(row.start_date, 2) });
    return row;
  };
  const event = (h, g, kind, title, day, detail = null, reason = null) =>
    events.push({ id: id('e'), hobby_id: h.id, goal_id: g?.id ?? null, kind, title, detail, reason, day, created_at: at(day, 22) });
  const record = (h, day, r) => {
    const row = { id: id('r'), hobby_id: h.id, day, minutes: null, amounts: {}, items: [], mood: null, note: null, photo: null, created_at: at(day), ...r };
    records.push(row);
    return row;
  };
  const mood = (good = 0.6) => (rand() < 0.25 ? null : rand() < good ? pickOne([4, 5, 4]) : pickOne([3, 2, 3, 1]));

  // ---------- 筋トレ ----------
  const kin = hobby('筋トレ', '💪', '#e5534b');
  const kinBig = goal(kin, { title: '夏までに体を絞る（体重70kg）', kind: 'reach', direction: 'down', target: 70, start_value: 78, unit: 'kg', due_date: '2027-06-30' });
  goal(kin, { parent_id: kinBig.id, title: '毎日30分', kind: 'habit', period: 'day', metric: 'minutes', target: 30 });
  const pushup = goal(kin, { parent_id: kinBig.id, title: '腕立て 累計3000回', kind: 'total', input_mode: 'add', target: 3000, unit: '回', due_date: '2026-12-31' });
  const bench = goal(kin, { parent_id: kinBig.id, title: 'ベンチプレス 60kg', kind: 'reach', direction: 'up', target: 60, start_value: 45, unit: 'kg', due_date: '2027-03-31' });
  event(kin, pushup, 'goal_changed', '目標「腕立て 累計3000回」を変更', addDays(start, 14), '目標 5000回 → 3000回', '最初の設定が高すぎた。まず続けることを優先');
  let weight = 78.2, benchBest = 45, kinStreakBreak = [23, 24, 58, 71];
  for (let i = 0; i < 100; i++) {
    const day = addDays(start, i);
    if (kinStreakBreak.includes(i) || (i < 20 && rand() < 0.3)) continue;
    weight = Math.max(73.6, weight - 0.06 + (rand() - 0.5) * 0.5);
    const amounts = { [pushup.id]: 20 + Math.floor(rand() * 4) * 5 };
    if (i % 3 === 0) amounts[kinBig.id] = Math.round(weight * 10) / 10;
    let note = null;
    if (i % 7 === 2) {
      const b = Math.min(57.5, 45 + Math.floor(i / 9) * 1.25 + (rand() < 0.3 ? -2.5 : 0));
      amounts[bench.id] = Math.round(b * 4) / 4;
      if (amounts[bench.id] > benchBest) {
        benchBest = amounts[bench.id];
        event(kin, bench, 'best', `ベンチプレス 自己ベスト ${benchBest}kg`, day);
        note = pickOne(['ベンチ記録更新！フォーム意識したら上がった', '自己ベスト。補助なしで挙がった']);
      }
    }
    const kinItems = [{ name: 'プッシュアップ', value: amounts[pushup.id], unit: '回', goal_id: pushup.id }];
    if (rand() < 0.6) kinItems.push({ name: 'スクワット', value: pickOne([20, 30, 40]), unit: '回' });
    if (rand() < 0.3) kinItems.push({ name: 'プランク', value: pickOne([60, 90, 120]), unit: '秒' });
    record(kin, day, {
      minutes: pickOne([30, 30, 35, 40, 45, 25, 60]), amounts, items: kinItems, mood: mood(0.7),
      note: note ?? (rand() < 0.15 ? pickOne(['肩が重い。軽めにした', '朝トレ気持ちいい', '仕事の後でしんどかったけどやった', '脚の日。階段がきつい', 'ジムが混んでた']) : null),
    });
  }

  // ---------- 英語学習 ----------
  const eng = hobby('英語学習', '📘', '#4f7cff');
  const words1000 = goal(eng, { title: '単語 1000個', kind: 'total', input_mode: 'total', target: 1000, unit: '個', due_date: addDays(start, 45), start_date: start });
  const toeic = goal(eng, { title: 'TOEIC 800点', kind: 'reach', direction: 'up', target: 800, start_value: 650, unit: '点', due_date: '2027-03-31', start_date: addDays(start, 30) });
  const words2000 = goal(eng, { parent_id: toeic.id, title: '単語 2000個', kind: 'total', input_mode: 'total', target: 2000, unit: '個', due_date: '2027-01-31', start_date: addDays(start, 30) });
  const grammar = goal(eng, { parent_id: toeic.id, title: '文法問題集 1周', kind: 'check', due_date: '2027-01-31', start_date: addDays(start, 30) });
  const mock = goal(eng, { parent_id: toeic.id, title: '模試 3回', kind: 'total', input_mode: 'add', target: 3, unit: '回', due_date: '2027-02-28', start_date: addDays(start, 30) });
  goal(eng, { title: '毎日30分', kind: 'habit', period: 'day', metric: 'minutes', target: 30 });
  event(eng, words2000, 'goal_changed', '目標「単語 2000個」を変更', addDays(start, 70), '期限 12/31 → 1/31', '年末は忙しいので1か月延ばす');
  let words = 620;
  for (let i = 0; i < 100; i++) {
    const day = addDays(start, i);
    if (rand() < 0.12) continue;
    words += 8 + Math.floor(rand() * 10);
    const amounts = {};
    if (i % 2 === 0) amounts[i < 30 ? words1000.id : words2000.id] = words;
    if (i < 30 && words >= 1000 && words1000.status === 'active') {
      Object.assign(words1000, { status: 'done', done_at: day });
      amounts[words1000.id] = words;
      event(eng, words1000, 'goal_done', '「単語 1000個」を達成', day);
    }
    if (i === 55 || i === 88) {
      amounts[mock.id] = 1;
      amounts[toeic.id] = i === 55 ? 690 : 725;
      event(eng, toeic, 'best', `模試 ${amounts[toeic.id]}点（自己ベスト）`, day);
    }
    record(eng, day, {
      minutes: pickOne([30, 30, 20, 45, 30, 15, 40]), amounts, mood: mood(0.55),
      note: i === 55 ? '初めての模試。リスニングPart3がボロボロ' : i === 88 ? '前回より35点アップ！単語が効いてる' : rand() < 0.12 ? pickOne(['シャドーイング3回', 'Podcastを通勤で', '単語アプリだけの日', '眠くて全然入らない']) : null,
    });
  }
  if (words1000.status !== 'done') Object.assign(words1000, { status: 'done', done_at: addDays(start, 29) });

  // ---------- ペン字 ----------
  const pen = hobby('ペン字', '✍️', '#d97bd0');
  goal(pen, { title: '週3日', kind: 'habit', period: 'week', metric: 'days', target: 3 });
  const penBook = goal(pen, { title: '練習帳 1冊（100ページ）', kind: 'total', input_mode: 'add', target: 100, unit: 'ページ', due_date: '2027-01-31' });
  const phrases = ['永字八法の基本', 'いろはにほへと', 'ありがとうございます', '春夏秋冬', '一期一会の心で', '株式会社', '拝啓 時下ますます'];
  let penCount = 0;
  for (let i = 0; i < 100; i++) {
    const day = addDays(start, i);
    if (rand() > 0.45) continue;
    penCount++;
    const r = record(pen, day, {
      minutes: pickOne([15, 20, 20, 30]), amounts: { [penBook.id]: pickOne([1, 1, 2]) }, mood: mood(0.6),
      note: rand() < 0.2 ? pickOne(['「な」のバランスが難しい', '縦画がまっすぐ書けるようになってきた', '左払いを意識']) : null,
    });
    if (penCount % 5 === 1) {
      const path = `local/seed-pen-${penCount}.jpg`;
      photos[path] = await penPhoto(pickOne(phrases), day, penCount);
      r.photo = path;
      if (!r.note) r.note = '清書。最初の頃と比べると…';
    }
  }

  // ---------- 読書 ----------
  const read = hobby('読書', '📚', '#2da44e');
  const books = goal(read, { title: '年末までに 12冊', kind: 'total', input_mode: 'add', target: 12, unit: '冊', due_date: '2026-12-31' });
  goal(read, { title: '毎日15分', kind: 'habit', period: 'day', metric: 'minutes', target: 15, start_date: addDays(start, 60) });
  const bookList = [['嫌われる勇気', '#8a5a44'], ['エッセンシャル思考', '#c0392b'], ['サピエンス全史', '#2c3e50'], ['ファクトフルネス', '#16a085'], ['人を動かす', '#7f8c8d'], ['DIE WITH ZERO', '#d35400'], ['習慣超大全', '#8e44ad']];
  let bi = 0;
  for (let i = 0; i < 100; i++) {
    const day = addDays(start, i);
    if (rand() > (i >= 60 ? 0.85 : 0.5)) continue;
    const finish = i % 13 === 12 && bi < bookList.length;
    const r = record(read, day, { minutes: pickOne([15, 20, 30, 45, 60]), amounts: finish ? { [books.id]: 1 } : {}, mood: mood(0.75) });
    if (finish) {
      const [title, color] = bookList[bi++];
      const path = `local/seed-book-${bi}.jpg`;
      photos[path] = await bookPhoto(title, color);
      r.photo = path;
      r.note = `『${title}』読了`;
      r.mood = pickOne([4, 5]);
    }
  }

  // ---------- 資格勉強 ----------
  const lic = hobby('資格勉強', '📝', '#e3a008');
  const pass = goal(lic, { title: '応用情報 合格（4月試験）', kind: 'check', due_date: '2027-04-19', start_date: addDays(start, 40) });
  const units = goal(lic, { parent_id: pass.id, title: 'テキスト 12単元 理解', kind: 'total', input_mode: 'add', target: 12, unit: '単元', due_date: '2027-01-31', start_date: addDays(start, 40) });
  const past = goal(lic, { parent_id: pass.id, title: '過去問 5回分', kind: 'total', input_mode: 'add', target: 5, unit: '回', due_date: '2027-03-31', start_date: addDays(start, 40) });
  const licWeek = goal(lic, { title: '週150分', kind: 'habit', period: 'week', metric: 'minutes', target: 150, start_date: addDays(start, 40) });
  event(lic, licWeek, 'goal_changed', '目標「週150分」を変更', addDays(start, 61), '目標 週300分 → 週150分', '平日は無理だった。週末中心に切り替え');
  for (let i = 40; i < 100; i++) {
    const day = addDays(start, i);
    const wd = parseDay(day).getDay();
    if (!(wd === 0 || wd === 6 || rand() < 0.2)) continue;
    const amounts = {};
    if (i % 6 === 0) amounts[units.id] = 1;
    if (i === 95) amounts[past.id] = 1;
    const licItems = [{ name: pickOne(['テキスト読み', 'ネットワーク', 'データベース', 'セキュリティ']), value: pickOne([30, 45, 60]), unit: '分' }];
    if (rand() < 0.6) licItems.push({ name: '一問一答', value: pickOne([30, 50, 80]), unit: '問' });
    record(lic, day, {
      minutes: pickOne([45, 60, 90, 60, 30]), amounts, items: licItems, mood: mood(0.45),
      note: i === 95 ? '初めての過去問。午前58点、ギリギリ…' : rand() < 0.15 ? pickOne(['ネットワークの単元が苦手', 'DBはわりと分かる', '集中できず30分で終了']) : null,
    });
  }

  // ---------- ウォーキング（量で数える習慣） ----------
  const walk = hobby('ウォーキング', '🚶', '#0ea5e9');
  const steps = goal(walk, { title: '毎日最低5000歩', kind: 'habit', period: 'day', metric: 'amount', target: 5000, unit: '歩', start_date: addDays(start, 50) });
  const weekSteps = goal(walk, { title: '毎週最低40000歩', kind: 'habit', period: 'week', metric: 'amount', target: 40000, unit: '歩', start_date: addDays(start, 50) });
  for (let i = 50; i < 100; i++) {
    const day = addDays(start, i);
    const n = i === 99 ? 3200 : Math.round((3500 + rand() * 5000) / 100) * 100;
    record(walk, day, {
      amounts: { [steps.id]: n, [weekSteps.id]: n }, mood: rand() < 0.2 ? mood(0.7) : null,
      note: rand() < 0.08 ? pickOne(['一駅手前で降りた', '雨で全然歩けず', '昼休みに散歩']) : null,
    });
  }

  // チェック型の達成（文法問題集は5日前に1周）
  Object.assign(grammar, { status: 'done', done_at: addDays(today, -5) });
  event(eng, grammar, 'goal_done', `「${grammar.title}」を達成`, addDays(today, -5));

  // ---------- 禁煙（減らす・やめる。段階つき。2週間前から始めた形） ----------
  const smoke = hobby('禁煙', '🚭', '#c026d3');
  const quit = goal(smoke, { title: '禁煙', kind: 'quit', target: 20, unit: '本', unit_price: 30, passive_from: null, start_date: addDays(today, -14) });
  const stage = (title, from, to, limit) => goal(smoke, { parent_id: quit.id, title, kind: 'stage', target: limit, unit: '本', start_date: addDays(today, from), due_date: to == null ? null : addDays(today, to) });
  stage('夜を無しに', -14, -8, 16);
  stage('朝を無しに', -7, -1, 13);
  stage('通勤を無しに', 0, 6, 11);
  stage('会社での午前中', 7, 13, 8);
  stage('全部', 14, null, 0);
  for (let i = -14; i < 0; i++) {
    const limit = i < -7 ? 16 : 13;
    const n = i === -4 ? 18 : i === -2 ? 11 : limit; // 1日だけ吸いすぎ、1日は上限より少なく
    record(smoke, addDays(today, i), { amounts: { [quit.id]: n }, note: i === -4 ? '飲み会で吸いすぎた' : null, mood: i === -4 ? 2 : null });
  }

  return { hobbies, goals, records, events, photos };
}
