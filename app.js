'use strict';
const $ = s => document.querySelector(s), M = $('#m');
function el(t, a = {}, ...k) {
  const e = document.createElement(t);
  for (const [n, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (n === 'on') for (const [x, f] of Object.entries(v)) e.addEventListener(x, f);
    else if (n === 'cls') e.className = v;
    else if (n === 'val') e.value = v;
    else e.setAttribute(n, v === true ? '' : v);
  }
  e.append(...k.flat(9).filter(x => x != null && x !== false));
  return e;
}
const btn = (t, cls, f) => el('button', { cls, on: { click: f } }, t);
const role = (b, r) => { b.setAttribute('role', r); b.setAttribute('aria-checked', 'false'); return b };

/* --- памет в телефона --- */
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } }
};
let P = null, i = 0, atHome = true;
function save() {
  P.at = new Date().toISOString();
  if (!LS.set('dd_' + P.id, P)) alert('Телефонът не може да запази отговора. Натисни „Всички въпроси“ и после „Изпрати отговорите дотук“.');
}
/* Линкът от Вайбър може да отвори втори раздел. Старият раздел не бива да презапише новите отговори. */
function fresh() {
  if (!P || atHome) return; const d = LS.get('dd_' + P.id);
  if (!d) return home();
  if (d.at > (P.at || '')) { stopAll(); P = d; build(); sections() }
}
addEventListener('storage', e => { if (P && e.key === 'dd_' + P.id) fresh() });
addEventListener('visibilitychange', () => { document.hidden ? stopAll() : fresh() });
addEventListener('pageshow', e => { if (e.persisted) fresh() });
addEventListener('pagehide', () => stopAll());

const idb = () => new Promise((y, n) => {
  const r = indexedDB.open('dd', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('v');
  r.onsuccess = () => y(r.result); r.onerror = () => n(r.error);
});
async function vox(mode, k, v) {
  const d = await idb();
  return new Promise((y, n) => {
    const t = d.transaction('v', mode === 'get' ? 'readonly' : 'readwrite'), s = t.objectStore('v');
    const r = mode === 'get' ? s.get(k) : mode === 'put' ? s.put(v, k) : s.delete(k);
    t.oncomplete = () => { d.close(); y(r.result) }; t.onabort = t.onerror = () => { d.close(); n(t.error) };
  });
}

/* --- въпросите за този човек --- */
const tx = s => s.replace(/\{([^|}]*)\|([^}]*)\}/g, (_, m, f) => P.sex === 'f' ? f : m);
const MIN = { scale: .15, one: .3, many: .5, short: .6, long: 2, voice: 1.5 };
const mins = q => MIN[q.t] + (q.why ? .5 : 0);
let Q = [], S = [];
function build() {
  S = SECTIONS;
  Q = S.flatMap((s, n) => s.q.map((q, j) => ({ ...q, s, n, j })));
}
const A = id => P.a[id] || {};
const has = a => (Array.isArray(a.v) ? a.v.length > 0 : a.v != null) || !!(a.t || '').trim() || !!a.voice;
const filled = q => has(A(q.id)), done = q => filled(q) || !!A(q.id).skip;
const span = n => n < 1 ? 'под минута' : n < 60 ? `около ${n} мин` : `около ${Math.floor(n / 60)} ч${n % 60 ? ' и ' + n % 60 + ' мин' : ''}`;
const sum = l => Math.round(l.reduce((s, q) => s + mins(q), 0));
const left = () => Q.every(done) ? 'Готово' : 'Остават ' + span(sum(Q.filter(q => !done(q))));
const pct = () => Math.floor(100 * Q.filter(done).length / Q.length);
const qn = n => n === 1 ? '1 въпрос' : n + ' въпроса';
const total = () => Math.round(sum(SECTIONS.flatMap(s => s.q)) / 5) * 5;

/* --- екрани --- */
function show(...k) {
  stopAll(); M.replaceChildren(...k.flat(9).filter(Boolean)); scrollTo(0, 0);
  if (!atHome && !history.state?.dd) history.pushState({ dd: 1 }, '');
  const h = M.querySelector('h1,h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
}
addEventListener('popstate', () => { if (!atHome) $('#ft').hidden ? home() : i ? go(i - 1) : sections() });
const bars = (b, start) => { atHome = !!start; $('#hd').hidden = !b; $('#ft').hidden = !b };

const UA = navigator.userAgent, IOS = /iPhone|iPad/.test(UA), AND = /Android/.test(UA);
const inApp = /; wv\)|Viber|FBAN|FBAV|Instagram/i.test(UA) || (IOS && !/Safari\//.test(UA));
const URL0 = location.href.split('#')[0];
function home() {
  stopAll(); bars(false, true);
  const ppl = LS.get('dd_people', []).map(id => LS.get('dd_' + id)).filter(Boolean), list = [];
  for (const d of ppl) {
    P = d; build(); const x = pct();
    list.push(btn(`Продължи: ${d.name}, ${x}% готово`, 'full p', () => { openP(d.id); sections() }));
  }
  P = null;
  show(
    el('h1', {}, 'Разкажи за себе си'),
    el('p', {}, 'От отговорите ти близките могат да направят програма, която говори като теб. Ти решаваш дали да я има.'),
    el('p', {}, 'Натискаш, пишеш или просто говориш. Можеш да спреш по всяко време и да продължиш друг ден.'),
    el('p', {}, `Цялата е ${span(total())}. Най-важното е в началото.`),
    size(),
    inApp && el('div', { cls: 'note' }, el('b', {}, 'Първо отвори страницата в браузъра. '), 'Тук микрофонът може да не работи и отговорите може да се загубят. ',
      AND && location.protocol === 'https:' && el('p', {}, el('a', { href: 'intent://' + URL0.slice(8) + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(URL0) + ';end' }, 'Отвори в Chrome')),
      el('p', {}, IOS ? 'Натисни знака за споделяне или компаса и избери „Отвори в Safari“.' : 'Ако не стане, натисни трите точки горе и избери „Отвори в Chrome“.'), copyBtn()),
    IOS && !inApp && !navigator.standalone && el('div', { cls: 'note' }, 'На iPhone отваряй анкетата само от Safari. Натисни „Споделяне“, после „Към начален екран“ и влизай винаги оттам. В края на всеки ден изпращай отговорите дотук, за да имаш копие.'),
    list, btn(ppl.length ? 'Нов човек' : 'Започни', 'full' + (ppl.length ? '' : ' p'), start),
    el('details', { cls: 'card' }, el('summary', {}, 'Още възможности'),
      btn('Имам файл с предишни отговори', 'full', () => $('#imp').click()),
      el('input', { type: 'file', id: 'imp', accept: '.txt,text/plain', hidden: true, on: { change: e => { const f = e.target.files[0]; e.target.value = ''; imp(f) } } }),
      btn('Изпрати анкетата на друг човек', 'full', shareLink)),
    el('div', { cls: 'card' }, el('h2', {}, 'Къде отиват отговорите?'),
      el('p', {}, 'Остават само в този телефон, докато ти не ги изпратиш на някого.'),
      el('p', {}, 'Ако говориш, вместо да пишеш, звукът отива при Google или Apple, които го превръщат в текст. Същото става и при гласовото писане на клавиатурата. Ако не искаш това, пиши.')));
}
function copyBtn() { const b = btn('Копирай линка', 'full c', async () => { try { await navigator.clipboard.writeText(URL0); b.textContent = 'Линкът е копиран' } catch { prompt('Копирай линка:', URL0) } }); return b }
function size() {
  const z = d => { const v = Math.min(28, Math.max(17, LS.get('dd_fs', 20) + d)); LS.set('dd_fs', v); document.documentElement.style.setProperty('--fs', v + 'px') };
  return el('div', { cls: 'row' }, btn('По-дребни букви', 'c', () => z(-2)), btn('По-едри букви', 'c', () => z(2)));
}
function openP(id) { P = LS.get('dd_' + id); build() }
function create(d) {
  P = { v: 1, qv: QV, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), a: {}, made: new Date().toISOString(), ...d };
  LS.set('dd_people', [...LS.get('dd_people', []), P.id]); save(); build(); navigator.storage?.persist?.(); intro(0);
}
function group(name, o, f) {
  const bs = o.map(([v, t], k) => role(btn(t, 'op', () => { bs.forEach((x, j) => x.setAttribute('aria-checked', j === k)); f(v) }), 'radio'));
  return [el('div', { cls: 'lb' }, name), el('div', { role: 'radiogroup', 'aria-label': name }, bs)];
}
function start() {
  bars(false);
  let sex = null; const now = new Date().getFullYear();
  const nm = el('input', { type: 'text', id: 'nm', autocomplete: 'off' }), yr = el('input', { type: 'number', id: 'yr', inputmode: 'numeric', placeholder: 'например 1952' });
  const err = el('p', { role: 'alert', cls: 'err' }), bad = t => { err.textContent = t };
  show(
    el('h1', {}, 'Да се запознаем'),
    el('label', { for: 'nm' }, 'Как се казваш?'), nm,
    el('label', { for: 'yr' }, 'През коя година си роден или родена?'), yr,
    group('Аз съм:', [['f', 'Жена'], ['m', 'Мъж']], v => sex = v), err,
    btn('Напред', 'p full', () => {
      const y = +yr.value;
      if (!nm.value.trim()) return bad('Напиши името.');
      if (!(y >= 1900 && y <= now)) return bad('Напиши годината с четири цифри, например 1952.');
      if (now - y < 18) return bad('Анкетата е само за хора, навършили 18 години.');
      if (!sex) return bad('Избери жена или мъж.');
      create({ name: nm.value.trim(), year: y, sex });
    }),
    btn('Назад', 'full c', home));
}

/* --- всички въпроси --- */
const label = (q, a) => q.t === 'scale' ? (a.v != null ? SCALE[a.v] : '') : Array.isArray(a.v) ? a.v.map(x => tx(q.o[x])).join(', ') : a.v != null ? tx(q.o[a.v]) : '';
const brief = q => { const a = A(q.id); return [label(q, a), a.t, a.voice ? 'Има гласов запис' : ''].filter(Boolean).join('. ') };
function sections() {
  stopAll(); bars(false);
  const nx = Q.findIndex(q => !done(q));
  show(
    el('h1', {}, P.name), el('div', { cls: 'bar' }, el('i', { style: `width:${pct()}%` })), el('p', {}, nx < 0 ? 'Мина през всички въпроси. Остава да изпратиш отговорите.' : `${pct()}% готово. ${left()}.`),
    nx >= 0 ? btn(pct() ? 'Продължи оттам, докъдето стигна' : 'Започни', 'p full', () => go(nx)) : btn('Изпрати отговорите', 'p full', out),
    nx >= 0 && btn('Изпрати отговорите дотук', 'full', out),
    S.map((s, n) => {
      const qs = Q.filter(q => q.n === n), d = qs.filter(filled).length, k = qs.filter(q => !filled(q) && done(q)).length;
      return el('details', { cls: 'card' },
        el('summary', {}, el('span', {}, `${n + 1}. ${s.n}`), el('span', { cls: 'mut sm' }, d + k === qs.length ? (k ? `✓ пропуснати: ${k}` : '✓ готово') : `${d + k} от ${qs.length}`)),
        qs.map(q => el('button', { cls: 'qi', on: { click: () => go(Q.indexOf(q)) } }, `${filled(q) ? '✓ ' : ''}${q.j + 1}. ${tx(q.q)}`, el('span', { cls: 'a' }, filled(q) ? brief(q) : A(q.id).skip ? 'Пропуснат' : 'Без отговор'))));
    }),
    el('p', { cls: 'sm mut' }, 'Изпращай отговорите дотук в края на всеки ден. Ако телефонът се изгуби или паметта му се изчисти, ще продължиш от този файл.'),
    size(), btn('Начало', 'full', home),
    btn('Изтрий отговорите', 'full del', async () => {
      if (!confirm(`Да изтрия ли всички отговори на ${P.name} от този телефон? Това не може да се отмени.`)) return;
      const p = P; for (const [q, a] of Object.entries(p.a)) if (a.voice) await vox('del', p.id + q).catch(() => { });
      localStorage.removeItem('dd_' + p.id); LS.set('dd_people', LS.get('dd_people', []).filter(x => x !== p.id)); home();
    }));
}
function intro(n) {
  bars(false);
  const s = S[n], f = Q.findIndex(q => q.n === n), l = f + s.q.length - 1;
  show(
    el('p', { cls: 'mut' }, `Раздел ${n + 1} от ${S.length}`), el('h1', {}, s.n), el('p', {}, tx(s.why)),
    el('p', { cls: 'mut' }, `${qn(s.q.length)}, ${span(sum(s.q))}.`),
    n > 0 && el('div', { cls: 'note' }, 'Ако вече ти е дошло много, спри тук. Всичко е запазено и ще продължиш точно от това място.'),
    btn(n ? 'Продължавам' : 'Започвам', 'p full', () => go(f)),
    btn(n ? 'Спирам за днес' : 'Виж всички раздели', 'full c', sections));
}

/* --- един въпрос --- */
function go(k) {
  i = k; const q = Q[k], a = { ...A(q.id) }; delete a.skip; bars(true);
  const put = () => { P.a[q.id] = { ...a, at: new Date().toISOString() }; if (!has(a)) delete P.a[q.id]; save(); head() };
  const kids = [el('h2', { id: 'qt' }, tx(q.q)), q.h && el('p', { cls: 'mut' }, tx(q.h)), say(q)];
  const o = q.t === 'scale' ? SCALE : q.o;
  if (o) {
    const multi = q.t === 'many', msg = el('p', { role: 'status', cls: 'mut' }, q.max ? `Избери до ${q.max}.` : 'Можеш да избереш повече от едно.');
    const set = () => bs.forEach((b, j) => b.setAttribute('aria-checked', multi ? (a.v || []).includes(j) : a.v === j));
    const bs = o.map((t, j) => role(btn(tx(t), 'op' + (multi ? ' m' : ''), () => {
      if (multi) {
        let v = a.v || [];
        if (v.includes(j)) v = v.filter(x => x !== j);
        else if (q.max && v.length >= q.max) { msg.textContent = `Вече избра ${q.max}. Махни едно, за да сложиш друго.`; return }
        else v = j === q.solo ? [j] : [...v.filter(x => x !== q.solo), j];
        a.v = v;
      } else a.v = j;
      a.vt = [].concat(a.v).map(x => tx(o[x])); set(); put(); clr.hidden = multi;
    }), multi ? 'checkbox' : 'radio'));
    const clr = btn('Махни отговора', 'full c', () => { delete a.v; delete a.vt; set(); put(); clr.hidden = true }); clr.hidden = multi || a.v == null;
    kids.push(multi && msg, el('div', { role: multi ? 'group' : 'radiogroup', 'aria-labelledby': 'qt' }, bs), clr); set();
  }
  if (q.t === 'voice') kids.push(recorder(q, a, put));
  else if (!o || q.why || q.other) kids.push(...text(q, a, put, o ? (q.other ? 'Друг човек (по желание)' : 'Защо? (по желание)') : null));
  show(kids); head();
}
function head() {
  const q = Q[i];
  $('#hs').textContent = `${q.n + 1}. ${q.s.n}`; $('#hl').textContent = `Въпрос ${q.j + 1} от ${q.s.q.length}. ${left()}`;
  $('#bar').firstChild.style.width = pct() + '%'; $('#bar').setAttribute('aria-valuenow', pct()); $('#next').textContent = filled(q) ? 'Напред' : 'Пропусни';
}
function after(k) {
  if (k + 1 >= Q.length) return Q.every(done) ? finish() : sections();
  Q[k + 1].n !== Q[k].n ? intro(Q[k + 1].n) : go(k + 1);
}
$('#next').onclick = () => { stopAll(); const q = Q[i]; if (!filled(q)) { P.a[q.id] = { skip: 1, at: new Date().toISOString() }; save() } after(i) };
$('#back').onclick = () => i ? go(i - 1) : sections();
$('#menu').onclick = sections;
function finish() {
  bars(false);
  show(el('h1', {}, 'Готово, благодаря!'), el('p', {}, 'Мина през всички въпроси. Остава да изпратиш отговорите.'), btn('Изпрати отговорите', 'p full', out), btn('Прегледай и поправи', 'full', sections));
}

/* --- прочитане на глас --- */
const TTS = window.speechSynthesis;
function say(q) {
  if (!TTS) return null;
  return btn('Прочети ми въпроса', 'say', () => {
    if (TTS.speaking) return TTS.cancel();
    const all = TTS.getVoices(), v = all.find(v => /^bg/i.test(v.lang));
    if (all.length && !v) return alert('На този телефон няма български глас.');
    const u = new SpeechSynthesisUtterance([q.q, q.h].filter(Boolean).map(tx).join(' ')); u.lang = 'bg-BG'; if (v) u.voice = v; u.rate = .9; TTS.speak(u);
  });
}

/* --- говор към текст --- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let stopMic = null, stopRec = null;
function stopAll() { stopMic?.(); stopRec?.(); TTS?.cancel() }
const KB = 'Натисни полето, а после микрофона на клавиатурата.';
const MICOFF = 'Микрофонът е забранен. Натисни знака вляво от адреса най-горе, после „Разрешения“, „Микрофон“ и „Разреши“.';
const MICERR = { 'not-allowed': MICOFF, 'service-not-allowed': 'Гласовото писане е изключено. ' + KB, network: 'Няма връзка за гласовото писане. Можеш да пишеш.' };
function text(q, a, put, lab) {
  const ta = el('textarea', { id: 'ta', cls: q.t === 'long' ? '' : 's', 'aria-labelledby': lab ? 'tl' : 'qt', val: a.t || '' }), live = el('div', { cls: 'live', role: 'status' });
  let on = false, r = null, fails = 0;
  ta.addEventListener('input', () => { a.t = ta.value; if (a.mic) a.fix = 1; put(); if (on) stop() });
  const mic = btn('Говори, аз ще пиша', 'mic', () => on ? stop() : begin());
  function stop(m) {
    if (!on) return; on = false; stopMic = null; r.commit(); try { r.stop() } catch { }
    mic.textContent = 'Говори, аз ще пиша'; mic.classList.remove('on'); live.removeAttribute('aria-live'); live.textContent = m || (ta.value ? 'Прочети го и поправи, ако има грешка.' : '');
  }
  function begin() {
    if (!SR) { live.textContent = 'Този браузър не пише сам по глас. ' + KB; ta.focus(); return }
    TTS?.cancel(); on = true; fails = 0; stopMic = stop; mic.textContent = 'Спри, казах всичко'; mic.classList.add('on'); live.setAttribute('aria-live', 'off'); live.textContent = 'Слушам те…'; listen();
  }
  function listen() { // кратки сесии една след друга: непрекъснатият режим в Chrome за Android повтаря думи
    const me = P, s = r = new SR(), base = ta.value.trimEnd(); let mine = ta.value, last = '';
    s.lang = 'bg-BG'; s.interimResults = true; s.continuous = false;
    const write = f => { // пише само ако никой не е пипал текста междувременно
      if (!f || P !== me || (me.a[q.id]?.t || '') !== mine || mine === (base ? base + ' ' : '') + f) return;
      const cap = !base || /[.!?…]$/.test(base);
      ta.value = mine = (base ? base + ' ' : '') + (cap ? f[0].toUpperCase() + f.slice(1) : f); ta.scrollTop = ta.scrollHeight;
      a.t = mine; a.mic = 1; me.a[q.id] = { ...a, at: new Date().toISOString() }; save(); if (!$('#ft').hidden && Q[i]?.id === q.id) head();
    };
    s.commit = () => write(last);
    s.onresult = e => {
      let t = '', fin = false;
      for (const x of e.results) { const p = x[0].transcript.trim(); t = p.startsWith(t) ? p : t + ' ' + p; fin = fin || x.isFinal }
      last = t.trim(); if (last) fails = 0; if (fin) write(last);
      if (on && r === s) live.textContent = fin ? 'Слушам те…' : '… ' + last;
    };
    s.onerror = e => { if (r === s && e.error !== 'no-speech' && e.error !== 'aborted') stop(MICERR[e.error] || 'Микрофонът не тръгна. ' + KB) };
    s.onend = () => {
      write(last); if (!on || r !== s) return;
      if (!last && ++fails > 3) return stop('Не чух нищо. Натисни пак, когато искаш да говориш.');
      setTimeout(() => on && r === s && listen(), 150);
    };
    try { s.start() } catch { stop('Микрофонът не тръгна. ' + KB) }
  }
  return [lab && el('label', { id: 'tl', for: 'ta' }, lab), mic, live, ta, el('button', { cls: 'full c kb', on: { click: () => ta.blur() } }, 'Готово с писането')];
}

/* --- запис на самия глас --- */
function recorder(q, a, put) {
  const me = P, key = P.id + q.id, au = el('audio', { controls: true, hidden: true }), st = el('p', { role: 'status', cls: 'mut' }); let mr = null, busy = false;
  const play = f => { au.src = URL.createObjectURL(f); au.hidden = false };
  const free = s => s?.getTracks().forEach(t => t.stop());
  const b = btn(a.voice ? 'Запиши наново' : 'Запиши гласа ми', 'mic', async () => {
    if (mr) return mr.stop(); if (busy) return;
    if (!window.MediaRecorder || !navigator.mediaDevices) { st.textContent = 'Този телефон не може да записва тук. Изпрати гласово съобщение направо във Вайбър.'; return }
    if (a.voice && !confirm('Вече има запис. Новият ще го замени. Да започна ли?')) return;
    busy = true; let s, rec; const c = [];
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); const mt = ['audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)); rec = new MediaRecorder(s, mt ? { mimeType: mt } : {}) }
    catch { free(s); st.textContent = MICOFF; return } finally { busy = false }
    if (!b.isConnected) return free(s);
    mr = rec; const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    rec.ondataavailable = e => c.push(e.data);
    rec.onstop = async () => {
      free(s); lock?.release(); mr = null; stopRec = null; b.textContent = a.voice ? 'Запиши наново' : 'Запиши гласа ми'; b.classList.remove('on');
      const f = new Blob(c, { type: rec.mimeType }); if (!f.size) { st.textContent = 'Не се чу нищо. Опитай пак.'; return }
      try {
        await vox('put', key, f); a.voice = 1; const x = { ...a, at: new Date().toISOString() };
        if (P === me) put(); else { const d = LS.get('dd_' + me.id); if (d) { d.a[q.id] = x; d.at = x.at; LS.set('dd_' + me.id, d) } }
        b.textContent = 'Запиши наново'; del.hidden = false; st.textContent = 'Записът е запазен. Чуй го.'; play(f);
      } catch { st.textContent = 'Записът не се запази. Паметта на телефона може да е пълна.' }
    };
    rec.start(1000); stopRec = () => rec.state !== 'inactive' && rec.stop(); b.textContent = 'Спри записа'; b.classList.add('on'); st.textContent = 'Записвам…';
  });
  if (a.voice) vox('get', key).then(f => f ? play(f) : st.textContent = 'Записът не е в този телефон. Можеш да го запишеш пак.').catch(() => { });
  const del = btn('Изтрий записа', 'full c', async () => { if (!confirm('Да изтрия ли записа? Това не може да се отмени.')) return; await vox('del', key).catch(() => { }); delete a.voice; au.hidden = del.hidden = true; b.textContent = 'Запиши гласа ми'; put(); st.textContent = 'Записът е изтрит.' });
  del.hidden = !a.voice; return el('div', {}, b, st, au, del);
}

/* --- изпращане и копие ---
   Файлът има четима част, после JSON. Скритите отговори (hold) стоят само в „holdout“, кодирани,
   за да не ги види двойникът, ако някой даде файла на модел. */
const MARK = '=== ДАННИ ЗА ПРОГРАМАТА (не променяй надолу) ===';
const b64 = s => { let r = ''; for (const c of new TextEncoder().encode(s)) r += String.fromCharCode(c); return btoa(r) };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
const audioName = (q, t) => `Глас ${P.name.replace(/[\\/:*?"<>|]/g, '')} ${q.id} ${P.id}.${/mp4/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : 'webm'}`;
function pack() {
  const open = {}, hid = {}, held = new Set(SECTIONS.flatMap(s => s.q).filter(q => q.hold).map(q => q.id));
  for (const [k, a] of Object.entries(P.a)) (held.has(k) ? hid : open)[k] = a;
  const V = id => A(id).v, who = SECTIONS[0].q.find(q => q.id === 'r_who');
  return {
    schema: 'dvoinik-anketa/3', exportedAt: new Date().toISOString(), ...P, a: open, holdout: b64(JSON.stringify(hid)),
    consent: { // пропуснат въпрос = „не“
      twin: V('r_ok') === 0, sensitive: V('r_sens') === 0 ? 'use' : V('r_sens') === 2 ? 'delete' : 'store_only', voice: ['always', 'while_alive'][V('r_voice')] || 'no',
      after: ['keep', 'one_year', 'delete', 'controller_decides'][V('r_after')] || 'delete',
      audience: (V('r_who') || []).map(x => who.o[x]), audienceOther: A('r_who').t || null, controller: A('r_boss').t || null, never: A('r_never').t || null
    },
    answers: Q.filter(q => !q.hold && P.a[q.id]).map(q => {
      const a = A(q.id), r = { id: q.id, section: q.s.id, type: q.t, question: tx(q.q), at: a.at };
      if (a.skip) return { ...r, skipped: true };
      if (a.v != null) { r.value = a.v; r.label = label(q, a) }
      if (q.key) { r.key = q.key; r.scored = q.key[1] === '+' ? a.v : 4 - a.v }
      if (a.t) { r[q.why ? 'why' : q.other ? 'other' : 'text'] = a.t; r.input = a.mic ? (a.fix ? 'mic_edited' : 'mic') : 'typed' }
      if (a.voice) r.voice = true; if (q.sens) r.sensitive = true; return r;
    })
  };
}
function doc() {
  const L = [`Анкета: ${P.name}`, `Дата: ${new Date().toLocaleDateString('bg-BG')}`, ''];
  if (A('r_ok').v !== 0) L.push(A('r_ok').v == null ? 'ВНИМАНИЕ: няма отговор на въпроса за съгласие. Не прави двойник.' : `ВНИМАНИЕ: ${label(Q.find(q => q.id === 'r_ok'), A('r_ok'))}. Не прави двойник.`, '');
  S.forEach((s, n) => {
    const qs = Q.filter(q => q.n === n && filled(q)), open = qs.filter(q => !q.hold), h = qs.length - open.length; if (!qs.length) return;
    L.push(`${n + 1}. ${s.n.toUpperCase()}`, ''); open.forEach(q => L.push(tx(q.q), '   ' + brief(q).replace(/\n/g, '\n   '), ''));
    if (h) L.push(`(Скрити отговори за проверка: ${h}. Не се показват на двойника.)`, '');
  });
  return L.join('\n') + '\n' + MARK + '\n' + JSON.stringify(pack());
}
async function out() {
  stopAll(); bars(false); const me = P;
  const d = new Date().toISOString().slice(0, 10), nm = P.name.replace(/[\\/:*?"<>|]/g, ''), tf = new File([doc()], `Анкета ${nm} ${d}.txt`, { type: 'text/plain' }), vs = []; let lost = 0;
  for (const q of Q) if (A(q.id).voice) { const v = await vox('get', P.id + q.id).catch(() => null); if (!v) { lost++; continue } const t = v.type.split(';')[0] || 'audio/webm'; vs.push(new File([v], audioName(q, t), { type: t })) }
  if (P !== me || atHome) return;
  const can = fs => { try { return !!navigator.canShare?.({ files: fs }) } catch { return false } }, st = el('p', { role: 'status' });
  const dl = fs => { fs.forEach((f, k) => setTimeout(() => { const u = URL.createObjectURL(f), l = el('a', { href: u, download: f.name }); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 9e3) }, k * 600)); st.textContent = inApp ? 'Ако файлът не се появи в „Изтегляния“, отвори страницата в браузъра и опитай оттам.' : 'Файлът е в „Изтегляния“. Можеш да го изпратиш и оттам.' };
  const send = fs => async () => { if (!can(fs)) return dl(fs); try { await navigator.share({ files: fs }); st.textContent = 'Провери във Вайбър дали файлът е отишъл.' } catch (e) { if (e.name !== 'AbortError') dl(fs) } };
  show(
    el('h1', {}, 'Изпрати отговорите'), el('p', {}, 'Вътре са лични неща. Пращай ги само на човек, на когото вярваш.'),
    btn(vs.length ? '1. Изпрати отговорите' : 'Изпрати отговорите', 'p full', send([tf])),
    vs.length > 0 && btn('2. Изпрати и гласа', 'p full', send(vs)),
    lost > 0 && el('div', { cls: 'note' }, 'Един гласов запис не е в този телефон. Запиши го пак, ако го искаш.'),
    btn('Запази файла в телефона', 'full', () => dl([tf, ...vs])), st,
    btn('Назад към въпросите', 'full', sections));
}
async function imp(f) {
  if (!f) return;
  let d; try {
    const t = await f.text(), k = t.lastIndexOf(MARK); if (k < 0) throw 0;
    const x = JSON.parse(t.slice(k + MARK.length));
    if (x.v !== 1 || !/^[a-z0-9]+$/.test(x.id) || typeof x.a !== 'object') throw 0;
    const { holdout, consent, answers, schema, exportedAt, ...rest } = x; d = { ...rest, a: { ...x.a, ...(holdout ? JSON.parse(unb64(holdout)) : {}) } };
  } catch { return alert('Това не е файл от анкетата.') }
  const old = LS.get('dd_' + d.id); // слива отговор по отговор: остава по-новият
  if (old) { for (const [q, a] of Object.entries(old.a)) if (!d.a[q] || (a.at || '') > (d.a[q].at || '')) d.a[q] = a }
  d.at = new Date().toISOString();
  if (!LS.set('dd_' + d.id, d)) return alert('Паметта на телефона е пълна. Файлът не се зареди.');
  const l = LS.get('dd_people', []); if (!l.includes(d.id)) LS.set('dd_people', [...l, d.id]);
  openP(d.id); sections();
}
async function shareLink() {
  const text = 'Разкажи за себе си. Попълва се на части, може и с глас:';
  if (navigator.share) try { return await navigator.share({ title: 'Разкажи за себе си', text, url: URL0 }) } catch (e) { if (e.name === 'AbortError') return }
  location.href = 'viber://forward?text=' + encodeURIComponent(text + ' ' + URL0);
}
document.documentElement.style.setProperty('--fs', LS.get('dd_fs', 20) + 'px'); TTS?.getVoices(); home();
