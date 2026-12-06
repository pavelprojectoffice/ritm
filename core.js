/* Ритм — ядро: даты, статистика, шифрование. Без DOM, проверяется в Node. */
(function (root) {
  'use strict';
  const DAY = 86400000;

  // ---------- даты (строки YYYY-MM-DD, локальное время) ----------
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function diffDays(a, b) { return Math.round((parse(a) - parse(b)) / DAY); } // a - b
  function todayIso() { return iso(new Date()); }

  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  function human(s) { const d = parse(s); return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()]; }

  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }
  function fmt(x, digits) { return (Math.round(x * Math.pow(10, digits)) / Math.pow(10, digits)).toString().replace('.', ','); }

  // ---------- статистика ----------
  // entry: {id, date, type: 'yes'|'miss', init: 'me'|'her'|'both'|null, rating: 1..5|null, note}
  function countIn(entries, type, fromIncl, toIncl) {
    return entries.filter((e) => e.type === type && e.date >= fromIncl && e.date <= toIncl).length;
  }
  function median(arr) {
    if (!arr.length) return null;
    const a = arr.slice().sort((x, y) => x - y), m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /**
   * Сравнение «последние 4 недели» с «обычным ритмом» (12 недель до них).
   * startDate — с какого дня ведётся учёт (раньше данных нет и это не «ноль»).
   */
  function stats(entries, today, startDate) {
    today = today || todayIso();
    const first = entries.length ? entries.reduce((m, e) => (e.date < m ? e.date : m), entries[0].date) : today;
    const start = startDate && startDate < first ? startDate : first;
    const tracked = diffDays(today, start) + 1; // дней учёта, включая сегодня

    const recentFrom = addDays(today, -27);
    const recentDays = Math.min(28, tracked);
    const recentCount = countIn(entries, 'yes', recentFrom, today);
    const recentRate = recentDays >= 7 ? recentCount / (recentDays / 7) : null; // в неделю

    const baseTo = addDays(today, -28), baseFrom = addDays(today, -28 - 83);
    const baseDays = Math.max(0, Math.min(84, tracked - 28));
    const baseCount = countIn(entries, 'yes', baseFrom, baseTo);
    const baseRate = baseDays >= 28 ? baseCount / (baseDays / 7) : null;

    let signal = 'none', ratio = null;
    if (recentRate !== null && baseRate !== null && baseRate > 0) {
      ratio = recentRate / baseRate;
      signal = ratio >= 0.8 ? 'ok' : ratio >= 0.5 ? 'warn' : 'bad';
    } else if (recentRate !== null && baseRate === 0) {
      signal = recentCount > 0 ? 'ok' : 'none';
    }

    // паузы между близостью
    const yesDates = Array.from(new Set(entries.filter((e) => e.type === 'yes').map((e) => e.date))).sort();
    const last = yesDates.length ? yesDates[yesDates.length - 1] : null;
    const currentGap = last ? diffDays(today, last) : null;
    const from180 = addDays(today, -179);
    const gaps = [];
    for (let i = 1; i < yesDates.length; i++) if (yesDates[i] >= from180) gaps.push(diffDays(yesDates[i], yesDates[i - 1]));
    const typicalGap = median(gaps);
    const longestGap = gaps.length ? Math.max(...gaps) : null;
    const longGapNow = currentGap !== null && typicalGap !== null && currentGap >= 7 && currentGap > 2 * typicalGap;

    // инициатива, оценка, несостоявшееся — за 90 дней
    const from90 = addDays(today, -89);
    const yes90 = entries.filter((e) => e.type === 'yes' && e.date >= from90 && e.date <= today);
    const init = { me: 0, her: 0, both: 0 };
    yes90.forEach((e) => { if (init[e.init] !== undefined) init[e.init]++; });
    const initTotal = init.me + init.her + init.both;
    const rated = (arr) => arr.filter((e) => e.rating);
    const avg = (arr) => (arr.length ? arr.reduce((s, e) => s + e.rating, 0) / arr.length : null);
    const ratingRecent = avg(rated(entries.filter((e) => e.type === 'yes' && e.date >= recentFrom && e.date <= today)));
    const ratingBase = avg(rated(entries.filter((e) => e.type === 'yes' && e.date >= baseFrom && e.date <= baseTo)));
    const miss28 = countIn(entries, 'miss', recentFrom, today);
    const missShare = recentCount + miss28 ? miss28 / (recentCount + miss28) : null;

    // по месяцам за 12 месяцев
    const t = parse(today), months = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(t.getFullYear(), t.getMonth() - i, 1);
      const key = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const mStart = key + '-01', mEnd = key + '-' + pad(daysInMonth);
      const covered = mEnd < start || mStart > today ? 0 : diffDays(mEnd < today ? mEnd : today, mStart > start ? mStart : start) + 1;
      months.push({ key, label: MONTHS_SHORT[d.getMonth()], count: countIn(entries, 'yes', mStart, mEnd), covered, days: daysInMonth });
    }
    const yearFrom = t.getFullYear() + '-01-01';
    const yearCount = countIn(entries, 'yes', yearFrom, today);

    return {
      today, start, tracked,
      recentCount, recentDays, recentRate,
      baseCount, baseDays, baseRate, ratio, signal,
      last, currentGap, typicalGap, longestGap, longGapNow,
      init, initTotal, ratingRecent, ratingBase, miss28, missShare,
      months, yearCount, pacePerYear: recentRate !== null ? recentRate * 52 : null,
    };
  }

  // ---------- цикл ----------
  // periods: [{start:'YYYY-MM-DD'}], profile: {cycleLen, periodLen}
  function cycleInfo(periods, profile, today) {
    today = today || todayIso();
    const starts = Array.from(new Set((periods || []).map((p) => p.start))).filter((d) => d <= today).sort();
    const lens = [];
    for (let i = 1; i < starts.length; i++) { const l = diffDays(starts[i], starts[i - 1]); if (l >= 18 && l <= 45) lens.push(l); }
    const recentLens = lens.slice(-6);
    const avgLen = recentLens.length ? Math.round(recentLens.reduce((a, b) => a + b, 0) / recentLens.length) : (profile && profile.cycleLen) || 28;
    const periodLen = (profile && profile.periodLen) || 5;
    if (!starts.length) return { known: false, avgLen, periodLen, lens };
    const last = starts[starts.length - 1];
    let day = diffDays(today, last) + 1;
    let next = addDays(last, avgLen);
    const late = day > avgLen ? day - avgLen : 0;
    const ovDay = avgLen - 14;
    const cd = late ? avgLen : day; // при задержке считаем последним днём цикла
    let phase;
    if (cd <= periodLen) phase = 'period';
    else if (cd >= avgLen - 4) phase = 'pms';
    else if (cd >= ovDay - 1 && cd <= ovDay + 1) phase = 'ovulation';
    else if (cd < ovDay - 1) phase = 'follicular';
    else phase = 'luteal';
    return { known: true, last, day, next, avgLen, periodLen, ovDay, phase, late, lens, daysToNext: diffDays(next, today) };
  }
  const PHASES = {
    period: 'менструация', follicular: 'после месячных', ovulation: 'овуляция', luteal: 'вторая половина цикла', pms: 'перед месячными',
  };
  function phaseOn(periods, profile, date) { const c = cycleInfo(periods, profile, date); return c.known ? c.phase : null; }
  // прогноз дней месячных на месяц вперёд (для календаря)
  function predictedPeriodDays(periods, profile, fromDate, toDate) {
    const c = cycleInfo(periods, profile, fromDate);
    if (!c.known) return new Set();
    const out = new Set();
    let st = c.next;
    for (let k = 0; k < 4 && st <= toDate; k++) {
      for (let i = 0; i < c.periodLen; i++) out.add(addDays(st, i));
      st = addDays(st, c.avgLen);
    }
    return out;
  }
  function actualPeriodDays(periods, profile) {
    const out = new Set(), len = (profile && profile.periodLen) || 5;
    (periods || []).forEach((p) => { const n = p.days || len; for (let i = 0; i < n; i++) out.add(addDays(p.start, i)); });
    return out;
  }

  // ---------- настроение ----------
  // moods: {date: {mood:1..5, tags:[], note}}
  const avgOf = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  function moodStats(moods, periods, profile, today) {
    today = today || todayIso();
    const dates = Object.keys(moods || {}).filter((d) => d <= today).sort();
    const from90 = addDays(today, -89), from30 = addDays(today, -29), from60 = addDays(today, -59);
    const v = (d) => moods[d].mood;
    const d90 = dates.filter((d) => d >= from90);
    const base = avgOf(d90.map(v));
    const last30 = avgOf(dates.filter((d) => d >= from30).map(v));
    const prev30 = avgOf(dates.filter((d) => d >= from60 && d < from30).map(v));
    const byPhase = {}, byWd = [[], [], [], [], [], [], []];
    dates.filter((d) => d >= addDays(today, -364)).forEach((d) => {
      const ph = phaseOn(periods, profile, d);
      if (ph) (byPhase[ph] = byPhase[ph] || []).push(v(d));
      byWd[(parse(d).getDay() + 6) % 7].push(v(d));
    });
    const phaseAvg = {}; Object.keys(PHASES).forEach((k) => { phaseAvg[k] = { avg: avgOf(byPhase[k] || []), n: (byPhase[k] || []).length }; });
    const wdAvg = byWd.map((a) => ({ avg: avgOf(a), n: a.length }));
    // поводы: что чаще встречается в плохие и хорошие дни
    const bad = {}, good = {};
    d90.forEach((d) => (moods[d].tags || []).forEach((t) => { if (v(d) <= 2) bad[t] = (bad[t] || 0) + 1; if (v(d) >= 4) good[t] = (good[t] || 0) + 1; }));
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { count: dates.length, count90: d90.length, base, last30, prev30, phaseAvg, wdAvg, badTags: top(bad), goodTags: top(good) };
  }

  /** Прогноз настроения на дату: база + поправки по фазе, дню недели и последним дням (по её данным). */
  function forecast(moods, periods, profile, date) {
    date = date || todayIso();
    if (moods && moods[date]) return { score: moods[date].mood, logged: true, confidence: 'факт', reasons: ['отмечено сегодня'] };
    const ms = moodStats(moods, periods, profile, addDays(date, -1));
    const reasons = [];
    const cyc = cycleInfo(periods, profile, date);
    if (ms.base === null || ms.count90 < 7) {
      // своих данных мало: мягкая общая поправка по фазе, явно помечаем
      let score = 3.5;
      if (cyc.known && (cyc.phase === 'pms' || (cyc.phase === 'period' && cyc.day <= 2))) { score -= 0.5; reasons.push(PHASES[cyc.phase] + ' (общая закономерность)'); }
      if (cyc.known && (cyc.phase === 'follicular' || cyc.phase === 'ovulation')) { score += 0.3; reasons.push(PHASES[cyc.phase] + ' (общая закономерность)'); }
      return { score, logged: false, confidence: 'низкая', reasons: reasons.concat(['мало отметок настроения: нужно хотя бы 7 за 3 месяца']), phase: cyc.known ? cyc.phase : null };
    }
    let score = ms.base;
    if (cyc.known) {
      const pa = ms.phaseAvg[cyc.phase];
      if (pa && pa.n >= 3) { const d = pa.avg - ms.base; score += d; if (Math.abs(d) >= 0.2) reasons.push(PHASES[cyc.phase] + ': обычно ' + (d > 0 ? 'лучше' : 'хуже') + ' на ' + fmt(Math.abs(d), 1)); }
    }
    const wd = ms.wdAvg[(parse(date).getDay() + 6) % 7];
    if (wd.n >= 3) { const d = (wd.avg - ms.base) * 0.5; score += d; if (Math.abs(d) >= 0.15) reasons.push('день недели: обычно ' + (d > 0 ? 'лучше' : 'хуже')); }
    const rec = [1, 2, 3].map((i) => moods[addDays(date, -i)]).filter(Boolean).map((m) => m.mood);
    if (rec.length) { const d = (avgOf(rec) - ms.base) * 0.4; score += d; if (Math.abs(d) >= 0.15) reasons.push('последние дни ' + (d > 0 ? 'выше' : 'ниже') + ' обычного'); }
    score = Math.max(1, Math.min(5, score));
    const confidence = ms.count90 >= 40 ? 'средняя' : 'низкая';
    return { score, logged: false, confidence, reasons, phase: cyc.known ? cyc.phase : null };
  }
  const MOOD_LABEL = ['', 'плохое', 'ниже среднего', 'ровное', 'хорошее', 'отличное'];
  function moodLabel(score) { return MOOD_LABEL[Math.max(1, Math.min(5, Math.round(score)))]; }

  // ---------- даты и «год назад» ----------
  // dates: [{id,title,date,kind:'anniversary'|'birthday'|'holiday'|'memory'}]
  function nextOccurrence(dateStr, today) {
    const t = parse(today), d = parse(dateStr);
    let n = new Date(t.getFullYear(), d.getMonth(), d.getDate());
    if (iso(n) < today) n = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate());
    return iso(n);
  }
  function upcoming(dates, today, horizon) {
    today = today || todayIso();
    return (dates || []).filter((x) => x.kind !== 'memory').map((x) => {
      const next = nextOccurrence(x.date, today);
      return Object.assign({}, x, { next, inDays: diffDays(next, today), years: parse(next).getFullYear() - parse(x.date).getFullYear() });
    }).filter((x) => x.inDays <= (horizon || 60)).sort((a, b) => a.inDays - b.inDays);
  }
  // события, случившиеся в этот же день (±window) в прошлые годы
  function onThisDay(items, today, win) {
    today = today || todayIso(); win = win == null ? 3 : win;
    const t = parse(today), out = [];
    items.forEach((x) => {
      const d = parse(x.date);
      if (d.getFullYear() >= t.getFullYear()) return;
      const same = iso(new Date(t.getFullYear(), d.getMonth(), d.getDate()));
      const dd = Math.abs(diffDays(same, today));
      if (dd <= win) out.push(Object.assign({}, x, { yearsAgo: t.getFullYear() - d.getFullYear() }));
    });
    return out.sort((a, b) => a.yearsAgo - b.yearsAgo);
  }
  function togetherFor(startDate, today) {
    if (!startDate) return null;
    today = today || todayIso();
    const s = parse(startDate), t = parse(today);
    let years = t.getFullYear() - s.getFullYear();
    let anchor = new Date(s.getFullYear() + years, s.getMonth(), s.getDate());
    if (anchor > t) { years--; anchor = new Date(s.getFullYear() + years, s.getMonth(), s.getDate()); }
    return { years, days: diffDays(today, iso(anchor)), total: diffDays(today, startDate) };
  }

  // ---------- подсказки на сегодня ----------
  function pick(arr, seed) { if (!arr.length) return null; let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0; return arr[h % arr.length]; }
  function prefVal(prefs, re) { const p = (prefs || []).find((x) => re.test(x.key)); return p ? p.value : null; }
  function suggestions(data, today) {
    today = today || todayIso();
    const out = [];
    const f = forecast(data.moods, data.periods, data.profile, today);
    const cyc = cycleInfo(data.periods, data.profile, today);
    const wd = (parse(today).getDay() + 6) % 7; // 0 = пн
    const openWishes = (data.wishes || []).filter((w) => !w.done);
    const flowers = prefVal(data.prefs, /цвет(ы|ок)|flowers/i) || null;
    const sweet = prefVal(data.prefs, /сладк|десерт|шоколад/i);
    const drink = prefVal(data.prefs, /чай|кофе|напит/i);
    const gifts = (data.gifts || []).filter((g) => g.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1));
    const lastGift = gifts[0];
    const sinceGift = lastGift ? diffDays(today, lastGift.date) : null;
    const nearest = upcoming(data.dates, today, 45);

    // 1. ближайший повод
    nearest.slice(0, 2).forEach((x) => {
      if (x.inDays === 0) out.push({ kind: 'occasion', w: 100, title: 'Сегодня: ' + x.title, text: 'Поздравить с утра. Если подарок не готов — цветы и ужин сегодня, подарок по списку желаний на этой неделе.' });
      else if (x.inDays <= 21) {
        const w = pick(openWishes.filter((y) => y.cat === 'gift'), today) || pick(openWishes, today);
        out.push({ kind: 'occasion', w: 90 - x.inDays, title: 'Через ' + x.inDays + ' ' + plural(x.inDays, 'день', 'дня', 'дней') + ': ' + x.title, text: w ? 'Идея из её желаний: «' + w.text + '». Заказать заранее.' : 'Пора выбрать подарок. Добавьте её желания во вкладке «Она».' });
      }
    });
    // 2. забота в чувствительные дни
    if (cyc.known && (cyc.phase === 'pms' || (cyc.phase === 'period' && cyc.day <= 2)) && !(f.logged && f.score >= 4)) {
      const extra = [sweet && ('её любимое: ' + sweet), drink && drink].filter(Boolean).join(', ');
      out.push({ kind: 'care', w: 70, title: 'День для заботы, а не для планов', text: 'Взять на себя быт и вечер, не планировать насыщенного. ' + (extra ? 'Порадовать мелочью: ' + extra + '.' : 'Порадовать мелочью: тёплое, вкусное, тишина.') });
    }
    // 3. выход в свет
    const goodDay = f.score >= 3.6;
    const outWishes = openWishes.filter((y) => y.cat === 'place' || y.cat === 'event');
    if (goodDay && (wd >= 3)) {
      const w = pick(outWishes, today + 'o');
      out.push({ kind: 'outing', w: 60, title: wd >= 5 ? 'Хороший день, чтобы выбраться вдвоём' : 'Спланировать выходные вдвоём', text: w ? 'Из её желаний: «' + w.text + '». Проверить билеты.' : 'Театр, концерт или ужин. Добавляйте места и события, о которых она говорила.' });
    }
    // 4. цветы или подарок без повода
    const gap = (data.profile && data.profile.giftEvery) || 14;
    if (sinceGift === null || sinceGift >= gap) {
      out.push({ kind: 'flowers', w: 50 + Math.min(20, (sinceGift || gap) - gap), title: 'Цветы без повода', text: (sinceGift === null ? 'Подарков ещё не отмечено. ' : 'Последний знак внимания ' + sinceGift + ' ' + plural(sinceGift, 'день', 'дня', 'дней') + ' назад. ') + (flowers ? 'Она любит: ' + flowers + '.' : 'Добавьте в «Она», какие цветы она любит.') });
    }
    // 5. реакция на вчерашний повод
    const y = data.moods && data.moods[addDays(today, -1)];
    if (y && y.mood <= 2) out.push({ kind: 'talk', w: 65, title: 'Вчера было непросто', text: (y.tags && y.tags.length ? 'Повод: ' + y.tags.join(', ').toLowerCase() + '. ' : '') + 'Спросить, как она, и выслушать без советов.' });
    // 6. желание дня
    const wish = pick(openWishes.filter((w) => w.cat !== 'place' && w.cat !== 'event'), today + 'w');
    if (wish) out.push({ kind: 'wish', w: 30, title: 'Помнить о её желании', text: '«' + wish.text + '»' + (wish.date ? ', записано ' + human(wish.date) : '') + '.' });

    out.sort((a, b) => b.w - a.w);
    const flowersToday = out.some((x) => x.kind === 'flowers' || x.kind === 'care' || (x.kind === 'occasion' && /Сегодня/.test(x.title)));
    return { forecast: f, cycle: cyc, items: out.slice(0, 4), flowersToday, sinceGift };
  }

  // ---------- отлучки ----------
  // absences: [{id, who:'me'|'her', date, endDate, kind, with, where, note, reaction:'ok'|'meh'|'bad'|null}]
  const ABS_KIND = {
    me: { friends: 'Друзья', sport: 'Спорт', hobby: 'Хобби', work: 'Работа допоздна', trip: 'Командировка', family: 'Родные', other: 'Другое' },
    her: { friends: 'Подруги', trip: 'Командировка', business: 'Бизнес-встреча', sport: 'Спорт', family: 'Родные', other: 'Другое' },
  };
  function absDays(a) { return a.endDate && a.endDate > a.date ? diffDays(a.endDate, a.date) + 1 : 1; }
  function absOn(absences, who, date) { return (absences || []).some((a) => a.who === who && a.date <= date && (a.endDate || a.date) >= date); }
  function absIn(absences, who, from, to) { return (absences || []).filter((a) => a.who === who && a.date >= from && a.date <= to); }
  function absenceStats(data, today) {
    today = today || todayIso();
    const ab = data.absences || [], moods = data.moods || {};
    const f30 = addDays(today, -29), f90 = addDays(today, -89);
    const sum = (arr) => arr.reduce((n, a) => n + absDays(a), 0);
    const me30 = absIn(ab, 'me', f30, today), her30 = absIn(ab, 'her', f30, today);
    const me90 = absIn(ab, 'me', f90, today), her90 = absIn(ab, 'her', f90, today);
    const kinds = (arr, who) => { const o = {}; arr.forEach((a) => { const k = ABS_KIND[who][a.kind] || a.kind; o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((x, y) => y[1] - x[1]); };
    const reacted = me90.filter((a) => a.reaction);
    const okShare = reacted.length ? reacted.filter((a) => a.reaction === 'ok').length / reacted.length : null;
    // влияние: её настроение в день и на следующий день после моих отлучек
    const allMood = Object.keys(moods).filter((d) => d >= f90 && d <= today).map((d) => moods[d].mood);
    const base = avgOf(allMood);
    const after = [];
    me90.forEach((a) => { [0, 1].forEach((i) => { const d = addDays(a.endDate || a.date, i); if (moods[d]) after.push(moods[d].mood); }); });
    const herAfter = [];
    her90.forEach((a) => { const d = addDays(a.endDate || a.date, 1); if (moods[d]) herAfter.push(moods[d].mood); });
    // близость в течение 3 дней после моих отлучек против обычной частоты
    const yes = (data.entries || []).filter((e) => e.type === 'yes');
    const yesSet = new Set(yes.map((e) => e.date));
    let win = 0, hit = 0;
    me90.forEach((a) => { for (let i = 1; i <= 3; i++) { const d = addDays(a.endDate || a.date, i); if (d > today) break; win++; if (yesSet.has(d)) hit++; } });
    const yes90 = yes.filter((e) => e.date >= f90 && e.date <= today).length;
    return {
      me30: me30.length, her30: her30.length, meDays30: sum(me30), herDays30: sum(her30), me90: me90.length, her90: her90.length,
      meKinds: kinds(me90, 'me'), herKinds: kinds(her90, 'her'), okShare, reactedN: reacted.length,
      moodBase: base, moodAfterMe: avgOf(after), moodAfterMeN: after.length, moodAfterHer: avgOf(herAfter), moodAfterHerN: herAfter.length,
      intimAfterMe: win ? hit / win : null, intimBase: yes90 / 90, intimAfterN: win,
      lastMe: me90.length ? me90.map((a) => a.endDate || a.date).sort().pop() : null,
    };
  }
  /** Вероятность, что она спокойно отпустит меня в дату date. */
  function letGo(data, date, kind, withWhom) {
    const today = todayIso();
    const ab = data.absences || [];
    const reasons = [];
    const past = ab.filter((a) => a.who === 'me' && a.date < today && a.reaction);
    let p = past.length >= 3 ? past.filter((a) => a.reaction === 'ok').length / past.length : 0.7;
    reasons.push(past.length >= 3 ? 'спокойно отпускала в ' + Math.round(p * 100) + '% случаев' : 'истории реакций пока мало');
    const recentMine = ab.filter((a) => a.who === 'me' && a.date >= addDays(date, -14) && a.date < date).length;
    if (recentMine >= 2) { p -= 0.1 * (recentMine - 1); reasons.push('за 2 недели до этого уже ' + recentMine + ' ' + plural(recentMine, 'отлучка', 'отлучки', 'отлучек')); }
    const me30 = ab.filter((a) => a.who === 'me' && a.date >= addDays(date, -30) && a.date < date).length;
    const her30 = ab.filter((a) => a.who === 'her' && a.date >= addDays(date, -30) && a.date < date).length;
    if (her30 >= me30 && her30 > 0) { p += 0.08; reasons.push('у неё за месяц отлучек не меньше'); }
    else if (me30 - her30 >= 3) { p -= 0.08; reasons.push('за месяц вы уходили заметно чаще неё'); }
    if (kind && withWhom) {
      const same = ab.filter((a) => a.who === 'me' && a.kind === kind && (a.with || '').toLowerCase() === withWhom.toLowerCase() && a.date >= addDays(date, -10) && a.date < date).length;
      if (same) { p -= 0.07; reasons.push('с этой компанией уже были недавно'); }
    }
    const f = forecast(data.moods, data.periods, data.profile, date);
    if (f.score <= 2.6) { p -= 0.15; reasons.push('ожидается плохое настроение'); }
    else if (f.score >= 4) { p += 0.05; reasons.push('ожидается хорошее настроение'); }
    const cyc = cycleInfo(data.periods, data.profile, date);
    if (cyc.known && cyc.phase === 'pms') { p -= 0.05; reasons.push('перед месячными'); }
    const gifts = (data.gifts || []).filter((g) => g.date <= date && g.date >= addDays(date, -7)).length;
    if (gifts) { p += 0.05; reasons.push('недавно был знак внимания'); }
    if (absOn(ab, 'her', date)) { p = Math.max(p, 0.85); reasons.push('её в этот день и так не будет'); }
    p = Math.max(0.05, Math.min(0.95, p));
    return { p, reasons };
  }
  function bestDayToGo(data, from, n) {
    let best = null;
    for (let i = 0; i < (n || 7); i++) { const d = addDays(from, i); const r = letGo(data, d); if (!best || r.p > best.p + 0.001) best = { date: d, p: r.p }; }
    return best;
  }
  /** Вероятность близости в дату: её обычная частота с поправками на фазу, день недели и настроение. */
  function intimacyChance(data, date) {
    const entries = (data.entries || []).filter((e) => e.type === 'yes');
    const start = data.startDate || (entries.length ? entries.map((e) => e.date).sort()[0] : date);
    const from = addDays(date, -180) > start ? addDays(date, -180) : start;
    const span = Math.max(1, diffDays(date, from));
    const daysSet = new Set(entries.filter((e) => e.date >= from && e.date < date).map((e) => e.date));
    const base = daysSet.size / span;
    if (span < 21 || daysSet.size < 3) return { p: null, reasons: ['мало данных: нужно 3 недели учёта'] };
    let p = base; const reasons = ['обычно ' + Math.round(base * 100) + '% дней'];
    const ph = phaseOn(data.periods, data.profile, date);
    if (ph) {
      let inPh = 0, phDays = 0;
      for (let i = 1; i <= span; i++) { const d = addDays(date, -i); if (phaseOn(data.periods, data.profile, d) === ph) { phDays++; if (daysSet.has(d)) inPh++; } }
      if (phDays >= 6) { const r = (inPh / phDays) / (base || 1); const adj = Math.max(0.2, Math.min(2.5, r)); p *= adj; if (Math.abs(adj - 1) > 0.2) reasons.push(PHASES[ph] + ': ' + (adj > 1 ? 'чаще' : 'реже') + ' обычного'); }
      else if (ph === 'period') { p *= 0.3; reasons.push('месячные'); }
    }
    const wd = parse(date).getDay();
    let wdDays = 0, wdHit = 0;
    for (let i = 1; i <= span; i++) { const d = addDays(date, -i); if (parse(d).getDay() === wd) { wdDays++; if (daysSet.has(d)) wdHit++; } }
    if (wdDays >= 4) { const r = Math.max(0.4, Math.min(2, (wdHit / wdDays) / (base || 1))); p *= Math.sqrt(r); if (Math.abs(r - 1) > 0.3) reasons.push('этот день недели: ' + (r > 1 ? 'чаще' : 'реже')); }
    const f = forecast(data.moods, data.periods, data.profile, date);
    const ms = moodStats(data.moods, data.periods, data.profile, date);
    if (ms.base && f.score) { const r = Math.max(0.5, Math.min(1.5, f.score / ms.base)); p *= r; if (Math.abs(r - 1) > 0.1) reasons.push('настроение ' + (r > 1 ? 'выше' : 'ниже') + ' обычного'); }
    if (absOn(data.absences, 'her', date) || absOn(data.absences, 'me', date)) { p *= 0.2; reasons.push('кто-то из вас в отъезде или занят'); }
    return { p: Math.max(0.02, Math.min(0.95, p)), reasons };
  }
  /** Что стоит и чего не стоит делать сегодня. */
  function doDont(data, date) {
    const sg = suggestions(data, date);
    const f = sg.forecast, c = sg.cycle;
    const dos = sg.items.map((x) => x.title + '. ' + x.text);
    const donts = [];
    const sensitive = c.known && (c.phase === 'pms' || (c.phase === 'period' && c.day <= 2));
    if (sensitive) { donts.push('Не планировать вечер без неё и насыщенные дела'); donts.push('Не начинать трудных разговоров о деньгах и планах'); }
    if (f.score <= 2.6) { donts.push('Не уходить вечером без договорённости заранее'); donts.push('Не спорить по мелочам, лучше спросить, чем помочь'); }
    const mine = (data.absences || []).filter((a) => a.who === 'me' && a.date >= addDays(date, -14) && a.date <= date).length;
    if (mine >= 3) donts.push('Не планировать ещё одну отлучку на этой неделе');
    const y = data.moods && data.moods[addDays(date, -1)];
    if (y && (y.tags || []).includes('Ссора')) donts.push('Не возвращаться ко вчерашней ссоре с упрёками');
    if (absOn(data.absences, 'her', date)) dos.unshift('Её сегодня нет: написать днём, встретить вечером');
    return { dos: dos.slice(0, 4), donts: donts.slice(0, 4) };
  }

  // ---------- шифрование: PBKDF2 → AES-GCM ----------
  const subtle = () => (root.crypto && root.crypto.subtle) || globalThis.crypto.subtle;
  const rnd = (n) => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));
  function b64(buf) { let s = ''; new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
  const ITER = 250000;
  async function deriveKey(pin, salt, iter) {
    const base = await subtle().importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'PBKDF2', salt, iterations: iter || ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(key, salt, obj) {
    const iv = rnd(12);
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { app: 'ritm', v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  }
  async function open(pin, box) {
    const salt = unb64(box.salt);
    const key = await deriveKey(pin, salt, box.iter);
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct)); // бросит ошибку при неверном PIN
    return { key, salt, data: JSON.parse(new TextDecoder().decode(pt)) };
  }

  root.Ritm = { iso, parse, addDays, diffDays, todayIso, human, plural, fmt, MONTHS, MONTHS_SHORT, MONTHS_GEN, stats, cycleInfo, PHASES, phaseOn, predictedPeriodDays, actualPeriodDays, moodStats, forecast, moodLabel, MOOD_LABEL, upcoming, onThisDay, togetherFor, suggestions, nextOccurrence, ABS_KIND, absDays, absOn, absenceStats, letGo, bestDayToGo, intimacyChance, doDont, deriveKey, seal, open, rnd };
})(typeof window !== 'undefined' ? window : globalThis);
