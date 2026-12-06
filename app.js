/* Ритм — интерфейс. Данные только на устройстве, в зашифрованном виде. */
(function () {
  'use strict';
  const R = window.Ritm;
  const STORE = 'ritm.box';
  const LOCK_AFTER_MS = 30000;
  const app = document.getElementById('app');

  let key = null, salt = null, data = null;
  let tab = 'home', calMonth = null, hiddenAt = 0;
  const DEFAULT_TAGS = ['Работа', 'Усталость', 'Сон', 'Здоровье', 'Ребёнок', 'Родные', 'Подруги', 'Деньги', 'Быт', 'Ссора', 'Сюрприз', 'Выход вдвоём', 'Отдых', 'Погода'];
  const PREF_KEYS = ['Любимый цвет', 'Любимые цветы', 'Нелюбимые цветы', 'Размер кольца', 'Размер одежды', 'Размер обуви', 'Духи', 'Сладкое', 'Чай или кофе', 'Кухня', 'Артисты', 'Аллергии'];
  const WISH_CAT = { gift: 'Подарок', place: 'Место', event: 'Концерт, театр', other: 'Другое' };
  const DATE_KIND = { anniversary: 'Годовщина', birthday: 'День рождения', holiday: 'Праздник', memory: 'Воспоминание' };
  function migrate(d) {
    d = d || {};
    const t = R.todayIso();
    return Object.assign({ entries: [], startDate: t, created: t, profile: {}, periods: [], moods: {}, wishes: [], prefs: [], dates: [], gifts: [], tags: [], absences: [] }, d, { profile: Object.assign({ name: 'Юля', together: '', cycleLen: 28, periodLen: 5, giftEvery: 14 }, d.profile || {}) });
  }
  let pinBuf = '', pinMode = null, pinFirst = '', pinErr = '';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const INIT = { me: 'Я', her: 'Она', both: 'Обоюдно' };

  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }
  async function persist() {
    const box = await R.seal(key, salt, data);
    localStorage.setItem(STORE, JSON.stringify(box));
  }

  // ---------- блокировка ----------
  function lockNow() { key = null; data = null; salt = null; closeSheet(); pinMode = 'enter'; pinBuf = ''; pinErr = ''; render(); }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (key && Date.now() - hiddenAt > LOCK_AFTER_MS) lockNow();
  });

  function renderLock() {
    const title = pinMode === 'set' ? 'Придумайте код' : pinMode === 'confirm' ? 'Повторите код' : 'Введите код';
    const sub = pinMode === 'set' ? 'От 4 до 6 цифр. Без кода данные не восстановить.' : pinMode === 'confirm' ? '' : '';
    const max = 6;
    let dots = '';
    for (let i = 0; i < Math.max(4, pinBuf.length); i++) dots += '<i class="' + (i < pinBuf.length ? 'f' : '') + '"></i>';
    app.innerHTML = '<div class="lock"><h1>' + title + '</h1><div class="muted small">' + sub + '</div>' +
      '<div class="dots">' + dots + '</div><div class="err" id="perr">' + esc(pinErr) + '</div>' +
      '<div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => '<button data-k="' + n + '">' + n + '</button>').join('') +
      '<button class="ghost" data-k="del">Стереть</button><button data-k="0">0</button><button class="ghost" data-k="ok">Готово</button></div>' +
      (pinMode === 'enter' ? '<p class="small muted" style="margin-top:22px">Забыли код? <a href="#" id="forgot" style="color:inherit">Удалить данные и начать заново</a></p>' : '') +
      '</div>';
    app.querySelectorAll('.pad button').forEach((b) => b.onclick = () => pinKey(b.dataset.k, max));
    const f = document.getElementById('forgot');
    if (f) f.onclick = (e) => { e.preventDefault(); confirmSheet('Удалить все записи? Восстановить их без кода невозможно.', 'Удалить', () => { localStorage.removeItem(STORE); pinMode = 'set'; pinBuf = ''; pinErr = ''; render(); }); };
  }
  async function pinKey(k, max) {
    pinErr = '';
    if (k === 'del') pinBuf = pinBuf.slice(0, -1);
    else if (k === 'ok') return submitPin();
    else if (pinBuf.length < max) pinBuf += k;
    if (pinMode === 'enter' && pinBuf.length >= 4) {
      // пробуем открыть при каждом вводе от 4 цифр — без лишнего нажатия «Готово»
      renderLock();
      const tried = pinBuf;
      const ok = await tryOpen(tried, true);
      if (ok) return;
      if (pinBuf !== tried) return; // пока проверяли, ввели ещё цифры
      if (tried.length === max) { pinErr = 'Неверный код'; pinBuf = ''; }
    }
    renderLock();
  }
  async function tryOpen(pin, silent) {
    try {
      const box = JSON.parse(localStorage.getItem(STORE));
      const r = await R.open(pin, box);
      key = r.key; salt = r.salt; data = migrate(r.data); pinBuf = ''; tab = tab || 'home'; render();
      return true;
    } catch (e) { if (!silent) { pinErr = 'Неверный код'; pinBuf = ''; renderLock(); } return false; }
  }
  async function submitPin() {
    if (pinBuf.length < 4) { pinErr = 'Нужно минимум 4 цифры'; return renderLock(); }
    if (pinMode === 'set') { pinFirst = pinBuf; pinBuf = ''; pinMode = 'confirm'; return renderLock(); }
    if (pinMode === 'confirm') {
      if (pinBuf !== pinFirst) { pinErr = 'Коды не совпали, придумайте заново'; pinBuf = ''; pinMode = 'set'; return renderLock(); }
      const changing = !!data;
      salt = R.rnd(16); key = await R.deriveKey(pinBuf, salt);
      if (!data) data = migrate({});
      await persist(); pinBuf = ''; pinFirst = ''; pinMode = null;
      if (changing) toast('Код изменён');
      return render();
    }
    return tryOpen(pinBuf, false);
  }

  // ---------- нижнее меню ----------
  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1.8 2 5.2 2 7 0M9 9.5h.01M15 9.5h.01"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    her: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-4.4-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.6-9.5 9-9.5 9z"/></svg>',
    stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
    set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  };
  function nav() {
    const items = [['home', 'Сегодня'], ['cal', 'Календарь'], ['her', 'Она'], ['stats', 'Цифры'], ['set', 'Настройки']];
    return '<nav>' + items.map(([k, t]) => '<button data-tab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + ICONS[k] + t + '</button>').join('') + '</nav>';
  }
  const seg = (name, opts, val) => '<div class="seg" data-name="' + name + '">' + opts.map(([v, t]) => '<button data-v="' + esc(v) + '" class="' + (String(val) === String(v) ? 'on' : '') + '">' + esc(t) + '</button>').join('') + '</div>';
  const MOOD_COLORS = ['', '#c2564b', '#d9905a', '#b8b07a', '#6fae86', '#3f9a6b'];
  const days = (n) => n + ' ' + R.plural(n, 'день', 'дня', 'дней');
  const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

  // ---------- аватар ----------
  function avatar(score, phase) {
    const k = (score - 3) / 2; // -1..1
    const mouthY = 128, curve = 16 * k;
    const brow = k < 0 ? -5 * k : 0; // при плохом настроении внутренние концы бровей приподняты
    const bg = MOOD_COLORS[Math.max(1, Math.min(5, Math.round(score)))];
    return '<svg viewBox="0 0 200 200" width="150" height="150" aria-hidden="true">' +
      '<circle cx="100" cy="100" r="96" fill="' + bg + '" opacity=".22"/>' +
      '<path d="M44 112c-6-58 26-84 56-84s62 26 56 84c-4 30-10 44-10 44H54s-6-14-10-44z" fill="#5a3b2e"/>' +
      '<ellipse cx="100" cy="104" rx="44" ry="50" fill="#f3d2bd"/>' +
      '<path d="M56 92c10-30 30-40 44-40s36 8 46 38c-18-10-30-22-38-30-10 14-30 26-52 32z" fill="#5a3b2e"/>' +
      '<ellipse cx="82" cy="102" rx="5" ry="' + (k < -0.5 ? 3 : 5.5) + '" fill="#2b2230"/><ellipse cx="118" cy="102" rx="5" ry="' + (k < -0.5 ? 3 : 5.5) + '" fill="#2b2230"/>' +
      '<path d="M72 ' + (90 + brow) + 'L90 ' + (90 - brow) + 'M110 ' + (90 - brow) + 'L128 ' + (90 + brow) + '" stroke="#4a2f25" stroke-width="3.5" stroke-linecap="round"/>' +
      (k > 0.2 ? '<circle cx="72" cy="118" r="7" fill="#e89a8c" opacity=".55"/><circle cx="128" cy="118" r="7" fill="#e89a8c" opacity=".55"/>' : '') +
      '<path d="M84 ' + mouthY + 'Q100 ' + (mouthY + curve) + ' 116 ' + mouthY + '" stroke="#9c4a4a" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }

  // ---------- сегодня ----------
  function renderHome() {
    const t = R.todayIso();
    const sg = R.suggestions(data, t);
    const f = sg.forecast, c = sg.cycle, name = esc(data.profile.name || 'Она');
    const ic = R.intimacyChance(data, t), lg = R.letGo(data, t), dd = R.doDont(data, t);
    let html = '<h1>' + name + ' сегодня</h1>';
    const cycleLine = c.known ? ('День цикла ' + c.day + ' · ' + R.PHASES[c.phase] + (c.late ? ' · задержка ' + days(c.late) : ' · до месячных ' + days(Math.max(0, c.daysToNext)))) : 'Цикл не отмечен: добавьте дату начала месячных в календаре';
    html += '<div class="card" style="text-align:center">' + avatar(f.score, f.phase) +
      '<h2 style="margin:6px 0 2px">' + (f.logged ? 'Настроение: ' : 'Скорее всего, настроение ') + R.moodLabel(f.score) + '</h2>' +
      '<div class="small muted">' + (f.logged ? 'отмечено сегодня' : 'уверенность ' + f.confidence + (f.reasons.length ? ': ' + esc(f.reasons.join('; ')) : '')) + '</div>' +
      '<div class="small" style="margin-top:8px">' + cycleLine + '</div>' +
      '<div class="kpis" style="grid-template-columns:1fr 1fr;margin-top:12px;text-align:left">' +
      '<div class="kpi"><b>' + (ic.p === null ? '—' : Math.round(ic.p * 100) + '%') + '</b><span class="small muted">вероятность близости сегодня</span></div>' +
      '<div class="kpi"><b>' + Math.round(lg.p * 100) + '%</b><span class="small muted">отпустит спокойно сегодня</span></div></div>' +
      '<div class="small muted" style="margin-top:6px;text-align:left">' + esc((ic.reasons || []).join('; ')) + '</div>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary block" id="logDay">Отметить её день</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn" style="flex:1" id="addYes">Близость</button><button class="btn" style="flex:1" id="addGift">Подарок</button><button class="btn" style="flex:1" id="addAbs">Отлучка</button></div></div>';
    html += '<div class="card"><h2>Стоит</h2><ul class="dl">' + (dd.dos.length ? dd.dos.map((x) => '<li>' + esc(x) + '</li>').join('') : '<li class="muted">Особых рекомендаций нет</li>') + '</ul>' +
      '<h2 style="margin-top:12px">Не стоит</h2><ul class="dl no">' + (dd.donts.length ? dd.donts.map((x) => '<li>' + esc(x) + '</li>').join('') : '<li class="muted">Ограничений по вашим данным нет</li>') + '</ul></div>';
    const bd = R.bestDayToGo(data, t, 7);
    const planned = data.absences.filter((a) => a.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3);
    html += '<div class="card"><h2>Отлучки</h2><div class="small">Лучший день, чтобы уйти по своим делам на этой неделе: <b>' + R.human(bd.date) + '</b> (' + Math.round(bd.p * 100) + '%).</div>' +
      (planned.length ? '<div class="list" style="margin-top:6px">' + planned.map(absRow).join('') + '</div>' : '') + '</div>';
    html += '<div class="card"><h2>Цветы сегодня?</h2><div class="small">' + (sg.flowersToday ? '<b>Да.</b> ' : '<b>Можно не сегодня.</b> ') +
      (sg.sinceGift === null ? 'Знаков внимания ещё не отмечено.' : 'Последний знак внимания ' + (sg.sinceGift === 0 ? 'сегодня' : days(sg.sinceGift) + ' назад') + '.') + '</div></div>';
    const mem = R.onThisDay(data.dates.concat(data.gifts.map((g) => ({ title: 'Подарок: ' + g.what, date: g.date }))), t, 3);
    if (mem.length) html += '<div class="card"><h2>В эти дни раньше</h2><div class="list">' + mem.map((m) => '<div class="it"><div>' + esc(m.title) + '</div><div class="small muted">' + m.yearsAgo + ' ' + R.plural(m.yearsAgo, 'год', 'года', 'лет') + ' назад</div></div>').join('') + '</div></div>';
    const up = R.upcoming(data.dates, t, 60);
    if (up.length) html += '<div class="card"><h2>Скоро</h2><div class="list">' + up.slice(0, 4).map((x) => '<div class="it"><div>' + esc(x.title) + (x.kind === 'anniversary' || x.kind === 'birthday' ? ' <span class="small muted">(' + x.years + ')</span>' : '') + '</div><div class="small muted">' + (x.inDays === 0 ? 'сегодня' : 'через ' + days(x.inDays)) + '</div></div>').join('') + '</div></div>';
    app.innerHTML = html + nav();
    document.getElementById('logDay').onclick = () => daySheetLog(t);
    document.getElementById('addYes').onclick = () => editSheet({ type: 'yes', date: t });
    document.getElementById('addGift').onclick = () => giftSheet({ date: t });
    document.getElementById('addAbs').onclick = () => absSheet({ date: t });
    bindAbs();
  }

  // ---------- её день: настроение, поводы, месячные ----------
  function daySheetLog(date) {
    const cur = data.moods[date] || { mood: null, tags: [], note: '' };
    const st = { mood: cur.mood, tags: (cur.tags || []).slice(), note: cur.note || '', period: data.periods.some((p) => p.start === date) };
    const allTags = Array.from(new Set(DEFAULT_TAGS.concat(data.tags || [])));
    const draw = () => {
      openSheet('<h2>' + esc(data.profile.name) + ', ' + R.human(date) + '</h2>' +
        '<label class="f">Настроение</label>' + seg('mood', [[1, 'Плохое'], [2, 'Ниже'], [3, 'Ровное'], [4, 'Хорошее'], [5, 'Отличное']], st.mood) +
        '<label class="f">Что повлияло</label><div class="seg" data-name="tags">' + allTags.map((tg) => '<button data-v="' + esc(tg) + '" class="' + (st.tags.includes(tg) ? 'on' : '') + '">' + esc(tg) + '</button>').join('') + '<button data-v="+">+ свой повод</button></div>' +
        '<label class="f">Заметка</label><textarea id="mNote" placeholder="Что произошло, что она говорила">' + esc(st.note) + '</textarea>' +
        '<label class="f">Цикл</label>' + seg('period', [['1', 'В этот день начались месячные']], st.period ? '1' : '') +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="mSave">Сохранить</button><button class="btn" id="mCancel">Отмена</button>' + (data.moods[date] ? '<button class="btn danger" id="mDel">Удалить отметку</button>' : '') + '</div>');
      const keepNote = () => { st.note = document.getElementById('mNote').value; };
      document.querySelectorAll('.sheet .seg').forEach((sgEl) => sgEl.querySelectorAll('button').forEach((b) => b.onclick = () => {
        keepNote();
        const n = sgEl.dataset.name, v = b.dataset.v;
        if (n === 'mood') st.mood = st.mood === Number(v) ? null : Number(v);
        if (n === 'period') st.period = !st.period;
        if (n === 'tags') {
          if (v === '+') { inputSheet('Свой повод', '', (val) => { if (val) { data.tags = Array.from(new Set((data.tags || []).concat([val]))); st.tags.push(val); } draw(); }); return; }
          st.tags = st.tags.includes(v) ? st.tags.filter((x) => x !== v) : st.tags.concat([v]);
        }
        draw();
      }));
      document.getElementById('mCancel').onclick = closeSheet;
      document.getElementById('mSave').onclick = async () => {
        keepNote();
        if (st.mood) data.moods[date] = { mood: st.mood, tags: st.tags, note: st.note.trim() };
        else if (st.tags.length || st.note.trim()) return toast('Выберите настроение');
        data.periods = data.periods.filter((p) => p.start !== date);
        if (st.period) data.periods.push({ start: date });
        await persist(); closeSheet(); toast('Сохранено'); render();
      };
      const del = document.getElementById('mDel');
      if (del) del.onclick = async () => { delete data.moods[date]; await persist(); closeSheet(); render(); };
    };
    draw();
  }

  // ---------- календарь ----------
  function renderCal() {
    const today = R.todayIso();
    if (!calMonth) calMonth = today.slice(0, 7);
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), nDays = new Date(y, m, 0).getDate();
    const shift = (first.getDay() + 6) % 7;
    const mEnd = calMonth + '-' + String(nDays).padStart(2, '0');
    const actual = R.actualPeriodDays(data.periods, data.profile);
    const predicted = R.predictedPeriodDays(data.periods, data.profile, today, mEnd);
    const yes = {}; data.entries.forEach((e) => { if (e.type === 'yes') yes[e.date] = (yes[e.date] || 0) + 1; });
    const marks = new Set(); data.dates.forEach((d) => marks.add(calMonth.slice(0, 4) + d.date.slice(4))); data.gifts.forEach((g) => marks.add(g.date));
    let cells = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => '<div class="h">' + d + '</div>').join('');
    for (let i = 0; i < shift; i++) cells += '<div class="d out"></div>';
    let monthYes = 0;
    for (let d = 1; d <= nDays; d++) {
      const ds = calMonth + '-' + String(d).padStart(2, '0');
      monthYes += yes[ds] || 0;
      const md = data.moods[ds];
      let style = '';
      if (actual.has(ds)) style = 'background:var(--period)';
      else if (predicted.has(ds) && ds >= today) style = 'border:2px dashed var(--period-line);background:transparent';
      const cls = ['d', ds === today ? 'today' : '', ds > today ? 'future' : ''].join(' ');
      cells += '<div class="' + cls + '" style="' + style + '" data-date="' + ds + '"><span>' + d + '</span><span class="marks">' +
        (md ? '<i style="background:' + MOOD_COLORS[md.mood] + '"></i>' : '') + (yes[ds] ? '<i class="heart"></i>' : '') + (marks.has(ds) ? '<i class="star"></i>' : '') +
        (R.absOn(data.absences, 'me', ds) ? '<i class="sq me"></i>' : '') + (R.absOn(data.absences, 'her', ds) ? '<i class="sq her"></i>' : '') + '</span></div>';
    }
    app.innerHTML = '<h1>Календарь</h1><div class="card">' +
      '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px">' +
      '<button class="btn" id="prev" aria-label="Предыдущий месяц">‹</button><b>' + R.MONTHS[m - 1][0].toUpperCase() + R.MONTHS[m - 1].slice(1) + ' ' + y + '</b><button class="btn" id="next" aria-label="Следующий месяц">›</button></div>' +
      '<div class="cal">' + cells + '</div>' +
      '<div class="legend"><span><i style="background:var(--period)"></i>месячные</span><span><i style="border:2px dashed var(--period-line)"></i>прогноз</span><span><i style="background:' + MOOD_COLORS[4] + ';border-radius:50%"></i>настроение</span><span><i style="background:var(--accent);border-radius:50%"></i>близость</span><span><i style="background:var(--warn);border-radius:50%"></i>дата, подарок</span><span><i style="background:#4f86c6"></i>я не дома</span><span><i style="background:#d46a8c"></i>её нет дома</span></div>' +
      '<div class="small muted" style="margin-top:10px">Близость за месяц: ' + monthYes + '. Нажмите на день, чтобы отметить настроение, месячные, близость или отлучку.</div></div>' +
      '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Отлучки</h2><button class="btn primary" id="absAdd">Добавить</button></div>' +
      (function () { const l = data.absences.slice().sort(byDateDesc).slice(0, 10); return l.length ? '<div class="list" style="margin-top:8px">' + l.map(absRow).join('') + '</div>' : '<div class="small muted" style="margin-top:8px">Ваши вечера с друзьями, спорт, командировки и её встречи с подругами, поездки. Можно заносить заранее: приложение оценит, насколько спокойно она отпустит.</div>'; })() + '</div>' + nav();
    const mv = (n) => { const d = new Date(y, m - 1 + n, 1); calMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); renderCal(); };
    document.getElementById('prev').onclick = () => mv(-1);
    document.getElementById('next').onclick = () => mv(1);
    app.querySelectorAll('.d[data-date]').forEach((el) => el.onclick = () => daySheet(el.dataset.date));
    document.getElementById('absAdd').onclick = () => absSheet({});
    bindAbs();
  }
  function daySheet(date) {
    if (date > R.todayIso()) return absSheet({ date });
    const md = data.moods[date];
    const list = data.entries.filter((e) => e.date === date);
    const gifts = data.gifts.filter((g) => g.date === date);
    let html = '<h2>' + R.human(date) + '</h2>';
    html += '<div class="small">' + (md ? 'Настроение: ' + R.MOOD_LABEL[md.mood] + (md.tags.length ? ' · ' + esc(md.tags.join(', ')) : '') + (md.note ? '<div class="muted">' + esc(md.note) + '</div>' : '') : '<span class="muted">Настроение не отмечено</span>') + '</div>';
    if (data.periods.some((p) => p.start === date)) html += '<div class="small" style="margin-top:6px">Начало месячных</div>';
    if (gifts.length) html += '<div class="small" style="margin-top:6px">Подарок: ' + esc(gifts.map((g) => g.what).join(', ')) + '</div>';
    if (list.length) html += '<div class="list" style="margin-top:8px">' + list.map(entryRow).join('') + '</div>';
    const abs = data.absences.filter((a) => a.date <= date && (a.endDate || a.date) >= date);
    if (abs.length) html += '<div class="list" style="margin-top:8px">' + abs.map(absRow).join('') + '</div>';
    html += '<div class="row" style="margin-top:12px"><button class="btn primary" id="dMood">Её день</button><button class="btn" id="dYes">Близость</button><button class="btn" id="dGift">Подарок</button><button class="btn" id="dAbs">Отлучка</button><button class="btn" id="dClose">Закрыть</button></div>';
    openSheet(html);
    document.getElementById('dMood').onclick = () => daySheetLog(date);
    document.getElementById('dYes').onclick = () => editSheet({ type: 'yes', date });
    document.getElementById('dGift').onclick = () => giftSheet({ date });
    document.getElementById('dAbs').onclick = () => absSheet({ date });
    bindAbs();
    document.getElementById('dClose').onclick = closeSheet;
    document.querySelectorAll('.sheet .it[data-id]').forEach((el) => el.onclick = () => editSheet(data.entries.find((x) => x.id === el.dataset.id)));
  }

  // ---------- близость ----------
  function entryRow(e) {
    const bits = [];
    if (e.init) bits.push('инициатива: ' + INIT[e.init].toLowerCase());
    if (e.rating) bits.push('оценка ' + e.rating);
    return '<div class="it" data-id="' + e.id + '" style="cursor:pointer"><div><div>' + (e.type === 'yes' ? 'Близость' : 'Хотелось, но не сложилось') + '</div>' +
      (bits.length || e.note ? '<div class="small muted">' + esc(bits.join(', ')) + (e.note ? (bits.length ? ' · ' : '') + esc(e.note) : '') + '</div>' : '') +
      '</div><div class="small muted">' + R.human(e.date) + '</div></div>';
  }
  function editSheet(src) {
    const e = Object.assign({ id: null, type: 'yes', date: R.todayIso(), init: null, rating: null, note: '', wanted: null }, src);
    const isNew = !e.id;
    const body = () => '<h2>' + (isNew ? 'Близость' : 'Запись') + '</h2>' +
      seg('type', [['yes', 'Было'], ['miss', 'Хотелось, но не сложилось']], e.type) +
      '<label class="f">Дата</label><input type="date" id="fDate" value="' + e.date + '" max="' + R.todayIso() + '">' +
      '<label class="f">Чья инициатива</label>' + seg('init', [['me', 'Я'], ['her', 'Она'], ['both', 'Обоюдно']], e.init) +
      (e.type === 'yes' ? '<label class="f">Как вам</label>' + seg('rating', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], e.rating) : '') +
      '<label class="f">Заметка: что ей понравилось, чего хотелось</label><textarea id="fNote">' + esc(e.note) + '</textarea>' +
      '<div class="row" style="margin-top:14px"><button class="btn primary" id="fSave">Сохранить</button><button class="btn" id="fCancel">Отмена</button>' +
      (isNew ? '' : '<button class="btn danger" id="fDel">Удалить</button>') + '</div>';
    const draw = () => {
      openSheet(body());
      document.querySelectorAll('.sheet .seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.onclick = () => {
        const name = sg.dataset.name; let v = b.dataset.v;
        if (name === 'rating') v = Number(v);
        e.date = document.getElementById('fDate').value || e.date; e.note = document.getElementById('fNote').value;
        e[name] = e[name] === v && name !== 'type' ? null : v;
        if (e.type === 'miss') e.rating = null;
        draw();
      }));
      document.getElementById('fCancel').onclick = closeSheet;
      document.getElementById('fSave').onclick = async () => {
        const date = document.getElementById('fDate').value;
        if (!date || date > R.todayIso()) return toast('Проверьте дату');
        e.date = date; e.note = document.getElementById('fNote').value.trim();
        if (isNew) { e.id = uid(); data.entries.push(e); } else { const i = data.entries.findIndex((x) => x.id === e.id); data.entries[i] = e; }
        if (data.startDate && e.date < data.startDate) data.startDate = e.date;
        await persist(); closeSheet(); toast('Сохранено'); render();
      };
      const del = document.getElementById('fDel');
      if (del) del.onclick = () => confirmSheet('Удалить запись за ' + R.human(e.date) + '?', 'Удалить', async () => {
        data.entries = data.entries.filter((x) => x.id !== e.id); await persist(); toast('Удалено'); render();
      });
    };
    draw();
  }

  // ---------- отлучки ----------
  const REACT = { ok: 'спокойно', meh: 'так себе', bad: 'недовольна' };
  function absRow(a) {
    const k = (R.ABS_KIND[a.who] || {})[a.kind] || a.kind;
    const period = a.endDate && a.endDate > a.date ? R.human(a.date) + ' – ' + R.human(a.endDate) : R.human(a.date);
    return '<div class="it" data-a="' + a.id + '" style="cursor:pointer"><div><div>' + (a.who === 'me' ? 'Я' : esc(data.profile.name)) + ': ' + esc(k) + (a.with ? ' (' + esc(a.with) + ')' : '') + '</div>' +
      '<div class="small muted">' + [a.where && esc(a.where), a.reaction && (a.who === 'me' ? 'она: ' : 'я: ') + REACT[a.reaction]].filter(Boolean).join(' · ') + '</div></div><div class="small muted">' + period + '</div></div>';
  }
  function bindAbs() { document.querySelectorAll('[data-a]').forEach((el) => el.onclick = () => absSheet(data.absences.find((x) => x.id === el.dataset.a))); }
  function absSheet(src) {
    const a = Object.assign({ id: null, who: 'me', date: R.todayIso(), endDate: '', kind: 'friends', with: '', where: '', note: '', reaction: null }, src);
    const isNew = !a.id;
    const draw = () => {
      const kinds = R.ABS_KIND[a.who];
      if (!kinds[a.kind]) a.kind = Object.keys(kinds)[0];
      const lg = a.who === 'me' ? R.letGo(data, a.date, a.kind, a.with) : null;
      openSheet('<h2>' + (isNew ? 'Отлучка' : 'Отлучка') + '</h2>' +
        seg('who', [['me', 'Я ухожу'], ['her', esc(data.profile.name) + ' уходит']], a.who) +
        '<label class="f">Куда, зачем</label>' + seg('kind', Object.entries(kinds), a.kind) +
        '<label class="f">С кем</label><input id="aWith" type="text" class="inp" value="' + esc(a.with) + '" placeholder="Саша и Дима, коллеги, подруги">' +
        '<label class="f">Где (необязательно)</label><input id="aWhere" type="text" class="inp" value="' + esc(a.where) + '">' +
        '<div class="row"><div style="flex:1"><label class="f">С</label><input type="date" id="aDate" value="' + a.date + '"></div><div style="flex:1"><label class="f">По (если несколько дней)</label><input type="date" id="aEnd" value="' + esc(a.endDate) + '"></div></div>' +
        (lg ? '<div class="card" style="margin:12px 0 0;padding:12px"><b>Отпустит спокойно: ' + Math.round(lg.p * 100) + '%</b><div class="small muted">' + esc(lg.reasons.join('; ')) + '</div></div>' : '') +
        (a.date <= R.todayIso() ? '<label class="f">' + (a.who === 'me' ? 'Как она отнеслась' : 'Как я к этому отнёсся') + '</label>' + seg('reaction', [['ok', 'Спокойно'], ['meh', 'Так себе'], ['bad', a.who === 'me' ? 'Недовольна' : 'Недоволен']], a.reaction) : '') +
        '<label class="f">Заметка</label><textarea id="aNote">' + esc(a.note) + '</textarea>' +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="aSave">Сохранить</button><button class="btn" id="aCancel">Отмена</button>' + (isNew ? '' : '<button class="btn danger" id="aDel">Удалить</button>') + '</div>');
      const keep = () => { a.with = document.getElementById('aWith').value; a.where = document.getElementById('aWhere').value; a.date = document.getElementById('aDate').value || a.date; a.endDate = document.getElementById('aEnd').value; a.note = document.getElementById('aNote').value; };
      document.querySelectorAll('.sheet .seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.onclick = () => {
        keep(); const n = sg.dataset.name, v = b.dataset.v;
        if (n === 'reaction') a.reaction = a.reaction === v ? null : v; else a[n] = v;
        draw();
      }));
      ['aDate', 'aWith'].forEach((id) => { document.getElementById(id).onchange = () => { keep(); draw(); }; });
      document.getElementById('aCancel').onclick = closeSheet;
      document.getElementById('aSave').onclick = async () => {
        keep(); a.with = a.with.trim(); a.where = a.where.trim(); a.note = a.note.trim();
        if (a.endDate && a.endDate < a.date) return toast('Дата окончания раньше начала');
        if (a.date > R.todayIso()) a.reaction = null;
        if (isNew) { a.id = uid(); data.absences.push(a); } else data.absences[data.absences.findIndex((x) => x.id === a.id)] = a;
        await persist(); closeSheet(); toast('Сохранено'); render();
      };
      const del = document.getElementById('aDel');
      if (del) del.onclick = async () => { data.absences = data.absences.filter((x) => x.id !== a.id); await persist(); closeSheet(); render(); };
    };
    draw();
  }

  // ---------- подарки ----------
  function giftSheet(src) {
    const g = Object.assign({ id: null, date: R.todayIso(), what: '', reaction: null }, src);
    const isNew = !g.id;
    const draw = () => {
      openSheet('<h2>' + (isNew ? 'Подарок или знак внимания' : 'Подарок') + '</h2>' +
        '<label class="f">Что</label><input id="gWhat" type="text" value="' + esc(g.what) + '" placeholder="Пионы, билеты в театр, кольцо" class="inp">' +
        '<div class="seg" style="margin-top:8px" data-name="quick">' + ['Цветы', 'Сладкое', 'Ужин', 'Билеты', 'Украшение', 'Сюрприз'].map((q) => '<button data-v="' + q + '">' + q + '</button>').join('') + '</div>' +
        '<label class="f">Дата</label><input type="date" id="gDate" value="' + g.date + '" max="' + R.todayIso() + '">' +
        '<label class="f">Как она отреагировала</label>' + seg('reaction', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], g.reaction) +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="gSave">Сохранить</button><button class="btn" id="gCancel">Отмена</button>' + (isNew ? '' : '<button class="btn danger" id="gDel">Удалить</button>') + '</div>');
      const keep = () => { g.what = document.getElementById('gWhat').value; g.date = document.getElementById('gDate').value || g.date; };
      document.querySelectorAll('.sheet .seg[data-name=quick] button').forEach((b) => b.onclick = () => { keep(); g.what = g.what ? g.what + ', ' + b.dataset.v.toLowerCase() : b.dataset.v; draw(); });
      document.querySelectorAll('.sheet .seg[data-name=reaction] button').forEach((b) => b.onclick = () => { keep(); const v = Number(b.dataset.v); g.reaction = g.reaction === v ? null : v; draw(); });
      document.getElementById('gCancel').onclick = closeSheet;
      document.getElementById('gSave').onclick = async () => {
        keep(); g.what = g.what.trim();
        if (!g.what) return toast('Напишите, что подарили');
        if (isNew) { g.id = uid(); data.gifts.push(g); } else data.gifts[data.gifts.findIndex((x) => x.id === g.id)] = g;
        await persist(); closeSheet(); toast('Сохранено'); render();
      };
      const del = document.getElementById('gDel');
      if (del) del.onclick = async () => { data.gifts = data.gifts.filter((x) => x.id !== g.id); await persist(); closeSheet(); render(); };
    };
    draw();
  }

  // ---------- она: желания, предпочтения, даты, подарки ----------
  function renderHer() {
    const name = esc(data.profile.name);
    const open = data.wishes.filter((w) => !w.done).sort(byDateDesc), done = data.wishes.filter((w) => w.done).sort(byDateDesc);
    let html = '<h1>' + name + '</h1>';
    html += '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Чего она хотела</h2><button class="btn primary" id="wAdd">Добавить</button></div>' +
      (open.length ? '<div class="list" style="margin-top:8px">' + open.map((w) => '<div class="it" data-w="' + w.id + '" style="cursor:pointer"><div><div>' + esc(w.text) + '</div><div class="small muted">' + WISH_CAT[w.cat] + (w.date ? ' · ' + R.human(w.date) : '') + '</div></div><div class="small muted">›</div></div>').join('') + '</div>' : '<div class="small muted" style="margin-top:8px">Записывайте сразу, как услышали: концерт, кольцо, место, мелочь.</div>') +
      (done.length ? '<div class="small muted" style="margin-top:8px">Исполнено: ' + done.length + '</div>' : '') + '</div>';
    html += '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Что она любит</h2><button class="btn" id="pAdd">Добавить</button></div>' +
      (data.prefs.length ? '<div class="list" style="margin-top:8px">' + data.prefs.map((p) => '<div class="it" data-p="' + p.id + '" style="cursor:pointer"><div class="muted small">' + esc(p.key) + '</div><div style="text-align:right">' + esc(p.value) + '</div></div>').join('') + '</div>' : '<div class="small muted" style="margin-top:8px">Цвет, цветы, размеры, духи, сладкое, артисты, аллергии.</div>') + '</div>';
    const dl = data.dates.slice().sort((a, b) => (a.date.slice(5) < b.date.slice(5) ? -1 : 1));
    html += '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Даты и события</h2><button class="btn" id="dAdd">Добавить</button></div>' +
      (dl.length ? '<div class="list" style="margin-top:8px">' + dl.map((d) => '<div class="it" data-d="' + d.id + '" style="cursor:pointer"><div><div>' + esc(d.title) + '</div><div class="small muted">' + DATE_KIND[d.kind] + '</div></div><div class="small muted">' + R.human(d.date) + ' ' + d.date.slice(0, 4) + '</div></div>').join('') + '</div>' : '<div class="small muted" style="margin-top:8px">Свадьба, её день рождения, родные, поездки и важные события для ленты «В эти дни раньше».</div>') + '</div>';
    const gl = data.gifts.slice().sort(byDateDesc).slice(0, 8);
    html += '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Подарки</h2><button class="btn" id="gAdd">Добавить</button></div>' +
      (gl.length ? '<div class="list" style="margin-top:8px">' + gl.map((g) => '<div class="it" data-g="' + g.id + '" style="cursor:pointer"><div><div>' + esc(g.what) + '</div>' + (g.reaction ? '<div class="small muted">реакция ' + g.reaction + ' из 5</div>' : '') + '</div><div class="small muted">' + R.human(g.date) + '</div></div>').join('') + '</div>' : '<div class="small muted" style="margin-top:8px">Помогает не повторяться и видеть, что радует больше всего.</div>') + '</div>';
    app.innerHTML = html + nav();
    document.getElementById('wAdd').onclick = () => wishSheet({});
    document.getElementById('pAdd').onclick = () => prefSheet({});
    document.getElementById('dAdd').onclick = () => dateSheet({});
    document.getElementById('gAdd').onclick = () => giftSheet({});
    app.querySelectorAll('[data-w]').forEach((el) => el.onclick = () => wishSheet(data.wishes.find((x) => x.id === el.dataset.w)));
    app.querySelectorAll('[data-p]').forEach((el) => el.onclick = () => prefSheet(data.prefs.find((x) => x.id === el.dataset.p)));
    app.querySelectorAll('[data-d]').forEach((el) => el.onclick = () => dateSheet(data.dates.find((x) => x.id === el.dataset.d)));
    app.querySelectorAll('[data-g]').forEach((el) => el.onclick = () => giftSheet(data.gifts.find((x) => x.id === el.dataset.g)));
  }
  function wishSheet(src) {
    const w = Object.assign({ id: null, text: '', cat: 'gift', date: R.todayIso(), done: false }, src);
    const isNew = !w.id;
    const draw = () => {
      openSheet('<h2>' + (isNew ? 'Её желание' : 'Желание') + '</h2>' +
        '<label class="f">Что она хотела</label><textarea id="wText" placeholder="Например: кольцо как у подруги, тонкое, с зелёным камнем">' + esc(w.text) + '</textarea>' +
        '<label class="f">Тип</label>' + seg('cat', Object.entries(WISH_CAT), w.cat) +
        '<label class="f">Когда сказала</label><input type="date" id="wDate" value="' + w.date + '" max="' + R.todayIso() + '">' +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="wSave">Сохранить</button>' + (isNew ? '' : '<button class="btn" id="wDone">Исполнил</button><button class="btn danger" id="wDel">Удалить</button>') + '<button class="btn" id="wCancel">Отмена</button></div>');
      const keep = () => { w.text = document.getElementById('wText').value; w.date = document.getElementById('wDate').value || w.date; };
      document.querySelectorAll('.sheet .seg[data-name=cat] button').forEach((b) => b.onclick = () => { keep(); w.cat = b.dataset.v; draw(); });
      document.getElementById('wCancel').onclick = closeSheet;
      document.getElementById('wSave').onclick = async () => {
        keep(); w.text = w.text.trim(); if (!w.text) return toast('Опишите желание');
        if (isNew) { w.id = uid(); data.wishes.push(w); } else data.wishes[data.wishes.findIndex((x) => x.id === w.id)] = w;
        await persist(); closeSheet(); toast('Сохранено'); render();
      };
      const dn = document.getElementById('wDone');
      if (dn) dn.onclick = async () => { keep(); w.done = true; w.doneDate = R.todayIso(); data.wishes[data.wishes.findIndex((x) => x.id === w.id)] = w; data.gifts.push({ id: uid(), date: R.todayIso(), what: w.text, reaction: null }); await persist(); closeSheet(); toast('Отмечено и добавлено в подарки'); render(); };
      const del = document.getElementById('wDel');
      if (del) del.onclick = async () => { data.wishes = data.wishes.filter((x) => x.id !== w.id); await persist(); closeSheet(); render(); };
    };
    draw();
  }
  function prefSheet(src) {
    const p = Object.assign({ id: null, key: '', value: '' }, src);
    const isNew = !p.id;
    const used = new Set(data.prefs.map((x) => x.key));
    const draw = () => {
      openSheet('<h2>Что она любит</h2>' +
        (isNew ? '<div class="seg" data-name="key">' + PREF_KEYS.filter((k) => !used.has(k)).map((k) => '<button data-v="' + k + '" class="' + (p.key === k ? 'on' : '') + '">' + k + '</button>').join('') + '</div>' : '') +
        '<label class="f">Название</label><input id="pKey" type="text" class="inp" value="' + esc(p.key) + '">' +
        '<label class="f">Значение</label><input id="pVal" type="text" class="inp" value="' + esc(p.value) + '">' +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="pSave">Сохранить</button><button class="btn" id="pCancel">Отмена</button>' + (isNew ? '' : '<button class="btn danger" id="pDel">Удалить</button>') + '</div>');
      document.querySelectorAll('.sheet .seg[data-name=key] button').forEach((b) => b.onclick = () => { p.value = document.getElementById('pVal').value; p.key = b.dataset.v; draw(); document.getElementById('pVal').focus(); });
      document.getElementById('pCancel').onclick = closeSheet;
      document.getElementById('pSave').onclick = async () => {
        p.key = document.getElementById('pKey').value.trim(); p.value = document.getElementById('pVal').value.trim();
        if (!p.key || !p.value) return toast('Заполните оба поля');
        if (isNew) { p.id = uid(); data.prefs.push(p); } else data.prefs[data.prefs.findIndex((x) => x.id === p.id)] = p;
        await persist(); closeSheet(); render();
      };
      const del = document.getElementById('pDel');
      if (del) del.onclick = async () => { data.prefs = data.prefs.filter((x) => x.id !== p.id); await persist(); closeSheet(); render(); };
    };
    draw();
  }
  function dateSheet(src) {
    const d = Object.assign({ id: null, title: '', date: '', kind: 'anniversary' }, src);
    const isNew = !d.id;
    const draw = () => {
      openSheet('<h2>' + (isNew ? 'Дата или событие' : 'Дата') + '</h2>' +
        '<label class="f">Тип</label>' + seg('kind', Object.entries(DATE_KIND), d.kind) +
        '<label class="f">Название</label><input id="dTitle" type="text" class="inp" value="' + esc(d.title) + '" placeholder="Годовщина свадьбы, ДР мамы Юли, отпуск в Сочи">' +
        '<label class="f">Дата (год важен для подсчёта лет)</label><input type="date" id="dDate" value="' + d.date + '">' +
        '<div class="small muted" style="margin-top:6px">Годовщины, дни рождения и праздники напоминают каждый год. Воспоминания появляются в «В эти дни раньше».</div>' +
        '<div class="row" style="margin-top:14px"><button class="btn primary" id="dSave">Сохранить</button><button class="btn" id="dCancel">Отмена</button>' + (isNew ? '' : '<button class="btn danger" id="dDel">Удалить</button>') + '</div>');
      document.querySelectorAll('.sheet .seg[data-name=kind] button').forEach((b) => b.onclick = () => { d.title = document.getElementById('dTitle').value; d.date = document.getElementById('dDate').value; d.kind = b.dataset.v; draw(); });
      document.getElementById('dCancel').onclick = closeSheet;
      document.getElementById('dSave').onclick = async () => {
        d.title = document.getElementById('dTitle').value.trim(); d.date = document.getElementById('dDate').value;
        if (!d.title || !d.date) return toast('Заполните название и дату');
        if (isNew) { d.id = uid(); data.dates.push(d); } else data.dates[data.dates.findIndex((x) => x.id === d.id)] = d;
        if (d.kind === 'anniversary' && /свадьб/i.test(d.title) && !data.profile.together) data.profile.together = d.date;
        await persist(); closeSheet(); render();
      };
      const del = document.getElementById('dDel');
      if (del) del.onclick = async () => { data.dates = data.dates.filter((x) => x.id !== d.id); await persist(); closeSheet(); render(); };
    };
    draw();
  }

  // ---------- цифры ----------
  function signalCard(s) {
    let head, text;
    if (s.signal === 'none') {
      head = 'Близость: данных пока мало';
      const need = Math.max(0, 56 - s.tracked);
      text = 'Сравнение с обычным ритмом появится через 8 недель учёта' + (need ? ' (осталось ' + days(need) + ')' : '') + '. Можно внести прошлые даты и указать начало учёта в настройках.';
    } else {
      const pct = s.ratio === null ? null : Math.round((s.ratio - 1) * 100);
      head = 'Близость: ' + (s.signal === 'ok' ? (pct !== null && pct > 25 ? 'чаще обычного' : 'в вашем обычном ритме') : s.signal === 'warn' ? 'реже обычного' : 'заметно реже обычного');
      text = 'Последние 4 недели: ' + R.fmt(s.recentRate, 1) + ' в неделю, обычно ' + R.fmt(s.baseRate, 1) + (pct !== null ? ' (' + (pct > 0 ? '+' : '') + pct + '%)' : '') + '.';
    }
    if (s.longGapNow) text += ' Текущая пауза ' + days(s.currentGap) + ', это больше чем вдвое длиннее обычной (' + R.fmt(s.typicalGap, 0) + ').';
    return '<div class="card signal ' + s.signal + '"><h2>' + head + '</h2><div class="small">' + text + '</div></div>';
  }
  function hbars(rows, max) {
    return '<div>' + rows.map(([label, v, n]) => '<div style="display:flex;align-items:center;gap:8px;margin:5px 0"><div class="small" style="width:46%">' + esc(label) + '</div><div style="flex:1;background:var(--surface2);border-radius:6px;height:12px;overflow:hidden"><div style="width:' + (v === null ? 0 : Math.round((v / max) * 100)) + '%;height:100%;background:var(--accent)"></div></div><div class="small muted" style="width:62px;text-align:right">' + (v === null ? '—' : R.fmt(v, 1)) + (n !== undefined ? ' <span style="opacity:.6">(' + n + ')</span>' : '') + '</div></div>').join('') + '</div>';
  }
  function renderStats() {
    const t = R.todayIso();
    const ms = R.moodStats(data.moods, data.periods, data.profile, t);
    const cyc = R.cycleInfo(data.periods, data.profile, t);
    const s = R.stats(data.entries, null, data.startDate);
    const kpi = (v, tx) => '<div class="kpi"><b>' + v + '</b><span class="small muted">' + tx + '</span></div>';
    let html = '<h1>Цифры</h1>';
    // настроение
    html += '<div class="card"><h2>Её настроение</h2>';
    if (!ms.count) html += '<div class="small muted">Отмечайте её день хотя бы через день. Через месяц появятся закономерности.</div>';
    else {
      html += '<div class="kpis">' + kpi(ms.last30 === null ? '—' : R.fmt(ms.last30, 1), 'среднее за 30 дней (из 5)') + kpi(ms.prev30 === null ? '—' : R.fmt(ms.prev30, 1), 'за 30 дней до этого') + '</div>';
      html += '<h2 style="margin-top:14px;font-size:16px">По фазам цикла</h2>' + hbars(Object.keys(R.PHASES).map((k) => [R.PHASES[k], ms.phaseAvg[k].avg, ms.phaseAvg[k].n]), 5);
      html += '<h2 style="margin-top:14px;font-size:16px">По дням недели</h2>' + hbars(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d, i) => [d, ms.wdAvg[i].avg, ms.wdAvg[i].n]), 5);
      const tg = (arr) => (arr.length ? arr.map(([k, n]) => esc(k) + ' (' + n + ')').join(', ') : '—');
      html += '<div class="small" style="margin-top:12px"><b>Чаще в плохие дни:</b> ' + tg(ms.badTags) + '</div><div class="small" style="margin-top:4px"><b>Чаще в хорошие дни:</b> ' + tg(ms.goodTags) + '</div>';
      html += '<div class="small muted" style="margin-top:8px">В скобках — число отметок. Выводы надёжнее, когда в группе от 5 отметок.</div>';
    }
    html += '</div>';
    // цикл
    html += '<div class="card"><h2>Цикл</h2>' + (cyc.known ? '<div class="kpis">' + kpi(cyc.avgLen, 'средняя длина, дней') + kpi(R.human(cyc.next), 'ожидаемое начало месячных') + '</div>' + (cyc.lens.length ? '<div class="small muted" style="margin-top:8px">Последние циклы: ' + cyc.lens.slice(-6).join(', ') + ' дн.</div>' : '') : '<div class="small muted">Отметьте начало месячных в календаре: «Её день» → «В этот день начались месячные». Чем больше циклов, тем точнее прогноз.</div>') + '</div>';
    // близость
    html += signalCard(s);
    html += '<div class="card"><div class="kpis">' +
      kpi(s.recentCount, 'близость за 4 недели') + kpi(s.recentRate === null ? '—' : R.fmt(s.recentRate, 1), 'в неделю сейчас') +
      kpi(s.baseRate === null ? '—' : R.fmt(s.baseRate, 1), 'в неделю обычно') + kpi(s.currentGap === null ? '—' : s.currentGap, 'дней с последнего раза') +
      kpi(s.typicalGap === null ? '—' : R.fmt(s.typicalGap, 1), 'обычная пауза, дней') + kpi(s.yearCount, 'с начала года') +
      '</div><h2 style="margin-top:14px;font-size:16px">По месяцам</h2>' + chart(s.months) +
      '<div class="small muted">Пунктир — ориентир «раз в неделю». ' + (s.initTotal ? 'Инициатива за 90 дней: я ' + Math.round(s.init.me / s.initTotal * 100) + '%, обоюдно ' + Math.round(s.init.both / s.initTotal * 100) + '%, она ' + Math.round(s.init.her / s.initTotal * 100) + '%. ' : '') + '«Не сложилось» за 4 недели: ' + s.miss28 + '.</div></div>';
    // отлучки
    const as = R.absenceStats(data, t);
    const cmp = (a, b) => (a === null || b === null ? '' : (a - b >= 0.15 ? ' (выше обычного ' + R.fmt(b, 1) + ')' : b - a >= 0.15 ? ' (ниже обычного ' + R.fmt(b, 1) + ')' : ' (как обычно)'));
    html += '<div class="card"><h2>Отлучки и отношения</h2><div class="kpis">' +
      kpi(as.me30 + ' / ' + as.her30, 'отлучек за 30 дней: мои / её') + kpi(as.meDays30 + ' / ' + as.herDays30, 'дней вне дома: мои / её') +
      kpi(as.okShare === null ? '—' : Math.round(as.okShare * 100) + '%', 'отпускала спокойно (' + as.reactedN + ' оценок за 90 дн.)') + kpi(as.lastMe ? days(R.diffDays(t, as.lastMe)) : '—', 'с моей последней отлучки') + '</div>' +
      (as.meKinds.length ? '<div class="small" style="margin-top:10px"><b>Мои, 90 дней:</b> ' + as.meKinds.map(([k, n]) => esc(k) + ' ' + n).join(', ') + '</div>' : '') +
      (as.herKinds.length ? '<div class="small" style="margin-top:4px"><b>Её, 90 дней:</b> ' + as.herKinds.map(([k, n]) => esc(k) + ' ' + n).join(', ') + '</div>' : '') +
      '<div class="small" style="margin-top:10px"><b>Её настроение в день моей отлучки и на следующий:</b> ' + (as.moodAfterMe === null ? 'нет данных' : R.fmt(as.moodAfterMe, 1) + cmp(as.moodAfterMe, as.moodBase) + ', отметок ' + as.moodAfterMeN) + '</div>' +
      '<div class="small" style="margin-top:4px"><b>Её настроение после её встреч и поездок:</b> ' + (as.moodAfterHer === null ? 'нет данных' : R.fmt(as.moodAfterHer, 1) + cmp(as.moodAfterHer, as.moodBase) + ', отметок ' + as.moodAfterHerN) + '</div>' +
      '<div class="small" style="margin-top:4px"><b>Близость в 3 дня после моих отлучек:</b> ' + (as.intimAfterMe === null ? 'нет данных' : Math.round(as.intimAfterMe * 100) + '% дней, обычно ' + Math.round(as.intimBase * 100) + '%') + '</div></div>';
    // история
    const tog = R.togetherFor(data.profile.together, t);
    const yr = t.slice(0, 4);
    const giftsYear = data.gifts.filter((g) => g.date.startsWith(yr)).length;
    const wishesDone = data.wishes.filter((w) => w.done && (w.doneDate || '').startsWith(yr)).length;
    const memYear = data.dates.filter((d) => d.kind === 'memory' && d.date.startsWith(yr)).sort(byDateDesc);
    const reacted = data.gifts.filter((g) => g.reaction).sort((a, b) => b.reaction - a.reaction).slice(0, 3);
    html += '<div class="card"><h2>Наша история</h2><div class="kpis">' +
      kpi(tog ? tog.years + ' ' + R.plural(tog.years, 'год', 'года', 'лет') : '—', tog ? 'вместе, и ещё ' + days(tog.days) : 'укажите дату в настройках') +
      kpi(giftsYear, 'подарков и знаков внимания в ' + yr) + kpi(wishesDone, 'её желаний исполнено в ' + yr) + kpi(memYear.length, 'событий в ' + yr) + '</div>' +
      (memYear.length ? '<div class="list" style="margin-top:8px">' + memYear.map((m) => '<div class="it"><div>' + esc(m.title) + '</div><div class="small muted">' + R.human(m.date) + '</div></div>').join('') + '</div>' : '') +
      (reacted.length ? '<div class="small" style="margin-top:8px"><b>Больше всего обрадовало:</b> ' + reacted.map((g) => esc(g.what)).join(', ') + '</div>' : '') + '</div>';
    html += '<div class="card small muted"><h2 style="color:var(--text)">Как читать</h2>Прогноз настроения строится по вашим отметкам: средний уровень, поправки на фазу цикла и день недели, последние дни. Это вероятность, а не факт. Сравнивать близость лучше со своим обычным ритмом, а не со средней нормой. По исследованию Muise и соавторов (2016) удовлетворённость у пар росла с частотой примерно до раза в неделю, дальше не менялась.</div>';
    app.innerHTML = html + nav();
  }
  function chart(months) {
    const W = 340, H = 160, pl = 22, pb = 20, pt = 20;
    const max = Math.max(5, ...months.map((m) => m.count));
    const bw = (W - pl) / months.length;
    const y = (v) => pt + (H - pt - pb) * (1 - v / max);
    let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Количество по месяцам">';
    [0, Math.round(max / 2), max].forEach((v) => { s += '<text x="0" y="' + (y(v) + 4) + '">' + v + '</text><line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)" stroke-width="1"/>'; });
    months.forEach((m, i) => {
      const x = pl + i * bw + 3, h = H - pb - y(m.count);
      const partial = m.covered > 0 && m.covered < m.days;
      s += '<rect x="' + x + '" y="' + y(m.count) + '" width="' + (bw - 6) + '" height="' + Math.max(h, 0) + '" rx="3" fill="var(--accent)" opacity="' + (m.covered === 0 ? 0.15 : partial ? 0.45 : 1) + '"></rect>';
      if (m.count) s += '<text x="' + (x + (bw - 6) / 2) + '" y="' + (y(m.count) - 3) + '" text-anchor="middle">' + m.count + '</text>';
      s += '<text x="' + (x + (bw - 6) / 2) + '" y="' + (H - 5) + '" text-anchor="middle">' + m.label + '</text>';
    });
    s += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(4.3) + '" y2="' + y(4.3) + '" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1"/>';
    return s + '</svg>';
  }

  // ---------- настройки ----------
  function renderSet() {
    const p = data.profile;
    app.innerHTML = '<h1>Настройки</h1>' +
      '<div class="card"><h2>Профиль</h2>' +
      '<label class="f">Имя</label><input id="sName" type="text" class="inp" value="' + esc(p.name) + '">' +
      '<label class="f">Вместе с (дата свадьбы или начала отношений)</label><input id="sTog" type="date" value="' + esc(p.together) + '">' +
      '<label class="f">Обычная длина цикла, дней (пока нет истории)</label><input id="sCyc" type="number" min="20" max="45" class="inp" value="' + p.cycleLen + '">' +
      '<label class="f">Длительность месячных, дней</label><input id="sPer" type="number" min="2" max="10" class="inp" value="' + p.periodLen + '">' +
      '<label class="f">Напоминать о знаке внимания без повода, если не было N дней</label><input id="sGift" type="number" min="3" max="60" class="inp" value="' + p.giftEvery + '">' +
      '<label class="f">Начало учёта близости</label><input type="date" id="sStart" value="' + data.startDate + '" max="' + R.todayIso() + '">' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="sSave">Сохранить</button></div></div>' +
      '<div class="card"><h2>Защита</h2><div class="small muted">Данные хранятся только на этом устройстве и зашифрованы вашим кодом (AES-256). Приложение блокируется, если свернуть его больше чем на 30 секунд.</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn" id="sPin">Сменить код</button><button class="btn" id="sLock">Заблокировать сейчас</button></div></div>' +
      '<div class="card"><h2>Резервная копия</h2><div class="small muted">Файл зашифрован тем же кодом. Сохраняйте раз в неделю, например в «Файлы» на iCloud.</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn" id="sExp">Сохранить копию</button><button class="btn" id="sImp">Восстановить из копии</button></div>' +
      '<input type="file" id="sFile" accept=".json,application/json" hidden></div>' +
      '<div class="card"><h2>Удаление</h2><button class="btn danger" id="sWipe">Удалить все данные</button></div>' +
      '<div class="small muted" style="text-align:center">Ритм v0.3</div>' + nav();
    document.getElementById('sSave').onclick = async () => {
      const num = (id, lo, hi, def) => { const v = Number(document.getElementById(id).value); return v >= lo && v <= hi ? v : def; };
      p.name = document.getElementById('sName').value.trim() || 'Она';
      p.together = document.getElementById('sTog').value;
      p.cycleLen = num('sCyc', 20, 45, 28); p.periodLen = num('sPer', 2, 10, 5); p.giftEvery = num('sGift', 3, 60, 14);
      const st = document.getElementById('sStart').value; if (st) data.startDate = st;
      await persist(); toast('Сохранено'); render();
    };
    document.getElementById('sPin').onclick = () => { pinMode = 'set'; pinBuf = ''; pinErr = ''; renderLock(); };
    document.getElementById('sLock').onclick = lockNow;
    document.getElementById('sExp').onclick = exportBackup;
    document.getElementById('sImp').onclick = () => document.getElementById('sFile').click();
    document.getElementById('sFile').onchange = importBackup;
    document.getElementById('sWipe').onclick = () => confirmSheet('Удалить все записи и код? Действие необратимо.', 'Удалить всё', () => { localStorage.removeItem(STORE); key = null; data = null; pinMode = 'set'; render(); });
  }
  async function exportBackup() {
    const box = localStorage.getItem(STORE);
    const name = 'ritm-' + R.todayIso() + '.json';
    const file = new File([box], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importBackup(ev) {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    let box;
    try { box = JSON.parse(await f.text()); if (box.app !== 'ritm') throw new Error(); } catch (e) { return toast('Это не копия Ритма'); }
    openSheet('<h2>Код этой копии</h2><div class="small muted">Введите код, которым была защищена копия. Текущие записи будут заменены.</div>' +
      '<input id="iPin" type="password" inputmode="numeric" autocomplete="off" class="inp" style="margin-top:10px">' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="iOk">Восстановить</button><button class="btn" id="iNo">Отмена</button></div>');
    document.getElementById('iNo').onclick = closeSheet;
    document.getElementById('iOk').onclick = async () => {
      try { const r = await R.open(document.getElementById('iPin').value, box); data = migrate(r.data); await persist(); closeSheet(); toast('Восстановлено'); render(); } catch (e) { toast('Неверный код'); }
    };
  }

  // ---------- модальные окна ----------
  function openSheet(html) {
    closeSheet();
    const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
    m.innerHTML = '<div class="sheet">' + html + '</div>';
    m.onclick = (e) => { if (e.target === m) closeSheet(); };
    document.body.appendChild(m);
  }
  function closeSheet() { const m = document.getElementById('modal'); if (m) m.remove(); }
  function confirmSheet(text, okText, onOk) {
    openSheet('<p>' + esc(text) + '</p><div class="row"><button class="btn danger" id="cOk">' + esc(okText) + '</button><button class="btn" id="cNo">Отмена</button></div>');
    document.getElementById('cNo').onclick = closeSheet;
    document.getElementById('cOk').onclick = () => { closeSheet(); onOk(); };
  }
  function inputSheet(title, val, cb) {
    openSheet('<h2>' + esc(title) + '</h2><input id="xIn" type="text" class="inp" value="' + esc(val) + '"><div class="row" style="margin-top:12px"><button class="btn primary" id="xOk">Готово</button><button class="btn" id="xNo">Отмена</button></div>');
    document.getElementById('xOk').onclick = () => cb(document.getElementById('xIn').value.trim());
    document.getElementById('xNo').onclick = () => cb('');
  }

  // ---------- маршрутизация ----------
  function render() {
    if (!key) { if (!pinMode) pinMode = localStorage.getItem(STORE) ? 'enter' : 'set'; return renderLock(); }
    if (pinMode === 'set' || pinMode === 'confirm') return renderLock();
    ({ home: renderHome, cal: renderCal, her: renderHer, stats: renderStats, set: renderSet })[tab]();
    app.querySelectorAll('nav button').forEach((b) => b.onclick = () => { tab = b.dataset.tab; window.scrollTo(0, 0); render(); });
  }
  render();
})();
