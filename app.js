'use strict';
if (top !== self) top.location = location.href; // никой не може да вгради анкетата в чужда страница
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
  if (!LS.set('dd_' + P.id, P)) alert('Паметта на телефона е пълна и отговорът може да се загуби. Освободи място и опитай пак.');
}
/* Линкът от Вайбър може да отвори втори раздел. Старият раздел не бива да презапише новите отговори. */
function fresh() {
  if (!P || atHome) return; const d = LS.get('dd_' + P.id);
  if (!d) return home();
  if (d.at > (P.at || '')) { stopAll(); P = d; build(); sections() } else sync()
}
addEventListener('storage', e => { if (P && e.key === 'dd_' + P.id) fresh() });
addEventListener('visibilitychange', () => { document.hidden ? quiet() : fresh() });
addEventListener('pageshow', e => { if (e.persisted) fresh() });
addEventListener('pagehide', () => quiet());
addEventListener('online', () => sync());
setInterval(() => P?.out.length && sync(), 30000);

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

/* --- база данни ---
   Личният линк носи таен ключ след #. Той остава в телефона: сървърът получава само заключени редове и не може да ги прочете.
   P.a = отговорите на екрана, P.c = последно записаното, P.out = събития, които чакат интернет. Всяка промяна е ново събитие, старото остава. */
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rid = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const sha = t => crypto.subtle.digest('SHA-256', enc.encode(t));
const b64 = u => { let r = ''; for (let k = 0; k < u.length; k += 8192) r += String.fromCharCode(...u.subarray(k, k + 8192)); return btoa(r) };
const keys = {};
const kit = async k => keys[k] ??= { id: hex(await sha('id:' + k)).slice(0, 32), auth: hex(await sha('auth:' + k)), aes: await crypto.subtle.importKey('raw', await sha('enc:' + k), 'AES-GCM', false, ['encrypt', 'decrypt']) };
async function lock(K, tag, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(K.id + ':' + tag) }, K.aes, data)), r = new Uint8Array(12 + c.length);
  r.set(iv); r.set(c, 12); return r;
}
const unlock = (K, tag, u) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: enc.encode(K.id + ':' + tag) }, K.aes, u.slice(12));
async function api(K, a, x = {}) { // SB = адресът и публичният ключ на базата (owner.js)
  const r = await fetch(`${SB.url}/rest/v1/rpc/q_${a}`, { method: 'POST', headers: { apikey: SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p: K.id, k: K.auth, ...x }), cache: 'no-store' });
  if (!r.ok) throw Object.assign(Error('http'), { status: r.status }); const t = await r.text(); return t ? JSON.parse(t) : null;
}
const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), PART = 900000; // гласът пътува на парчета
/* Променя и паметта, и отворения човек: докато чакаме мрежата, може да е отворен друг. */
function upd(id, f) { const d = P?.id === id ? P : LS.get('dd_' + id); if (d) { f(d); LS.set('dd_' + id, d) } return d }
const body = a => ({ v: a.v ?? null, t: (a.t || '').trim(), voice: a.voice || null });
const same = (x, y) => JSON.stringify(body(x || {})) === JSON.stringify(body(y || {}));
const dirty = q => !same(P.a[q.id], P.c[q.id]);
function apply(d, e) {
  if (e.q === '_me') { d.name = e.name; d.year = e.year; d.sex = e.sex; return }
  if (e.q === '_twins') { d.twins = e.items || []; return }
  if (e.q === '_ask') { (d.asks ??= {})[e.id] = e; return }
  if (e.q === '_reply') { d.reps = { ...(d.reps || {}), ...Object.fromEntries((e.items || []).map(x => [x.id, x.a])) }; return }
  if (e.q === '_twin') { const k = new Set((e.items || []).map(x => x.id)); d.tw = [...(d.tw || []).filter(x => !k.has(x.id)), ...(e.items || [])]; return }
  if (d.out.some(x => x.q === e.q)) return; // тук има по-нов отговор, който още не е стигнал
  const clean = same(d.a[e.q], d.c[e.q]), a = e.del ? null : { v: e.v ?? undefined, t: e.t || undefined, mic: e.mic, fix: e.fix, voice: e.voice || undefined, mime: e.mime, parts: e.parts, at: e.at };
  if (a) d.c[e.q] = a; else delete d.c[e.q];
  if (clean) { if (a) d.a[e.q] = { ...a }; else delete d.a[e.q] }
}
let st8 = '', busy = null;
const tell = t => { st8 = t; document.querySelectorAll('.sv').forEach(x => x.textContent = t) };
const sv = () => el('p', { cls: 'sv mut sm', role: 'status' }, st8);
function sync() { return busy ??= run().finally(() => busy = null).then(r => r === 'ok' && P?.out.length ? sync() : r) } // отговор, дошъл докато се изпраща, тръгва веднага след това
async function run() {
  const me = P; if (!me?.key) return; const id = me.id;
  try {
    const K = await kit(me.key); if (me.out.length) tell('Записвам…');
    for (let o; (o = (P?.id === id ? P : LS.get('dd_' + id))?.out.slice(0, 40))?.length;) {
      for (const e of o) if (e.voice && !e.up) {
        const f = await vox('get', id + e.voice).catch(() => null);
        if (f) { const t = b64(await lock(K, e.voice, await f.arrayBuffer())); e.parts = Math.ceil(t.length / PART); for (let k = 0; k < e.parts; k++) await api(K, 'voice_put', { f: e.voice, part: k, d: t.slice(k * PART, (k + 1) * PART) }) }
        upd(id, d => { d.out.forEach(x => { if (x.uid === e.uid) { x.up = 1; x.parts = e.parts } }); for (const b of [d.a, d.c]) if (b[e.q]?.voice === e.voice) b[e.q].parts = e.parts });
      }
      const rows = await Promise.all(o.map(async e => { const { uid, up, ...x } = e; return { uid, d: b64(await lock(K, uid, enc.encode(JSON.stringify(x)))) } }));
      await api(K, 'put', { rows });
      const sent = new Set(o.map(e => e.uid)); upd(id, d => { d.out = d.out.filter(e => !sent.has(e.uid)) });
    }
    for (; ;) {
      const last = (P?.id === id ? P : LS.get('dd_' + id))?.last ?? 0, rows = await api(K, 'get', { since: last });
      if (!rows.length) break; const es = [];
      for (const r of rows) es.push(JSON.parse(new TextDecoder().decode(await unlock(K, r.uid, un64(r.d)))));
      upd(id, d => { es.forEach(e => apply(d, e)); d.last = rows.at(-1).n });
    }
    tell(P?.id === id && P.out.length ? 'Записвам…' : 'Запазено'); return 'ok';
  } catch (e) { tell(e.status === 404 || e.status === 403 ? 'Този профил вече го няма в базата.' : 'Запазено в телефона. Ще се качи, щом има интернет.'); return e.status || 'net' }
}
/* Записва отговора като събитие. why: typo | mistake | honest | mind | life | add | other | fix (поправка до 5 минути) */
function commit(q, why) {
  const a = P.a[q.id], e = { uid: rid(), q: q.id, at: new Date().toISOString(), qv: QV, s: q.s.id, type: q.t, question: tx(q.q) };
  if (!a || !has(a)) e.del = 1;
  else {
    const { v, t } = body(a); if (v != null) { e.v = v; e.label = label(q, a) } if (t) { e.t = t; if (a.mic) e.mic = 1; if (a.fix) e.fix = 1 }
    if (a.voice) { e.voice = a.voice; e.mime = a.mime; e.parts = a.parts } if (q.key && v != null) { e.key = q.key; e.score = q.key[1] === '+' ? v : 4 - v }
  }
  if (q.tw) e.guess = q.tw; if (q.sens) e.sens = 1; if (q.hold) e.hold = 1; if (P.c[q.id]) e.why = why || { k: 'fix' };
  P.out.push(e); if (e.del) delete P.c[q.id]; else P.c[q.id] = { ...a, at: e.at };
  if (q.id === 'r_sens' && e.v === 2) for (const x of Q) if (x.sens && P.a[x.id]) { delete P.a[x.id]; commit(x) } // „изтрийте го“
  save(); sync();
}
/* Правилата влизат в сила веднага. Иначе, ако отговорът е записан преди повече от 5 минути, питаме защо се променя: причината казва нещо за човека. */
const needs = q => P.c[q.id] && q.s.id !== 'start' && has(A(q.id)) && Date.now() - Date.parse(P.c[q.id].at) > 3e5;
function leave(f) { stopAll(); const q = Q[i]; if (atHome || $('#ft').hidden || !q || !dirty(q)) return f(); if (needs(q)) return reason(q, f); commit(q); f() }
function quiet() { stopAll(); if (P && !atHome && !$('#ft').hidden && Q[i] && dirty(Q[i]) && !needs(Q[i])) commit(Q[i]) }
function reason(q, f) {
  bars(false); delete P.a._why; const w = {}, err = el('p', { role: 'alert', cls: 'err' }), old = P.c[q.id], line = a => [label(q, a), a.t, a.voice ? 'гласов запис' : ''].filter(Boolean).join('. ');
  const thx = el('div', { cls: 'note', hidden: true }, 'Благодаря, че го казваш. Ако искаш, напиши отдолу защо отговори така преди, например от притеснение. И това помага двойникът да те разбира.');
  const t = { t: '' }, keep = el('div', { hidden: true }, group('Да знае ли двойникът и за стария отговор?', [[true, 'Да, нека знае и стария отговор'], [false, 'Не, само новия отговор']], v => w.use = v));
  show(el('h1', {}, 'Променяш отговора си'), el('p', { cls: 'mut' }, tx(q.q)),
    el('div', { cls: 'card' }, el('p', {}, el('b', {}, 'Беше: '), line(old)), el('p', {}, el('b', {}, 'Сега: '), line(A(q.id)))),
    group('Защо го променяш?', [['typo', 'Само поправих грешка при писането'], ['mistake', tx('Бях {сгрешил|сгрешила}')], ['honest', 'Преди не казах истината'], ['mind', 'Промених мнението си'], ['life', 'Нещо в живота ми се промени'], ['add', 'Спомних си още нещо'], ['other', 'Друго']],
      v => { w.k = v; keep.hidden = ['typo', 'mistake', 'add'].includes(v); thx.hidden = v !== 'honest' }),
    thx, text({ id: '_why', t: 'short' }, t, () => { P.a._why = { ...t } }, 'Разкажи повече (по желание)'), keep, err,
    btn('Запази промяната', 'p full', () => {
      stopAll(); if (!w.k) return err.textContent = 'Избери причина.'; if (!keep.hidden && w.use == null) return err.textContent = 'Избери дали двойникът да знае и за стария отговор.';
      commit(q, { k: w.k, t: t.t.trim() || undefined, use: !keep.hidden && w.use }); delete P.a._why; save(); f();
    }),
    btn('Върни стария отговор', 'full c', () => { stopAll(); P.a[q.id] = { ...old }; delete P.a._why; save(); f() }));
}

/* --- въпросите за този човек --- */
const tx = s => s.replace(/\{([^|}]*)\|([^}]*)\}/g, (_, m, f) => P.sex === 'f' ? f : m);
const MIN = { scale: .15, one: .3, many: .5, short: .6, long: 2, voice: 1.5 };
const mins = q => MIN[q.t] + (q.why ? .5 : 0);
let Q = [], S = [];
function build() {
  S = SECTIONS.filter(s => !s.off); const sig = S.map(s => s.id).join(); if (P && P.ns !== sig) { P.ns = sig; P.pos = 0 } // сменят ли се разделите или редът им, мястото се търси наново
  if (P?.tw?.length) S = [...S, { id: 'twin', n: 'Познава ли те двойникът?', why: TWHY, q: P.tw.map(x => ({ id: 'tw_' + x.id, t: 'one', why: 1, q: x.q, tw: x.g, o: TWOPT })) }];
  Q = S.flatMap((s, n) => s.q.map((q, j) => ({ ...q, s, n, j })));
}
/* „Познава ли те двойникът?“: двойникът е отговорил вместо човека, а той казва вярно ли е и поправя. Отговорите на двойника идват от програмата (запис „_twin“). */
const TWHY = 'Двойникът е отговорил на тези въпроси вместо теб, само по твоите отговори. Кажи вярно ли е. Ако не е, напиши или кажи как би {отговорил|отговорила} ти.';
const TWOPT = ['Да, така бих {казал|казала}', 'Отчасти', 'Не, не бих {казал|казала} това'];
const guess = q => q.tw && el('div', { cls: 'card ans' }, el('p', { cls: 'sm mut' }, 'Двойникът казва:'), el('p', { cls: 'pre' }, '„' + q.tw + '“'));
const A = id => P.a[id] || {};
const has = a => (Array.isArray(a.v) ? a.v.length > 0 : a.v != null) || !!(a.t || '').trim() || !!a.voice;
const filled = q => has(A(q.id));
const span = n => n < 1 ? 'под минута' : n < 60 ? `около ${n} мин` : `около ${Math.floor(n / 60)} ч${n % 60 ? ' и ' + n % 60 + ' мин' : ''}`;
const sum = l => Math.round(l.reduce((s, q) => s + mins(q), 0));
const left = k => { const l = Q.slice(k).filter(q => !filled(q)); return l.length ? 'Остават ' + span(sum(l)) : 'Мина през всичко' };
const count = () => Q.filter(filled).length, pct = () => Math.round(100 * count() / Q.length);
const qn = n => n === 1 ? '1 въпрос' : n + ' въпроса';
const total = () => Math.round(sum(SECTIONS.filter(s => !s.off).flatMap(s => s.q)) / 5) * 5;

/* --- екрани --- */
function show(...k) {
  stopAll(); M.dataset.s = ''; M.replaceChildren(...k.flat(9).filter(Boolean)); growAll(); scrollTo(0, 0);
  if (!atHome && !history.state?.dd) history.pushState({ dd: 1 }, '');
  const h = M.querySelector('h1,h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
}
addEventListener('popstate', () => { if (!atHome) $('#ft').hidden ? home() : leave(back) });
let lk = ''; // ключът за бутона „Линк“ горе
const top1 = k => { lk = k || ''; $('#link').hidden = $('#li').hidden = !lk; $('#hd').hidden = !lk };
const bars = (b, start) => { atHome = !!start; top1(P?.key); $('#hm').hidden = atHome; $('#hq').hidden = $('#menu').hidden = !b; $('#ft').hidden = !b };

const UA = navigator.userAgent, IOS = /iPhone|iPad/.test(UA), AND = /Android/.test(UA);
const inApp = /; wv\)|Viber|FBAN|FBAV|Instagram/i.test(UA) || (IOS && !/Safari\//.test(UA));
const BASE = location.href.split(/[?#]/)[0], mine = () => location.hash.length > 30;
function home(msg) {
  stopAll(); bars(false, true);
  const ppl = LS.get('dd_people', []).map(id => LS.get('dd_' + id)).filter(Boolean), list = [];
  for (const d of ppl) {
    P = d; build(); const x = count();
    list.push(btn((d.name ? `${x ? 'Продължи' : 'Започни'}: ${d.name}${x ? `, отговорени ${x} от ${Q.length}` : ''}` : 'Започни') + (d.key ? '' : ' (стара проба)'), 'full p', () => openP(d.id)));
    if (!d.key) list.push(btn(`Изтрий старата проба „${d.name || 'без име'}“ от телефона`, 'full c', () => { if (confirm(`Да изтрия ли старата проба „${d.name || ''}“ само от този телефон? Профилите в базата остават.`)) { drop(d.id); home() } }));
    if (x && d.name) list.push(btn(ppl.length > 1 ? `Прегледай отговорите: ${d.name}` : 'Прегледай отговорите си', 'full c', () => openP(d.id, true)));
  }
  const tw = ppl.find(d => d.key && d.twins?.length);
  P = null; top1(ppl.length === 1 && ppl[0].key);
  show(
    typeof msg === 'string' && el('div', { cls: 'note' }, msg), ppl.length ? [el('h1', {}, 'Радвам се да те видя'), list, btn('Създай профил за друг човек', 'full', () => hello())] : ask(),
    tw && el('div', { cls: 'card' }, el('h2', {}, 'Говори с двойници'), el('p', { cls: 'mut' }, 'Двойникът отговаря само от истинските отговори на човека. Отговорът идва по-късно, не веднага.'),
      tw.twins.map(t => btn(`Двойникът на ${t.who}`, 'full c', () => { openP(tw.id); chat(t.wid) }))),
    el('p', {}, 'От отговорите ти близките могат да направят програма, която говори като теб. Отговаряй само на каквото искаш.'),
    el('p', {}, 'Натискаш, пишеш или просто говориш. Всичко се запазва само. Спираш, когато искаш, и продължаваш друг ден от същия линк.'),
    el('p', {}, `Цялата е ${span(total())}. Най-важното е в началото.`),
    el('div', { cls: 'note' }, el('b', {}, 'Отговорите могат да се поправят. '), 'Можеш да поправиш всеки отговор, когато поискаш, дори ако преди не си казал или казала истината. Старият отговор се пази, а ти можеш да напишеш защо го поправяш.'),
    inApp && el('div', { cls: 'note' }, el('b', {}, 'По-удобно е в ' + (IOS ? 'Safari' : 'Chrome') + '. '), 'Тук микрофонът може да не работи. ',
      AND && location.protocol === 'https:' && !mine() && el('p', {}, el('a', { href: 'intent://' + BASE.slice(8) + '#Intent;scheme=https;package=com.android.chrome;end' }, 'Отвори в Chrome')),
      el('p', {}, IOS ? 'Натисни знака за споделяне или компаса и избери „Отвори в Safari“.' : 'Ако не стане, натисни трите точки горе и избери „Отвори в Chrome“.'), copyBtn(location.href)),
    size(), !ppl.length && el('div', { cls: 'note' }, el('b', {}, 'Вече си започвал или започвала анкетата? '), 'Например на друг телефон, на компютъра или във Вайбър. Тогава не прави нов профил. Отвори личния си линк от бутона „Линк“. Така отговорите ти остават на едно място.'),
    el('div', { cls: 'card' }, el('h2', {}, 'Къде отиват отговорите?'),
      el('p', {}, 'Заключват се още в телефона и се пазят в база данни. Използва ги алгоритъм, който от тях прави твоя дигитален двойник. Текстът може да се обработи и от външна услуга с изкуствен интелект. Достъп до базата има само този, който поддържа анкетата.'),
      el('p', {}, 'Можеш да промениш или да изтриеш всичко, когато поискаш.'),
      el('p', {}, 'Ако говориш, вместо да пишеш, звукът отива при ' + (ELEVEN ? 'ElevenLabs, Google или Apple' : 'Google или Apple') + ', които го превръщат в текст. Ако не искаш това, пиши.')));
}
/* Отваря личния линк: нов телефон или стар, отговорите идват от базата. */
async function enter() {
  const key = location.hash.slice(1).replace(/^%23/, ''); if (!/^[\w-]{40,60}$/.test(key)) return home();
  if (!crypto.subtle) return home('Тази страница трябва да се отвори през https.');
  const { id } = await kit(key);
  if (!LS.get('dd_' + id)) { LS.set('dd_' + id, { id, key, a: {}, c: {}, out: [], last: 0, at: '' }); LS.set('dd_people', [...LS.get('dd_people', []), id]) }
  P = LS.get('dd_' + id); const r = await sync();
  if (r === 404 || r === 403) { if (!count0(P)) drop(id); return home('Този профил вече го няма. Можеш да създадеш нов.') }
  if (r !== 'ok' && !P.name) { drop(id); return home('Няма връзка. Провери интернета и отвори линка пак.') }
  navigator.storage?.persist?.(); P.name && !inApp ? openP(id) : home();
}
const count0 = d => Object.keys(d.a).length;
function drop(id) { localStorage.removeItem('dd_' + id); LS.set('dd_people', LS.get('dd_people', []).filter(x => x !== id)) }
function copyBtn(u) { const b = btn('Копирай линка', 'full c', async () => { try { await navigator.clipboard.writeText(u); b.textContent = 'Линкът е копиран' } catch { prompt('Копирай линка:', u) } }); return b }
function size() {
  const z = d => { const v = Math.min(28, Math.max(17, LS.get('dd_fs', 20) + d)); LS.set('dd_fs', v); document.documentElement.style.setProperty('--fs', v + 'px'); growAll() };
  return el('div', { cls: 'row' }, btn('По-дребни букви', 'c', () => z(-2)), btn('По-едри букви', 'c', () => z(2)));
}
function openP(id, look) { P = LS.get('dd_' + id); history.replaceState(history.state, '', P.key ? '#' + P.key : BASE); build(); if (!P.name) return hello(); if (look) { lastQ = null; view(0); return sync() } sections(); sync().then(() => { if (P?.id === id && M.dataset.s === 'list') sections() }) }
function group(name, o, f) {
  const bs = o.map(([v, t], k) => role(btn(t, 'op', () => { bs.forEach((x, j) => x.setAttribute('aria-checked', j === k)); f(v) }), 'radio'));
  return [el('div', { cls: 'lb' }, name), el('div', { role: 'radiogroup', 'aria-label': name }, bs)];
}
/* Първо само името, после годината и полът. */
function ask(old = '') {
  const nm = el('input', { type: 'text', id: 'nm', autocomplete: 'off', 'aria-labelledby': 'hi', value: old }), err = el('p', { role: 'alert', cls: 'err' });
  const f = () => nm.value.trim() ? dupe(nm.value.trim()) : (err.textContent = 'Напиши името си.'); nm.addEventListener('keydown', e => e.key === 'Enter' && f());
  return [el('h1', { id: 'hi' }, 'Как се казваш?'), nm, err, btn('Създай профил и мини към анкетата', 'p full', f)];
}
/* Същото име на този телефон: питаме дали не е същият човек, за да не се правят профили „Ева“ и „Ева 2“. */
const norm = t => t.toLowerCase().replace(/[\d\s.,-]+/g, ' ').trim();
function dupe(name) {
  const d = LS.get('dd_people', []).map(id => LS.get('dd_' + id)).find(d => d?.name && norm(d.name) === norm(name));
  if (!d) return start(name);
  const x = count0(d);
  bars(false); show(el('h1', {}, `На този телефон вече има профил „${d.name}“`),
    el('p', {}, x ? `В него има ${x} ${x === 1 ? 'отговор' : 'отговора'}.` : 'В него още няма отговори.'),
    el('p', {}, 'Ако това си ти, продължи в него. Така всичките ти отговори остават на едно място.'),
    btn('Това съм аз. Продължи в моя профил', 'p full', () => openP(d.id)),
    btn('Аз съм друг човек със същото име', 'full c', () => start(name)), btn('Назад', 'full c', () => hello(name)));
}
const hello = old => { bars(false); show(ask(old), btn('Назад', 'full c', home)) };
function start(name) {
  bars(false);
  let sex = null; const now = new Date().getFullYear();
  const yr = el('input', { type: 'number', id: 'yr', inputmode: 'numeric', placeholder: 'например 1952' });
  const err = el('p', { role: 'alert', cls: 'err' }), bad = t => { err.textContent = t };
  show(
    el('h1', {}, `Приятно ми е, ${name}!`), el('p', {}, 'Още две неща и започваме.'),
    el('label', { for: 'yr' }, 'През коя година си роден или родена?'), yr,
    group('Аз съм:', [['f', 'Жена'], ['m', 'Мъж']], v => sex = v), err,
    btn('Към анкетата', 'p full', async e => {
      const b = e.currentTarget, y = +yr.value;
      if (!(y >= 1900 && y <= now)) return bad('Напиши годината с четири цифри, например 1952.');
      if (now - y < 18) return bad('Анкетата е само за хора, навършили 18 години.');
      if (!sex) return bad('Избери жена или мъж.');
      if (!P) { // нов човек: ключът се прави тук, а за собственика се заключва с неговия публичен ключ
        b.disabled = true; err.textContent = '';
        try {
          const key = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''), K = await kit(key);
          const pub = await crypto.subtle.importKey('spki', un64(OWNER), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
          await api(K, 'new', { box: b64(new Uint8Array(await crypto.subtle.encrypt('RSA-OAEP', pub, enc.encode(key)))) });
          P = { id: K.id, key, a: {}, c: {}, out: [], last: 0 }; LS.set('dd_people', [...LS.get('dd_people', []), K.id]);
        } catch (x) { b.disabled = false; return bad(x.status === 429 ? 'Днес вече са създадени много профили. Опитай утре.' : 'Няма връзка. Провери интернета и опитай пак.') }
      }
      P.name = name; P.year = y; P.sex = sex; P.out.push({ uid: rid(), q: '_me', name: P.name, year: y, sex, at: new Date().toISOString() });
      save(); build(); history.replaceState(history.state, '', '#' + P.key); navigator.storage?.persist?.(); sync(); intro(0);
    }),
    btn('Назад', 'full c', () => hello(name)));
}

/* Бутонът „Линк“ горе: отваря се върху страницата, без да губиш въпроса. Личният линк е „паролата“, затова поканата е отделно. */
$('#link').onclick = () => {
  const d = $('#dl'), part = (h, t, u, msg) => el('div', { cls: 'card' }, el('h2', {}, h), el('p', {}, t), copyBtn(u),
    btn(navigator.share ? 'Сподели' : 'Прати по Вайбър', 'full c', () => navigator.share ? navigator.share({ text: msg + u }).catch(() => { }) : location.href = 'viber://forward?text=' + encodeURIComponent(msg + u)));
  d.replaceChildren(part('Моят линк', 'С него се връщаш към твоите отговори от всеки телефон. Пази го само за себе си.', BASE + '#' + lk, 'Моят линк към анкетата, само за мен: '),
    part('Покани друг човек', 'С този линк всеки си прави свой профил.', BASE, 'Разкажи за себе си: '), btn('Затвори', 'full p', () => d.close()));
  stopAll(); d.showModal();
};
/* Иконката „i“ до „Линк“: обяснява какво е личният линк. */
$('#li').onclick = () => {
  const d = $('#dl');
  d.replaceChildren(el('div', { cls: 'card' }, el('h2', {}, 'Какво е „Линк“?'),
    el('p', {}, 'Всеки има свой личен линк. Той е като ключ към твоите отговори.'),
    el('p', {}, 'С него се връщаш към отговорите си от друг телефон, от компютъра или от друг браузър. Така не се прави нов профил и нищо не се губи.'),
    el('p', {}, el('b', {}, 'Не го пращай на други. '), 'Който има линка, вижда и може да променя отговорите ти.'),
    el('p', {}, 'В „Линк“ можеш да го копираш или да си го пратиш, например на себе си във Вайбър. Там има и отделен линк за покана, с който друг човек си прави свой профил.')),
    btn('Отвори „Линк“', 'full p', () => { d.close(); $('#link').click() }), btn('Затвори', 'full c', () => d.close()));
  stopAll(); d.showModal();
};
$('#dl').addEventListener('click', e => e.target === e.currentTarget && e.target.close());

/* --- всички въпроси --- */
const label = (q, a) => q.t === 'scale' ? (a.v != null ? SCALE[a.v] : '') : Array.isArray(a.v) ? a.v.map(x => tx(q.o[x])).join(', ') : a.v != null ? tx(q.o[a.v]) : '';
/* Въпросът е сменен, а човекът е отговорил на стария: показваме стария отговор, за да не започва от нищо. Старият остава в паметта. */
const was = q => {
  const r = Object.entries(RETIRED).find(([o, x]) => x.by === q.id && has(A(o))); if (!r) return null;
  const [o, x] = r, a = A(o), v = Array.isArray(a.v) ? a.v.map(j => tx(x.o?.[j] ?? '')).join(', ') : a.v != null ? tx(x.o?.[a.v] ?? '') : '';
  return el('div', { cls: 'note' }, `Този въпрос е обновен. Преди на „${tx(x.q)}“ отговори: ${[v, a.t, a.voice ? 'гласов запис' : ''].filter(Boolean).join('. ')}. Този отговор се пази.`);
};
const brief = q => { const a = A(q.id); return [label(q, a), a.t, a.voice ? 'Има гласов запис' : ''].filter(Boolean).join('. ') };
/* Разговор с двойник: въпросът тръгва като запис „_ask“, отговорът идва по-късно като „_reply“ (пише го Claude от профила на човека, пращат се от програмата). */
function chat(wid, again) {
  const t = (P.twins || []).find(x => x.wid === wid); if (!t) return sections();
  bars(false); const mine = Object.values(P.asks || {}).filter(e => e.wid === wid).sort((a, b) => a.at < b.at ? -1 : 1);
  const ta = el('textarea', { id: 'cq', 'aria-label': 'Твоят въпрос', placeholder: `Напиши въпрос до двойника на ${t.who}` }), err = el('p', { role: 'alert', cls: 'err' });
  show(el('h1', {}, `Двойникът на ${t.who}`),
    el('div', { cls: 'note' }, `Това е програма, не истинският човек. Отговаря само от истинските отговори на ${t.who}. Отговорът не идва веднага: появява се тук по-късно. После ${t.who} вижда въпроса и отговора и казва дали е вярно.`),
    mine.map(e => el('div', { cls: 'card' }, el('p', { cls: 'pre' }, el('b', {}, 'Ти: '), e.text),
      P.reps?.[e.id] ? el('p', { cls: 'pre' }, el('b', {}, `Двойникът на ${t.who}: `), P.reps[e.id]) : el('p', { cls: 'mut' }, 'Чака отговор.'))),
    el('label', { for: 'cq' }, 'Нов въпрос'), ta, err,
    btn('Изпрати въпроса', 'p full', () => {
      const text = ta.value.trim(); if (!text) return err.textContent = 'Напиши въпрос.';
      const e = { uid: rid(), q: '_ask', id: rid().slice(0, 12), wid, who: t.who, text, at: new Date().toISOString() };
      (P.asks ??= {})[e.id] = e; P.out.push(e); save(); sync(); chat(wid, true);
    }),
    btn('Към въпросите', 'full c', () => sections()));
  if (!again) sync().then(() => { if (P && M.querySelector('#cq') && !$('#cq').value) chat(wid, true) }); // веднъж, за да дойдат новите отговори
}
function twinNote() { // бутонът за „Познава ли те двойникът?“, докато има неоценени отговори
  const t = Q.filter(q => q.tw), n = t.filter(q => !filled(q)).length; if (!n) return null;
  return el('div', { cls: 'note' }, el('b', {}, 'Познава ли те двойникът? '), `Той е отговорил на ${qn(t.length)} вместо теб. Кажи вярно ли е.`, btn(`Оцени отговорите (${n})`, 'p full', () => go(Q.indexOf(t.find(q => !filled(q))))));
}
function sections(msg) {
  stopAll(); bars(false); build();
  const pos = P.pos || 0, ahead = Q.findIndex((q, k) => k >= pos && !filled(q)), empty = Q.filter(q => !filled(q)).length, done = count();
  const pend = Q.filter(q => dirty(q) && needs(q)); Q.filter(q => dirty(q) && !needs(q)).forEach(q => commit(q));
  show(
    typeof msg === 'string' && el('div', { cls: 'note' }, msg),
    el('h1', {}, P.name), el('div', { cls: 'bar' }, el('i', { style: `width:${pct()}%` })), el('p', {}, `Отговорени ${done} от ${Q.length}. ${empty ? left(0) + '.' : ''}`), sv(),
    !P.key && el('div', { cls: 'note' }, el('b', {}, 'Този профил е от първата проба. '), 'Той е само на този телефон и отговорите му не стигат до базата. Ако вече имаш профил с личен линк, този можеш да го изтриеш.',
      btn('Изтрий този профил от телефона', 'full c', () => { if (confirm(`Да изтрия ли профила „${P.name}“ само от този телефон? Профилите в базата остават.`)) { drop(P.id); P = null; home() } })),
    pend.map(q => el('div', { cls: 'note' }, 'Започна да променяш един отговор. ', btn('Довърши промяната', 'full c', () => reason(q, sections)))),
    twinNote(), P.twins?.length && el('div', { cls: 'card' }, el('h2', {}, 'Говори с двойници'), P.twins.map(t => btn(`Двойникът на ${t.who}`, 'full c', () => chat(t.wid)))),
    !done ? btn('Започни', 'p full', () => go(0))
      : ahead >= 0 ? btn(`Продължи оттам, докъдето стигна (раздел ${Q[ahead].n + 1}, въпрос ${Q[ahead].j + 1})`, 'p full', () => go(ahead)) : null,
    done && empty > 0 && btn(`Отговори на въпросите без отговор (${empty})`, ahead >= 0 ? 'full c' : 'p full', gaps),
    done && btn('Прегледай отговорите си от началото', 'full c', () => view(0)),
    el('h2', {}, 'Всички въпроси'),
    el('p', { cls: 'mut' }, 'Натисни раздел, за да го отвориш. После натисни въпрос, за да отговориш или да поправиш отговора. Въпросите без отговор не пречат.'),
    S.map((s, n) => {
      const qs = Q.filter(q => q.n === n), d = qs.filter(filled).length;
      return el('details', { cls: 'card', id: 'sec' + n, ...(n === openN && { open: '' }) },
        el('summary', {}, el('span', {}, `${n + 1}. ${s.n}`), el('span', { cls: 'sm ' + (d === qs.length ? 'ok' : 'mut') }, d === qs.length ? '✓ готово' : `${qs.length - d} без отговор`)),
        qs.map(q => el('button', { cls: 'qi' + (filled(q) ? '' : ' no'), id: 'q_' + q.id, on: { click: () => view(Q.indexOf(q)) } },
          `${filled(q) ? '✓ ' : ''}${q.j + 1}. ${tx(q.q)}`, el('span', { cls: 'a' }, filled(q) ? 'Твоят отговор: ' + brief(q) : 'Без отговор. Натисни, за да отговориш.'))));
    }),
    el('div', { cls: 'note' }, tx('Можеш да поправиш всеки отговор, когато поискаш, дори ако преди не си {казал|казала} истината. Старият отговор се пази, а ти можеш да напишеш защо го поправяш.')),
    size(), btn('Начало', 'full', home),
    btn('Промени името', 'full c', () => {
      const n = prompt('Как да пише името?', P.name)?.trim(); if (!n || n === P.name) return;
      P.name = n; P.out.push({ uid: rid(), q: '_me', name: n, year: P.year, sex: P.sex, at: new Date().toISOString() }); save(); sync(); sections(`Името е сменено на „${n}“.`);
    }),
    P.key && btn('Махни профила само от този телефон', 'full c', () => {
      if (!confirm(`Да махна ли „${P.name}“ от този телефон? В базата остава. Ще можеш да го отвориш пак само с личния линк, затова първо го копирай от „Линк“.`)) return;
      const p = P; P = null; drop(p.id); history.replaceState(null, '', location.pathname); home(`„${p.name}“ е махнат от този телефон. В базата си стои.`);
    }),
    btn('Изтрий профила и отговорите от базата', 'full del', async () => {
      if (!confirm('Да изтрия ли всичките ти отговори от базата и от този телефон? Това не може да се отмени.')) return;
      const p = P; await busy; try { await api(await kit(p.key), 'wipe') } catch (e) { if (e.status !== 404) return alert('Няма връзка. Нищо не е изтрито. Опитай пак.') }
      for (const a of Object.values(p.a)) if (a.voice) await vox('del', p.id + a.voice).catch(() => { });
      P = null; drop(p.id); history.replaceState(null, '', location.pathname); home('Всичко е изтрито от базата и от този телефон.');
    }));
  M.dataset.s = 'list'; mode = 'seq';
  ret = null; const back = lastQ && document.getElementById('q_' + lastQ); lastQ = null; if (back) back.scrollIntoView({ block: 'center' });
}
/* Режим „без отговор“: „Напред“ води само до следващия въпрос без отговор. */
function gaps() { seen.clear(); const k = Q.findIndex(q => !filled(q)); k < 0 ? sections() : go(k, 'gaps') }
function nextGap() {
  seen.add(Q[i].id); const ok = (q, k) => !filled(q) && !seen.has(q.id) && k !== i;
  let k = Q.findIndex((q, j) => j > i && ok(q, j)); if (k < 0) k = Q.findIndex(ok);
  k < 0 ? sections(Q.some(q => !filled(q)) ? 'Мина през всички въпроси без отговор. Тези, които пропусна, са в списъка отдолу.' : 'Отговори на всички въпроси. Благодаря!') : go(k, 'gaps');
}
function intro(n) {
  bars(false);
  const s = S[n], f = Q.findIndex(q => q.n === n), l = f + s.q.length - 1;
  show(
    el('p', { cls: 'mut' }, `Раздел ${n + 1} от ${S.length}`), el('h1', {}, s.n), el('p', {}, tx(s.why)),
    el('p', { cls: 'mut' }, `${qn(s.q.length)}, ${span(sum(s.q))}.`),
    n > 0 && el('div', { cls: 'note' }, 'Ако ти идва в повече, спри тук. Всичко е запазено и ще продължиш точно оттук.'),
    n === 0 && el('div', { cls: 'note' }, tx('Можеш да поправиш всеки отговор, когато поискаш, дори ако преди не си {казал|казала} истината. Старият отговор се пази, а ти можеш да напишеш защо го поправяш.')),
    btn(n ? 'Продължавам' : 'Започвам', 'p full', () => go(f)),
    btn(n ? 'Спирам за днес' : 'Виж всички раздели', 'full c', sections));
}

/* --- един въпрос --- */
function go(k, m = 'seq') {
  i = k; mode = m; lastQ = m === 'one' ? Q[k].id : null; const q = Q[k], a = { ...A(q.id) }; bars(true); if (m === 'seq') P.pos = k; save(); // мястото „докъдето стигна“ се мести само при поред
  const put = () => { P.a[q.id] = { ...a, at: new Date().toISOString() }; if (!has(a)) delete P.a[q.id]; save(); head() };
  const kids = [el('h2', { id: 'qt' }, tx(q.q)), q.h && el('p', { cls: 'mut' }, tx(q.h)), was(q), guess(q), say(q)];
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
  if (q.t === 'voice') kids.push(recorder(q, a, put), ...text(q, a, put, 'Или го напиши:'));
  else if (!o || q.why || q.other) kids.push(...text(q, a, put, o ? (q.tw ? tx('Как би {казал|казала} ти? Ако е вярно, не пиши нищо.') : q.other ? 'Друг човек (по желание)' : 'Защо? (по желание)') : null));
  show(kids); head();
}
function head() {
  const q = Q[i];
  $('#hs').textContent = `${q.n + 1}. ${q.s.n}`; $('#hl').textContent = `Въпрос ${q.j + 1} от ${q.s.q.length}. ${left(i)}`;
  $('#bar').firstChild.style.width = pct() + '%'; $('#bar').setAttribute('aria-valuenow', pct());
  const e = Q.filter(q => !filled(q)).length;
  if (mode === 'view') { $('#back').textContent = '← Назад'; $('#next').textContent = i + 1 < Q.length ? 'Напред →' : 'Към списъка'; $('#hl').textContent = `Въпрос ${q.j + 1} от ${q.s.q.length}. Преглед.` }
  else if (mode === 'one') { $('#back').textContent = ret != null ? '← Обратно' : '← Към списъка'; $('#next').textContent = 'Готово' }
  else if (mode === 'gaps') { $('#back').textContent = '← Към списъка'; $('#next').textContent = filled(q) ? 'Следващ без отговор' : 'Пропусни и този'; $('#hl').textContent = `Въпросите без отговор: остават ${e}.` }
  else { $('#back').textContent = '← Назад'; $('#next').textContent = filled(q) ? 'Напред →' : 'Пропусни →' }
}
let mode = 'seq', openN = -1, lastQ = null, ret = null; const seen = new Set();
const toList = () => { openN = Q[i]?.n ?? -1; lastQ = Q[i]?.id; sections() };
const back = () => mode === 'seq' && i ? go(i - 1) : mode === 'view' ? (i ? view(i - 1) : toList()) : mode === 'one' && ret != null ? view(ret) : toList();
/* Преглед: въпросът и отговорът само за четене, с бутон „Промени“. Така може да се цъка от началото до края. */
function view(k) {
  i = k; mode = 'view'; ret = null; const q = Q[k], a = A(q.id); bars(true); openN = q.n; lastQ = q.id;
  const ans = !has(a) ? el('p', { cls: 'mut' }, 'Още нямаш отговор на този въпрос.') : [
    label(q, a) && el('p', {}, el('b', {}, q.o || q.t === 'scale' ? 'Избра: ' : ''), label(q, a)),
    a.t && el('p', { cls: 'pre' }, el('b', {}, q.o || q.t === 'scale' ? 'Защо: ' : ''), a.t),
    a.voice && el('p', { cls: 'mut' }, 'Има гласов запис. Чуваш го, като натиснеш „Промени“.')];
  show(el('h2', { id: 'qt' }, tx(q.q)), q.h && el('p', { cls: 'mut' }, tx(q.h)), was(q), guess(q), say(q),
    el('div', { cls: 'card ans' }, el('div', { cls: 'sm mut' }, 'Твоят отговор'), ans),
    btn(has(a) ? 'Промени отговора' : 'Отговори сега', 'p full', () => { go(k, 'one'); ret = k; head() }));
  head();
}
function after(k) {
  if (k + 1 >= Q.length) return finish();
  Q[k + 1].n !== Q[k].n ? intro(Q[k + 1].n) : go(k + 1);
}
$('#next').onclick = () => leave(() => mode === 'view' ? (i + 1 < Q.length ? view(i + 1) : sections('Прегледа всички въпроси.')) : mode === 'one' ? (ret != null ? view(ret) : toList()) : mode === 'gaps' ? nextGap() : after(i));
$('#back').onclick = () => leave(back);
$('#menu').onclick = () => leave(toList);
$('#hm').onclick = () => leave(() => { P = null; history.replaceState(null, '', location.pathname); home() });
function finish() {
  bars(false); const n = Q.length - count(); P.pos = 0; save();
  show(el('h1', {}, 'Готово, благодаря!'), el('p', {}, 'Всичко се пази само. Не е нужно да изпращаш нищо.'), sv(), n > 0 && el('p', {}, `Без отговор останаха ${n}. Това не пречи, но можеш да се върнеш към тях сега или друг ден.`), el('p', {}, tx('Ако след време промениш мнението си или искаш да поправиш нещо, отвори същия линк и смени отговора. Старият се пази, а ти можеш да напишеш защо го поправяш.')),
    n > 0 && btn(`Отговори на въпросите без отговор (${n})`, 'p full', gaps), btn('Прегледай отговорите си от началото', n > 0 ? 'full c' : 'p full', () => view(0)), btn('Всички въпроси по раздели', 'full c', sections));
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
/* Полето е винаги колкото целия текст: никакво превъртане вътре в него. */
function grow(t) { if (!t?.isConnected) return; const y = scrollY; t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; scrollTo(0, y) }
const growAll = () => document.querySelectorAll('textarea').forEach(grow);
addEventListener('resize', growAll);
/* По-точният говор към текст: записът се пази в телефона, докато не се върне текстът, за да не се загуби казаното. */
const ELEVEN = false; // true = говорът отива при ElevenLabs (функцията stt и ключ в Supabase). Изключено по желание на собственика, 14.12.2026
const boxes = {}; let sttOk = false, hearing = null;
const stt = o => fetch(SB.url + '/functions/v1/stt', { cache: 'no-store', ...o, headers: { apikey: SB.key, ...o?.headers } });
if (ELEVEN) stt().then(r => r.ok && r.json()).then(d => { sttOk = !!d?.ok; hearAll() }).catch(() => { });
async function tapeRec(alive, done) {
  const s = await navigator.mediaDevices.getUserMedia({ audio: true }), off = () => s.getTracks().forEach(t => t.stop()); if (!alive()) return off(), null;
  const mt = ['audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported?.(t)), r = new MediaRecorder(s, { audioBitsPerSecond: 48000, ...(mt && { mimeType: mt }) }), c = [];
  const lock = await navigator.wakeLock?.request('screen').catch(() => null), end = () => r.state !== 'inactive' && r.stop();
  r.ondataavailable = e => c.push(e.data); r.onstop = () => { off(); lock?.release(); const f = new Blob(c, { type: r.mimeType }); done(f.size > 500 ? f : null) };
  r.start(1000); setTimeout(end, 15 * 6e4); return end;
}
async function hear(id, q, f, rep) {
  const v = rid(); try { await vox('put', 'stt' + v, f) } catch { const b = boxes[q]; if (b) b.live.textContent = 'Записът не се запази. Паметта на телефона може да е пълна.'; return }
  LS.set('dd_stt', [...LS.get('dd_stt', []), { id, q, v, rep }]); if (hearing) await hearing; return hearAll();
}
const hearAll = () => hearing ??= (async () => {
  for (const j of LS.get('dd_stt', [])) {
    const b = boxes[j.q], open = b?.ta.isConnected && P?.id === j.id, tell = t => { if (open) b.live.textContent = t }, drop1 = async () => { LS.set('dd_stt', LS.get('dd_stt', []).filter(x => x.v !== j.v)); await vox('del', 'stt' + j.v).catch(() => { }) };
    const d = LS.get('dd_' + j.id), f = d && await vox('get', 'stt' + j.v).catch(() => null); if (!f) { await drop1(); continue }
    let t; try {
      const K = await kit(d.key), r = await stt({ method: 'POST', headers: { 'Content-Type': f.type || 'audio/webm', 'x-p': K.id, 'x-k': K.auth }, body: f });
      if (r.ok) t = (await r.json()).text; else if ([413, 422, 403, 404].includes(r.status)) { tell('Този запис не стана на текст. Опитай пак.'); await drop1(); continue }
      else { if (r.status === 503) sttOk = false; tell(r.status === 429 ? 'За днес има много записи. Този ще стане на текст утре. Можеш да пишеш.' : 'Записано е. Ще стане на текст по-късно. Можеш да продължиш.'); continue }
    } catch { tell('Записано е. Ще стане на текст, щом има интернет. Можеш да продължиш.'); break }
    await drop1(); if (!t) { tell('Не чух думи. Опитай пак.'); continue }
    const now = boxes[j.q]; if (now?.ta.isConnected && P?.id === j.id) { now.add(t, j.rep); continue }
    // човекът вече е на друг въпрос: текстът отива при своя
    const me = P?.id === j.id ? P : LS.get('dd_' + j.id), a = { ...(me?.a[j.q] || {}) }; if (!me || j.q[0] === '_') continue;
    const old = j.rep && a.mic && !a.fix ? '' : (a.t || '').trimEnd(); a.t = (old ? old + ' ' : '') + t; a.mic = 1; a.at = new Date().toISOString(); me.a[j.q] = a;
    if (me === P) { save(); const x = Q.find(x => x.id === j.q); if (x && !needs(x)) commit(x) } else { me.at = a.at; LS.set('dd_' + j.id, me) }
  }
})().finally(() => hearing = null);
addEventListener('online', () => hearAll()); setInterval(() => LS.get('dd_stt', []).length && hearAll(), 6e4);
/* Знаци при гласовото писане: браузърът не слага точки и запетаи на български, затова ги слагаме тук.
   Паузата затваря изречението (точка или въпросителен). Ако следващото започва с „и“, „но“, „защото“…, двете се сливат.
   Казаното „запетая“, „точка“, „въпросителен знак“, „нов ред“ и т.н. става знак. */
const W = s => '(?<!\\p{L})(?:' + s + ')(?!\\p{L})';
const SAID = [['нов(?:\\s+ред|\\s+абзац)', '\n'], ['точка\\s+и\\s+запетая', ';'], ['въпросителен(?:\\s+знак)?', '?'], ['удивителен(?:\\s+знак)?', '!'], ['многоточие', '…'], ['двоеточие', ':'],
  ['запетая|запетайка', ','], ['тире', ' –'], ['(?:отвори|отварям)\\s+кавички', ' „'], ['(?:затвори|затварям)\\s+кавички', '“'], ['(?<!\\p{L}(?:на|ната)\\s)точка', '.']].map(([s, m]) => [new RegExp('\\s*' + W(s) + '\\s*', 'giu'), m]);
const COMMA = new Set('но а ала обаче защото понеже че който която което които чийто чиято чието чиито където откъдето накъдето когато докато ако макар въпреки освен така след преди без вместо щом сякаш'.split(' '));
const TWO = new Set(['въпреки че', 'освен че', 'така че', 'след като', 'преди да', 'без да', 'вместо да']), ONE = new Set(['въпреки', 'освен', 'така', 'след', 'преди', 'без', 'вместо']);
const JOIN = new Set([...COMMA, 'и', 'или', 'нито', 'та', 'като', 'за']), PREP = new Set('за на в във с със от до при по към през у чрез пред над под между'.split(' '));
const ASK = new Set('какво кой коя кое кои кого кому как защо кога къде колко накъде откъде докога дали нали чий чия чие чии каква какъв какви'.split(' '));
const low = s => (s.match(/\p{L}+/u) || [''])[0].toLowerCase();
function commas(p) {
  const w = p.split(' ');
  for (let i = 1; i < w.length; i++) {
    const x = low(w[i]), two = x + ' ' + low(w[i + 1] || '');
    if (!COMMA.has(x) || (ONE.has(x) && !TWO.has(two)) || (x === 'че' && ONE.has(low(w[i - 1])))) continue;
    const j = PREP.has(low(w[i - 1])) && i > 1 ? i - 1 : i;
    if (!/[,.;:!?…–„\n]$/.test(w[j - 1]) && !/^[–„]/.test(w[j])) w[j - 1] += ',';
  }
  return w.join(' ');
}
const mark = t => { const s = t.split(/[.!?…\n]/).pop().trim().split(/\s+/).map(low); return ASK.has(s[0]) || s.includes('ли') || s.at(-1) === 'нали' ? '?' : '.' };
function dictate(base, said, auto) { // връща { t: целият текст, auto: последният знак е сложен от нас }
  let p = said.trim(); for (const [re, m] of SAID) p = p.replace(re, m);
  p = p.replace(/\s+([,.;:!?…“])/g, '$1').replace(/([,.;:!?…])(?=\p{L})/gu, '$1 ').replace(/„\s+/g, '„').replace(/ *\n */g, '\n').replace(/^[ ,]+|[ ]+$/g, '');
  if (!p.trim()) return { t: p.includes('\n') && base ? base + '\n' : base, auto: false };
  p = commas(p);
  if (auto && /[.?]$/.test(base) && JOIN.has(low(p)) && !/^[\p{Lu}]/u.test(said.trim())) base = base.slice(0, -1) + (COMMA.has(low(p)) && !/^за /i.test(p) ? ',' : '');
  if (!base || /[.!?…]$|\n$/.test(base)) p = p[0].toUpperCase() + p.slice(1);
  p = p.replace(/([.!?…] +|\n)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
  let t = base ? base + (base.endsWith('\n') ? '' : ' ') + p : p, end = false;
  t = t.replace(/([\p{L}\d“])\n/gu, (_, c, k) => c + mark(t.slice(0, k + 1)) + '\n'); // „нов ред“ затваря изречението
  if (!/[,.;:!?…–„\n]$/.test(t)) { t += mark(t); end = true }
  return { t, auto: end };
}
function text(q, a, put, lab) {
  const HINT = 'Пиши тук или натисни бутона отдолу и говори';
  const ta = el('textarea', { id: 'ta', cls: q.t === 'long' ? '' : 's', 'aria-labelledby': lab ? 'tl' : 'qt', placeholder: HINT, val: a.t || '' }), live = el('div', { cls: 'live', role: 'status' });
  let on = false, r = null, fails = 0, autoAt = null;
  ta.addEventListener('input', () => { a.t = ta.value; if (a.mic) a.fix = 1; grow(ta); put(); if (on) stop() });
  boxes[q.id] = { ta, live, add: (t, rep) => { // идва готов текст от говора
    const old = rep && a.mic && !a.fix ? '' : ta.value.trimEnd(); ta.value = a.t = (old ? old + ' ' : '') + t; a.mic = 1; grow(ta); put(); live.textContent = 'Прочети го и поправи, ако има грешка.' } };
  let tape = null;
  const mic = btn('Говори, аз ще пиша', 'mic', async () => {
    if (on) return stop(); if (tape === 1) return; if (tape) return tape();
    if (!sttOk || !window.MediaRecorder || !navigator.mediaDevices) return begin();
    TTS?.cancel(); stopRec?.(); tape = 1; const me = P, t0 = Date.now(); let tick;
    const face = r => { mic.textContent = r ? 'Готово, казах всичко' : 'Говори, аз ще пиша'; mic.classList.toggle('on', r) };
    try {
      tape = await tapeRec(() => mic.isConnected, f => { // спря: звукът първо се пази, после се праща
        clearInterval(tick); stopMic = null; tape = null; face(false); if (!f) { live.textContent = 'Не чух нищо. Опитай пак.'; return }
        live.textContent = 'Пиша това, което каза…'; hear(me.id, q.id, f);
      });
      if (!tape) return; stopMic = tape; face(true); const say = () => { const s = Math.floor((Date.now() - t0) / 1000); live.textContent = `Слушам те… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Текстът излиза, след като спреш.` }; say(); tick = setInterval(say, 1000);
    } catch { tape = null; live.textContent = MICOFF }
  });
  function stop(m) {
    if (!on) return; on = false; stopMic = null; r.commit(); try { r.stop() } catch { }
    mic.textContent = 'Говори, аз ще пиша'; mic.classList.remove('on'); ta.classList.remove('rec'); ta.placeholder = HINT; live.removeAttribute('aria-live'); live.textContent = m || (ta.value ? 'Прочети го и поправи, ако има грешка.' : '');
  }
  function begin() {
    if (!SR) { live.textContent = 'Този браузър не пише сам по глас. ' + KB; ta.focus(); return }
    TTS?.cancel(); stopRec?.(); on = true; fails = 0; stopMic = stop; mic.textContent = 'Готово, казах всичко'; mic.classList.add('on');
    ta.classList.add('rec'); ta.placeholder = 'Говори. Текстът ще се появи тук…'; ta.scrollIntoView({ block: 'nearest' });
    live.setAttribute('aria-live', 'off'); live.textContent = 'Слушам те… Точките и запетаите се слагат сами. Можеш да кажеш и „нов ред“.'; listen();
  }
  function listen() { // кратки сесии една след друга: непрекъснатият режим в Chrome за Android повтаря думи
    const me = P, s = r = new SR(), base = ta.value.replace(/[ \t]+$/, ''), auto = autoAt !== null && autoAt === base; let mine = ta.value, last = '';
    s.lang = 'bg-BG'; s.interimResults = true; s.continuous = false;
    const free = () => P === me && (me.a[q.id]?.t || '') === mine; // никой не е пипал текста междувременно
    const show = t => { ta.value = t; grow(ta); mic.scrollIntoView({ block: 'nearest' }) };
    const write = f => {
      if (!f || !free()) return; const d = dictate(base, f, auto); if (d.t === mine) return;
      show(mine = d.t); autoAt = d.auto ? mine : null;
      a.t = mine; a.mic = 1; me.a[q.id] = { ...a, at: new Date().toISOString() }; save(); if (!$('#ft').hidden && Q[i]?.id === q.id) head();
    };
    s.commit = () => write(last);
    s.onresult = e => {
      let t = '', fin = false;
      for (const x of e.results) { const p = x[0].transcript.trim(); t = p.startsWith(t) ? p : t + ' ' + p; fin = fin || x.isFinal }
      last = t.trim(); if (last) fails = 0; if (fin) write(last); else if (last && on && r === s && free()) show(dictate(base, last, auto).t); // думите излизат направо в полето, докато говориш
    };
    s.onerror = e => { if (r === s && e.error !== 'no-speech' && e.error !== 'aborted') stop(MICERR[e.error] || 'Микрофонът не тръгна. ' + KB) };
    s.onend = () => {
      write(last); if (!on || r !== s) return;
      if (!last && ++fails > 3) return stop('Не чух нищо. Натисни пак, когато искаш да говориш.');
      setTimeout(() => on && r === s && listen(), 150);
    };
    try { s.start() } catch { stop('Микрофонът не тръгна. ' + KB) }
  }
  return [lab && el('label', { id: 'tl', for: 'ta' }, lab), ta, el('button', { cls: 'full c kb', on: { mousedown: e => e.preventDefault(), click: () => ta.blur() } }, 'Готово с писането'), mic, live];
}

/* --- запис на самия глас --- */
function recorder(q, a, put) {
  const me = P, au = el('audio', { controls: true, hidden: true }), st = el('p', { role: 'status', cls: 'mut' }); let mr = null, busy = false;
  const play = f => { au.src = URL.createObjectURL(f); au.hidden = false };
  const free = s => s?.getTracks().forEach(t => t.stop());
  const b = btn(a.voice ? 'Запиши наново' : 'Запиши гласа ми', 'mic', async () => {
    if (mr) return mr.stop(); if (busy) return;
    if (!window.MediaRecorder || !navigator.mediaDevices) { st.textContent = 'Този телефон не може да записва тук. Изпрати гласово съобщение направо във Вайбър.'; return }
    stopMic?.(); if (a.voice && !confirm('Вече има запис. Новият ще го замени. Да започна ли?')) return;
    busy = true; let s, rec; const c = [];
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); const mt = ['audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)); rec = new MediaRecorder(s, { audioBitsPerSecond: 64000, ...(mt && { mimeType: mt }) }) }
    catch { free(s); st.textContent = MICOFF; return } finally { busy = false }
    if (!b.isConnected) return free(s);
    mr = rec; const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    rec.ondataavailable = e => c.push(e.data);
    rec.onstop = async () => {
      free(s); lock?.release(); mr = null; stopRec = null; b.textContent = a.voice ? 'Запиши наново' : 'Запиши гласа ми'; b.classList.remove('on');
      const f = new Blob(c, { type: rec.mimeType }); if (!f.size) { st.textContent = 'Не се чу нищо. Опитай пак.'; return }
      try {
        const id = rid(); await vox('put', me.id + id, f); a.voice = id; a.mime = f.type; delete a.parts; const x = { ...a, at: new Date().toISOString() };
        if (P === me) put(); else { const d = LS.get('dd_' + me.id); if (d) { d.a[q.id] = x; d.at = x.at; LS.set('dd_' + me.id, d) } }
        b.textContent = 'Запиши наново'; del.hidden = false; st.textContent = 'Записът е запазен. Чуй го.'; play(f); if (sttOk) { if (boxes[q.id]) boxes[q.id].live.textContent = 'Пиша това, което каза…'; hear(me.id, q.id, f, 1) }
      } catch { st.textContent = 'Записът не се запази. Паметта на телефона може да е пълна.' }
    };
    rec.start(1000); setTimeout(() => rec.state !== 'inactive' && rec.stop(), 15 * 6e4); stopRec = () => rec.state !== 'inactive' && rec.stop(); b.textContent = 'Спри записа'; b.classList.add('on'); st.textContent = 'Записвам…';
  });
  const pull = async id => { // записът може да е направен на друг телефон
    let f = await vox('get', me.id + id).catch(() => null);
    if (!f) { const K = await kit(me.key); let t = ''; for (let k = 0; k < (a.parts || 1); k++) t += await api(K, 'voice_get', { f: id, part: k }); f = new Blob([await unlock(K, id, un64(t))], { type: a.mime || 'audio/webm' }); await vox('put', me.id + id, f).catch(() => { }) }
    return f;
  };
  if (a.voice) pull(a.voice).then(play).catch(() => { st.textContent = 'Записът не може да се зареди сега.' });
  const del = btn('Изтрий записа', 'full c', async () => { if (!confirm('Да махна ли записа?')) return; delete a.voice; delete a.mime; au.hidden = del.hidden = true; b.textContent = 'Запиши гласа ми'; put(); st.textContent = 'Записът е изтрит.' });
  del.hidden = !a.voice; return el('div', {}, b, st, au, del);
}

document.documentElement.style.setProperty('--fs', LS.get('dd_fs', 20) + 'px'); TTS?.getVoices();
/* Профили от първата проба (14.12.2026, преди базата) нямат ключ и полетата c/out/last: досъздаваме ги, за да не спира кодът. */
LS.get('dd_people', []).forEach(id => { const d = LS.get('dd_' + id); if (d && (!d.c || !d.out)) LS.set('dd_' + id, { ...d, a: d.a || {}, c: d.c || JSON.parse(JSON.stringify(d.a || {})), out: d.out || [], last: d.last || 0 }) });
/* Ако нещо все пак се счупи, човекът вижда какво, вместо бутонът просто да не прави нищо. */
const oops = m => { if (document.getElementById('oops')) return; M.prepend(el('div', { cls: 'note', id: 'oops', role: 'alert' }, el('b', {}, 'Нещо се обърка. '), 'Презареди страницата. Ако пак не става, снимай екрана и го покажи. (' + String(m).slice(0, 160) + ')')) };
addEventListener('error', e => oops(e.message)); addEventListener('unhandledrejection', e => oops(e.reason?.message || e.reason));
enter();
/* Нов личен линк в същия раздел: зареждаме наново. Някои вградени браузъри (Вайбър) пускат hashchange и когато сами сменим адреса при отваряне на човек: тогава не презареждаме, иначе бутонът „Започни“ връща на началото. */
addEventListener('hashchange', () => { const k = location.hash.slice(1).replace(/^%23/, ''); if (!k ? atHome : k === P?.key) return; location.reload() });
/* Когато клавиатурата закрива долните бутони (iPhone), те се вдигат над нея. */
const vv = window.visualViewport, lift = () => { const d = vv.scale > 1.05 ? 0 : innerHeight - vv.height - vv.offsetTop; $('#ft').style.transform = d > 80 ? `translateY(${-d}px)` : '' };
if (vv) { vv.addEventListener('resize', lift); vv.addEventListener('scroll', lift) }
