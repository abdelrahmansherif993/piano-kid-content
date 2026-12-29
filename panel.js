const $ = q => document.querySelector(q), app = $('#app'), sheet = $('#sheet');
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const DEMO = document.documentElement.dataset.demo !== undefined;
const LANG = { ar: 'عربي', en: 'إنجليزي' };
const COLORS = ['#00796B', '#C77700', '#3F47B5', '#00838F', '#6A35C9', '#D84315', '#C2185B', '#4527A0', '#2E7D32'];
const KEYS = ['#D32F2F', '#C84A00', '#9A6700', '#2E7D32', '#00796B', '#1565C0', '#3F47B5', '#7B1FA2', '#C2185B'];
const S = { page: 'home', sec: 0, cat: 0, undo: [], draft: null, live: null, git: null };
const calm = matchMedia('(prefers-reduced-motion:reduce)');

/* Pictures and sounds */
const urls = new Map();
async function urlOf(path) {
  if (urls.has(path)) return urls.get(path);
  let url = './' + (path.startsWith('files/') ? path : 'base/' + path);
  if (path.startsWith('files/')) {
    const blob = await Store.get('files', path.slice(6));
    if (blob) url = URL.createObjectURL(blob);
  }
  urls.set(path, url);
  return url;
}
const anims = new Map();
async function show(el) {
  const path = el.dataset.pic;
  if (!path || el.dataset.shown === path) return;
  el.dataset.shown = path;
  const url = await urlOf(path);
  if (!path.endsWith('.json')) { el.replaceChildren(Object.assign(new Image(), { src: url, alt: '', draggable: false })); return; }
  try {
    const animationData = await (await fetch(url)).json();
    if (!el.isConnected || el.dataset.shown !== path) return;
    el.replaceChildren();
    const a = lottie.loadAnimation({ container: el, renderer: 'svg', loop: false, autoplay: false, animationData, rendererSettings: { preserveAspectRatio: 'xMidYMin slice' } });
    a.goToAndStop(0, true);
    anims.set(el, a);
  } catch { el.textContent = '؟'; }
}
const move = el => { const a = anims.get(el); if (a && !calm.matches) a.goToAndPlay(0, true); };
function paint() {
  for (const [el, a] of anims) if (!el.isConnected) { a.destroy(); anims.delete(el); }
  document.querySelectorAll('[data-pic]').forEach(show);
}
const player = new Audio();
async function play(path) {
  player.pause();
  if (!path) return;
  player.src = await urlOf(path);
  try { await player.play(); } catch (e) { if (e.name !== 'AbortError') toast('الصوت ما اشتغلش'); }
}
const pic = path => `<div class="pic" data-pic="${h(path || '')}"></div>`;

/* Draft */
let toastTimer;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000); }
const save = () => Store.put('kv', 'draft', { draft: S.draft, live: S.live }).catch(() => toast('المتصفح مش قادر يحفظ المسودة، انشر قبل ما تقفل'));
function change(f) {
  S.undo.push(JSON.stringify(S.draft));
  if (S.undo.length > 60) S.undo.shift();
  f(S.draft);
  save(); render();
}
const dirty = () => JSON.stringify({ ...S.draft, version: 0 }) !== JSON.stringify({ ...S.live, version: 0 });
async function keep({ blob, ext }) {
  if (blob.size > MAX_FILE) throw new Error('الملف أكبر من ٣ ميجا');
  const name = await fileName(blob, ext);
  await Store.put('files', name, blob);
  urls.delete('files/' + name);
  return 'files/' + name;
}
const newId = () => 'x' + Date.now().toString(36);
const section = () => S.draft.sections[S.sec], category = () => section()?.categories[S.cat];
const count = n => n.toLocaleString('ar-EG');

/* Pages */
function render() {
  const miss = silent(S.draft).length, d = dirty();
  const tabs = [['home', 'الأقسام'], ['missing', `ناقص تسجيل (${count(miss)})`], ...(S.git ? [['history', 'النسخ السابقة']] : [])];
  app.innerHTML = `<header><div><img src="logo.svg" alt=""><h1>لوحة تحكم Piano Kid<small>${d ? 'فيه تعديلات لسه ما اتنشرتش' : 'زي اللي عند الأطفال دلوقتي'}</small></h1>
<button data-do="undo" ${S.undo.length ? '' : 'disabled'}>تراجع</button><button data-do="preview">معاينة</button><button class="go" data-do="publish" ${d ? '' : 'disabled'}>نشر</button></div></header>
<nav>${tabs.map(([id, t]) => `<button data-do="page" data-v="${id}" ${S.page === id || (id === 'home' && S.page === 'section') ? 'aria-current="page"' : ''}>${t}</button>`).join('')}${S.git ? '<button data-do="logout">خروج</button>' : ''}</nav>
<div class="page">${PAGES[S.page]()}</div>`;
  paint();
  if (S.page === 'history') loadHistory();
}
const tile = (it, i, o) => `<button class="tile ${it.hidden ? 'off' : ''}" draggable="true" style="--c:${h(o.color)}" data-do="${o.act}" data-i="${i}" aria-label="${h(it.ar)}">${pic(it.image || it.cover)}<span class="n">${h(it.ar) || 'بدون اسم'}</span>${it.hidden ? '<span class="tag">مخفي</span>' : o.miss ? `<span class="tag miss">ناقص ${count(o.miss)}</span>` : ''}</button>`;
const PAGES = {
  home: () => `<div class="top"><h2>الأقسام زي ما بتظهر للطفل</h2></div><div class="two"><div class="grid" data-list="sections">${S.draft.sections.map((s, i) => tile(s, i, { act: 'open', color: s.color, miss: s.hidden ? 0 : silent({ sections: [s] }).length })).join('')}<button class="tile add" data-do="addSection">قسم جديد</button></div>
<div class="side"><h3>التعديل</h3><p>دوس على قسم عشان تفتحه، واسحبه عشان تغيّر مكانه. كل حاجة بتتحفظ مسودة لحد ما تنشر.</p>${silent(S.draft).length ? `<h3>${count(silent(S.draft).length)} تسجيل ناقصين</h3><p>كل واحد مكتوب جنبه الكلمة اللي بتتقال.</p><button class="go" data-do="page" data-v="missing">ابدأ التسجيل</button>` : ''}<h3>آخر نشر</h3><p>${h(new Date(S.live.version * 1000).toLocaleString('ar-EG', { dateStyle: 'long', timeStyle: 'short' }))}</p></div></div>`,
  section: () => {
    const s = section(), c = category();
    return `<div class="top"><button data-do="page" data-v="home">رجوع</button><h2>${h(s.ar)}</h2>${s.categories.length > 1 ? s.categories.map((x, i) => `<button data-do="cat" data-i="${i}" ${i === S.cat ? 'class="go"' : ''}>${h(x.ar)}</button>`).join('') : ''}</div>
<div class="two"><div class="grid" data-list="items">${c.items.map((it, i) => tile(it, i, { act: 'item', color: KEYS[i % 9], miss: LANGS.filter(l => !it.audio?.[l]).length })).join('')}<button class="tile add" data-do="addItem">زر جديد</button></div>
<div class="side">${entry('section', s)}${s.categories.length > 1 ? entry('category', c) : names('category', c, 'العنوان فوق الصور')}
<label class="tick"><input type="checkbox" id="ordered" data-set="ordered" data-on="category" ${c.ordered ? 'checked' : ''}>خطوات مترقّمة بالترتيب</label>
<div class="row"><button data-do="addCategory" ${s.categories.length >= LIMIT.categories ? 'disabled' : ''}>مجموعة جديدة جوه القسم</button></div></div></div>`;
  },
  missing: () => {
    const m = silent(S.draft);
    if (!m.length) return '<div class="top"><h2>كل الأصوات موجودة</h2></div><p>كل زر ليه صوت بالعربي والإنجليزي.</p>';
    return `<div class="top"><h2>${count(m.length)} تسجيل ناقصين</h2><small>سجّل بصوت واضح وهادي، قريب من الميكروفون. الصمت بيتقص لوحده.</small></div>
<ul class="list">${m.map(({ path, item, lang }) => `<li data-rec="${path.map(p => h(p.id)).join('/')}" data-lang="${lang}">${pic(item.image)}<div class="t"><small>${h(path[0].ar)} · ${h(item.ar)} · ${LANG[lang]}</small><div class="say" dir="auto">${h(sayOf(item, lang))}</div></div>${recorder()}</li>`).join('')}</ul>`;
  },
  history: () => '<div class="top"><h2>النسخ السابقة</h2><small>الرجوع بيحط النسخة القديمة كمسودة، ومش بيوصل للأطفال غير لما تنشر.</small></div><ul class="list" id="hist"><li>بيحمّل…</li></ul>',
};
const recorder = () => '<button data-do="rec">سجّل</button><button data-do="up">ارفع صوت</button><div class="meter" hidden><i></i></div>';
const names = (on, it, what) => `<div class="f" style="margin:0"><label>${what} بالعربي<input id="${on}-ar" data-set="ar" data-on="${on}" value="${h(it.ar)}" maxlength="40"></label><label>${what} بالإنجليزي<input id="${on}-en" dir="ltr" data-set="en" data-on="${on}" value="${h(it.en)}" maxlength="40"></label></div>`;
const entry = (on, it) => `<h3>${on === 'section' ? 'القسم' : 'المجموعة'}</h3>${names(on, it, on === 'section' ? 'الاسم' : 'العنوان فوق الصور')}
<div class="row"><label class="tick">اللون <input type="color" id="${on}-color" data-set="color" data-on="${on}" value="${h(it.color || section().color)}"></label><button data-do="cover" data-on="${on}">غيّر الغلاف</button></div>
${contrast(it.color || section().color) < 3 ? '<p class="bad">اللون فاتح، والاسم الأبيض مش هيبان عليه.</p>' : ''}
<label class="tick"><input type="checkbox" id="${on}-hidden" data-set="hidden" data-on="${on}" ${it.hidden ? 'checked' : ''}>مخفي عن الأطفال</label>
<div class="row"><button data-do="shift" data-on="${on}" data-by="-1">قدّمه</button><button data-do="shift" data-on="${on}" data-by="1">أخّره</button><button class="bad" data-do="remove" data-on="${on}">امسحه</button></div>`;

/* One button of the piano */
function openItem(i) {
  S.item = i;
  drawItem();
  if (!sheet.open) sheet.showModal();
}
function drawItem() {
  const it = category().items[S.item], n = category().items.length;
  sheet.innerHTML = `<div class="head"><h2>${h(it.ar) || 'زر جديد'}</h2><button data-do="close">تم</button></div>
<div class="edit"><div>${pic(it.image)}<div class="row"><button data-do="image">غيّر الصورة</button></div></div>
<div><div class="f" style="margin:0"><label>الاسم بالعربي<input id="item-ar" data-set="ar" data-on="item" value="${h(it.ar)}" maxlength="40"></label><label>الاسم بالإنجليزي<input id="item-en" dir="ltr" data-set="en" data-on="item" value="${h(it.en)}" maxlength="40"></label></div>
<label class="tick"><input type="checkbox" id="item-hidden" data-set="hidden" data-on="item" ${it.hidden ? 'checked' : ''}>مخفي عن الأطفال</label>
<div class="row" style="margin-top:0"><button data-do="shift" data-on="item" data-by="-1" ${S.item ? '' : 'disabled'}>قدّمه</button><button data-do="shift" data-on="item" data-by="1" ${S.item < n - 1 ? '' : 'disabled'}>أخّره</button><button class="bad" data-do="remove" data-on="item">امسحه</button></div></div></div>
${LANGS.map(l => `<div class="snd" data-rec="${[section(), category(), it].map(x => h(x.id)).join('/')}" data-lang="${l}"><h3>الصوت ال${LANG[l]}</h3>
<label>اللي بيتقال<input id="say-${l}" dir="auto" data-say="${l}" value="${h(it.say?.[l] || '')}" placeholder="${h(it[l])}" maxlength="120"></label>
<div class="row">${it.audio?.[l] ? '<button data-do="hear">اسمع</button>' : '<b class="bad">مفيش صوت</b>'}${recorder()}${it.audio?.[l] ? '<button class="bad" data-do="mute">شيل الصوت</button>' : ''}</div></div>`).join('')}`;
  paint();
}
const refresh = () => { if (sheet.open && sheet.querySelector('.edit')) drawItem(); };

/* Picking files */
function pick(accept) {
  return new Promise(ok => {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept, hidden: true });
    i.id = 'picked';
    $('#picked')?.remove();
    document.body.append(i);
    i.onchange = () => { ok(i.files[0]); i.remove(); };
    i.click();
  });
}
async function pickPicture() {
  const f = await pick('image/jpeg,image/png,image/webp,application/json,.json');
  if (!f) return null;
  if (f.name.endsWith('.json') || f.type === 'application/json') return keep(await drawing(f));
  let img;
  try { img = await createImageBitmap(f); } catch { throw new Error('الملف ده مش صورة مفهومة'); }
  const made = await crop(img);
  return made && keep(await jpeg(made));
}
// Drag to place, slide to enlarge.
function crop(img) {
  return new Promise(ok => {
    const was = sheet.open && !!sheet.querySelector('.edit');
    sheet.innerHTML = '<div class="head"><h2>ظبط الصورة</h2></div><canvas width="640" height="640"></canvas><label>التكبير<input type="range" id="zoom" min="1" max="4" step="0.01" value="1"></label><div class="row"><button class="go" id="crop-ok">استخدمها</button><button id="crop-no">إلغاء</button></div>';
    if (!sheet.open) sheet.showModal();
    const c = sheet.querySelector('canvas'), g = c.getContext('2d'), zoom = $('#zoom');
    let x = .5, y = .5, from;
    const draw = () => {
      const side = Math.min(img.width, img.height) / zoom.value;
      const lim = (v, n) => Math.max(side / 2, Math.min(n - side / 2, v * n)) / n;
      x = lim(x, img.width); y = lim(y, img.height);
      g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 640);
      g.drawImage(img, x * img.width - side / 2, y * img.height - side / 2, side, side, 0, 0, 640, 640);
      return side;
    };
    zoom.oninput = draw;
    c.onpointerdown = e => { from = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); };
    c.onpointermove = e => { if (!from) return; const k = draw() / c.clientWidth; x -= (e.clientX - from[0]) * k / img.width; y -= (e.clientY - from[1]) * k / img.height; from = [e.clientX, e.clientY]; draw(); };
    c.onpointerup = c.onpointercancel = () => { from = null; };
    const end = v => { sheet.oncancel = null; if (was) drawItem(); else sheet.close(); ok(v); };
    $('#crop-ok').onclick = () => end(c);
    $('#crop-no').onclick = () => end(null);
    sheet.oncancel = e => { e.preventDefault(); end(null); };
    draw();
  });
}

/* Recording */
const find = path => {
  const [s, c, i] = path.split('/'), sec = S.draft.sections.find(x => x.id === s), cat = sec?.categories.find(x => x.id === c);
  return cat?.items.find(x => x.id === i);
};
async function setVoice(path, lang, blob) {
  const made = await voice(blob), file = await keep(made);
  if (!find(path)) return;
  change(() => { const it = find(path); it.audio = { ...it.audio, [lang]: file }; });
  refresh();
  toast('اتحفظ في المسودة');
  play(file);
}
let recording = null;
async function record(button) {
  if (recording) { recording.end(); return; }
  const row = button.closest('[data-rec]'), { rec, lang } = row.dataset, r = new Recorder(), meter = row.querySelector('.meter');
  player.pause();
  recording = { end() {} };
  try {
    const finish = new Promise(ok => { recording.end = ok; });
    await r.start(v => { meter.firstChild.style.width = v * 100 + '%'; }, () => recording?.end());
    meter.hidden = false; button.textContent = 'وقّف'; button.classList.add('rec');
    await finish;
    const blob = await r.stop();
    recording = null;
    meter.hidden = true; button.textContent = 'سجّل'; button.classList.remove('rec');
    await setVoice(rec, lang, blob);
  } catch (e) {
    r.close(); recording = null;
    throw e.name === 'NotAllowedError' ? new Error('الميكروفون مقفول. اسمح بيه من إعدادات المتصفح، أو ارفع ملف صوت.') : e.name === 'NotFoundError' ? new Error('مفيش ميكروفون على الجهاز ده') : e;
  }
}

/* Preview */
// The place behind the keys, like lib/views/widgets/scenery.dart: pastel for the older child, night where the colour is blue or violet.
function place(hex, baby) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b), l = max - d / 2;
  const hue = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const night = hue > 225 && hue < 280, light = night && !baby ? 0.38 : l + (1 - l) * 0.72;
  return { night, color: baby ? hex : `hsl(${hue.toFixed()} ${(Math.max(sat, 0.62) * (night ? 60 : 100)).toFixed()}% ${(light * 100).toFixed()}%)` };
}
function preview(age = 'toddler', lang = 'ar', at = null) {
  const secs = S.draft.sections.filter(s => !s.hidden), s = at && secs[at[0]], cats = s?.categories.filter(c => !c.hidden), c = cats?.[at[1]];
  const baby = age === 'baby', list = s ? c.items.filter(i => !i.hidden) : secs;
  const spot = place(s ? c.color || s.color : baby ? '#FFC928' : '#6A35C9', baby);
  sheet.innerHTML = `<div class="head"><h2>معاينة</h2><button data-do="close">إغلاق</button></div>
<div class="row">${[['baby', '٠ - ٢'], ['toddler', '٢ - ٥']].map(([v, t]) => `<button data-p="${v},${lang}" class="${v === age ? 'go' : ''}">${t} سنوات</button>`).join('')}${LANGS.map(v => `<button data-p="${age},${v}" class="${v === lang ? 'go' : ''}">${LANG[v]}</button>`).join('')}</div>
<div class="phone ${spot.night ? 'night' : ''}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" style="--b:${h(spot.color)}">${s ? `<b class="title" style="color:${h(c.color || s.color)}">${h(c[lang])}</b>` : ''}<div class="grid ${baby && s ? 'baby' : ''}">${list.map((it, i) => `<button class="tile" style="--c:${h(s ? (baby ? '#fff' : KEYS[i % 9]) : it.color)}" data-t="${i}" aria-label="${h(it[lang])}">${pic(it.image || it.cover)}<span class="n">${c?.ordered ? (lang === 'ar' ? count(i + 1) : i + 1) + ' ' : ''}${h(it[lang])}</span></button>`).join('')}</div>
${s ? `<div class="row"><button data-t="home" class="home" aria-label="الأقسام"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 11.3h2.7V20a1 1 0 0 0 1 1H10v-6h4v6h3.8a1 1 0 0 0 1-1v-8.7h2.7z"/></svg></button>${cats.length > 1 ? cats.map((x, i) => `<button data-t="c${i}" ${i === at[1] ? 'class="go"' : ''}>${h(x[lang])}</button>`).join('') : ''}</div>` : ''}</div>`;
  sheet.onclick = e => {
    const p = e.target.closest('[data-p]'), t = e.target.closest('[data-t]');
    if (p) return preview(...p.dataset.p.split(','), at);
    if (!t) return;
    const v = t.dataset.t;
    if (v === 'home') { player.pause(); return preview(age, lang); }
    if (v[0] === 'c') return preview(age, lang, [at[0], +v.slice(1)]);
    if (!s) return preview(age, lang, [+v, 0]);
    if (!player.paused) return; // like the app: a sound is heard to its end
    move(t.querySelector('.pic')); t.classList.add('hit'); setTimeout(() => t.classList.remove('hit'), 300);
    if (list[v].audio?.[lang]) play(list[v].audio[lang]); else { player.pause(); toast('الزر ده لسه من غير صوت'); }
  };
  if (!sheet.open) sheet.showModal();
  paint();
}

/* Publishing */
function askPublish() {
  const bad = problems(S.draft), ch = changes(S.live, S.draft), miss = silent(S.draft).length;
  sheet.innerHTML = `<div class="head"><h2>${bad.length ? 'لسه مش جاهز للنشر' : 'نشر للأطفال'}</h2><button data-do="close">رجوع</button></div>
${bad.length ? `<ul class="list">${bad.map(b => `<li>${h(b)}</li>`).join('')}</ul>` : `<p style="margin-top:12px">${count(ch.length)} تغيير. بيوصل للتطبيق أول ما يتفتح مرتين والنت شغال.</p>
<ul class="list">${ch.slice(0, 30).map(c => `<li><b>${c.how}</b> ${h(c.name)}</li>`).join('')}${ch.length > 30 ? `<li>و${count(ch.length - 30)} غيرهم</li>` : ''}</ul>
${miss ? `<p class="row bad">${count(miss)} تسجيل لسه ناقص، والأزرار دي هتتحرك من غير صوت.</p>` : ''}
<label class="tick" style="margin-top:12px"><input type="checkbox" id="reviewed">الكلام والرسومات الدينية راجعها حد عنده علم</label>
<div class="row"><button class="go" data-do="send" disabled>انشر دلوقتي</button><span id="step" role="status"></span></div>`}`;
  $('#reviewed')?.addEventListener('change', e => { sheet.querySelector('[data-do=send]').disabled = !e.target.checked; });
  if (!sheet.open) sheet.showModal();
}
async function send(button) {
  if (DEMO) return toast('دي نسخة للتجربة، النشر شغال في اللوحة الحقيقية');
  button.disabled = true;
  const step = $('#step');
  step.textContent = 'بيجهّز…';
  try {
    const files = new Map(), old = mediaOf(S.live);
    for (const p of mediaOf(S.draft)) if (p.startsWith('files/') && !old.has(p)) { const b = await Store.get('files', p.slice(6)); if (b) files.set(p.slice(6), b); else await S.git.has(p); }
    const version = Math.max(Math.floor(Date.now() / 1000), S.live.version + 1);
    const done = await S.git.publish({ ...S.draft, version, basedOn: S.live.version }, files, `Publish content ${version}`, (a, b) => { step.textContent = `بيرفع ملف ${count(a)} من ${count(b)}`; });
    S.live = done; S.draft = structuredClone(done); S.undo = [];
    await save(); sheet.close(); render();
    toast('اتنشر. ممكن ياخد دقيقة لحد ما يبقى متاح.');
  } catch (e) {
    step.textContent = '';
    button.disabled = false;
    if (!e.newer) throw e;
    sheet.innerHTML = `<div class="head"><h2>فيه نسخة أحدث</h2><button data-do="close">رجوع</button></div><p style="margin-top:12px">حد نشر من جهاز تاني بعد ما بدأت. اختار تكمل بإيه:</p><div class="row"><button data-do="takeNew">خد النسخة الأحدث وسيب تعديلاتي</button><button class="bad" data-do="takeMine">كمّل بتعديلاتي بدلها</button></div>`;
    S.newer = e.newer;
  }
}
async function loadHistory() {
  try {
    const list = await S.git.history(), ul = $('#hist');
    if (!ul) return;
    ul.innerHTML = list.map((c, i) => `<li><div class="t"><b>${h(new Date(c.commit.committer.date).toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'short' }))}</b><br><small dir="auto">${h(c.commit.message.split('\n')[0])}</small></div>${i ? `<button data-do="restore" data-v="${h(c.sha)}">ارجع لها</button>` : '<b>الحالية</b>'}</li>`).join('');
  } catch (e) { if ($('#hist')) $('#hist').innerHTML = `<li class="bad">${h(e.message)}</li>`; }
}

/* Actions */
const holder = on => (on === 'section' ? [S.draft.sections, S.sec] : on === 'category' ? [section().categories, S.cat] : [category().items, S.item]);
const swap = (l, a, b) => { [l[a], l[b]] = [l[b], l[a]]; };
const DO = {
  page: b => { S.page = b.dataset.v; render(); scrollTo(0, 0); },
  open: b => { S.sec = +b.dataset.i; S.cat = 0; S.page = 'section'; render(); scrollTo(0, 0); },
  cat: b => { S.cat = +b.dataset.i; render(); },
  item: b => openItem(+b.dataset.i),
  close: () => sheet.close(),
  undo: () => { if (!S.undo.length) return; S.draft = JSON.parse(S.undo.pop()); S.sec = Math.min(S.sec, S.draft.sections.length - 1); S.cat = Math.min(S.cat, section().categories.length - 1); save(); render(); toast('رجعت خطوة'); },
  preview: () => preview('toddler', 'ar', S.page === 'section' && !section().hidden && !category().hidden ? [S.draft.sections.filter(s => !s.hidden).indexOf(section()), section().categories.filter(c => !c.hidden).indexOf(category())] : null),
  publish: askPublish,
  send,
  takeNew: () => { S.live = S.newer; S.draft = structuredClone(S.newer); S.undo = []; save(); sheet.close(); S.page = 'home'; render(); },
  takeMine: () => { S.live = S.newer; save(); render(); askPublish(); },
  restore: async b => { const old = await S.git.read(b.dataset.v); change(() => { S.draft = old; }); S.page = 'home'; render(); toast('النسخة القديمة بقت مسودة. راجعها وبعدين انشر.'); },
  addSection: () => {
    if (S.draft.sections.filter(s => !s.hidden).length >= LIMIT.sections) return toast('الشاشة بتشيل ٩ أقسام. اخفي أو امسح قسم الأول.');
    change(d => { const id = newId(); d.sections.push({ id, ar: 'قسم جديد', en: 'New section', color: COLORS[d.sections.length % 9], cover: 'scenes/words/salam.json', categories: [{ id, ar: 'قسم جديد', en: 'New section', cover: 'scenes/words/salam.json', items: [{ id: id + 'a', ar: 'زر جديد', en: 'New button', image: 'scenes/words/salam.json', audio: {} }] }] }); S.sec = d.sections.length - 1; S.cat = 0; S.page = 'section'; });
  },
  addCategory: () => change(() => { const id = newId(), c = section().categories; c.push({ id, ar: 'مجموعة جديدة', en: 'New group', cover: section().cover, items: [{ id: id + 'a', ar: 'زر جديد', en: 'New button', image: section().cover, audio: {} }] }); S.cat = c.length - 1; }),
  addItem: () => {
    if (category().items.filter(i => !i.hidden).length >= LIMIT.items) return toast('الشاشة بتشيل ٩ أزرار. اخفي أو امسح زر الأول.');
    change(() => category().items.push({ id: newId(), ar: '', en: '', audio: {} }));
    openItem(category().items.length - 1);
  },
  shift: b => {
    const [l, i] = holder(b.dataset.on), j = i + +b.dataset.by;
    if (j < 0 || j >= l.length) return;
    change(() => { swap(l, i, j); if (b.dataset.on === 'section') S.sec = j; else if (b.dataset.on === 'category') S.cat = j; else S.item = j; });
    refresh();
  },
  remove: b => {
    const on = b.dataset.on, [l, i] = holder(on);
    if (l.length === 1) return toast('لازم يفضل واحد على الأقل. ممكن تخفي القسم كله.');
    change(() => { l.splice(i, 1); if (on === 'section') { S.page = 'home'; S.sec = S.cat = 0; } if (on === 'category') S.cat = 0; });
    if (on === 'item') sheet.close();
    toast('اتمسح. لو غلطة دوس تراجع.');
  },
  image: async () => { const i = S.item, p = await pickPicture(); if (p) { change(() => { category().items[i].image = p; }); refresh(); } },
  cover: async b => { const p = await pickPicture(); if (p) change(() => { const [l, i] = holder(b.dataset.on); l[i].cover = p; if (b.dataset.on === 'section' && section().categories.length === 1) section().categories[0].cover = p; }); },
  hear: b => { const { rec, lang } = b.closest('[data-rec]').dataset; move(sheet.querySelector('.edit .pic')); play(find(rec).audio[lang]); },
  mute: b => { const { rec, lang } = b.closest('[data-rec]').dataset; change(() => { delete find(rec).audio[lang]; }); refresh(); },
  rec: record,
  up: async b => { const { rec, lang } = b.closest('[data-rec]').dataset, f = await pick('audio/*'); if (f) await setVoice(rec, lang, f); },
  logout: async () => { for (const s of [sessionStorage, localStorage]) s.removeItem('login'); S.git = null; login(); },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  try { await DO[b.dataset.do](b); } catch (err) { console.warn(err); toast(err.message); }
});
document.addEventListener('change', e => {
  const t = e.target, on = t.dataset.on;
  if (t.dataset.set) {
    const [l, i] = holder(on), k = t.dataset.set, v = t.type === 'checkbox' ? t.checked : t.value.trim();
    change(() => {
      const it = l[i], was = it[k];
      if (v === false) delete it[k]; else it[k] = v;
      const one = on === 'section' && it.categories.length === 1 && it.categories[0];
      // A single group is the section itself, but its title can be longer.
      if (one && (k === 'color' || (LANGS.includes(k) && one[k] === was))) one[k] = v;
    });
    if (on === 'item') sheet.querySelector('h2').textContent = l[i].ar || 'زر جديد';
  } else if (t.dataset.say) {
    const l = t.dataset.say, i = S.item;
    change(() => { const it = category().items[i], v = t.value.trim(); it.say = { ...it.say, [l]: v }; if (!v) delete it.say[l]; if (!Object.keys(it.say).length) delete it.say; });
  }
});
sheet.addEventListener('close', () => { sheet.onclick = null; recording?.end(); player.pause(); paint(); });
document.addEventListener('pointerover', e => { const p = e.target.closest?.('.tile')?.querySelector('.pic'); if (p && !p.contains(e.relatedTarget)) move(p); });
let dragged = null;
document.addEventListener('dragstart', e => { const t = e.target.closest?.('[data-list] .tile[data-i]'); if (t) { dragged = +t.dataset.i; e.dataTransfer.setData('text/plain', ''); } });
document.addEventListener('dragover', e => { const t = dragged !== null && e.target.closest?.('.tile[data-i]'); document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); if (t) { e.preventDefault(); t.classList.add('over'); } });
document.addEventListener('dragend', () => { dragged = null; document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
document.addEventListener('drop', e => {
  const t = e.target.closest?.('.tile[data-i]');
  if (dragged === null || !t) return;
  e.preventDefault();
  const a = dragged, b = +t.dataset.i, items = t.closest('[data-list]').dataset.list === 'items';
  dragged = null;
  if (a !== b) change(d => { const l = items ? category().items : d.sections; l.splice(b, 0, ...l.splice(a, 1)); });
});
addEventListener('beforeunload', () => recording?.end());

/* Coming in */
function login(message = '') {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i), guess = m ? `${m[1]}/${location.pathname.split('/')[1] || location.hostname}` : '';
  app.innerHTML = `<form class="login"><img src="logo.svg" alt=""><h1>لوحة تحكم Piano Kid</h1><p>ادخل بمفتاح GitHub بتاعك. المفتاح بيتبعت لـ GitHub بس.</p>
<label>المستودع<input id="repo" dir="ltr" required pattern="[A-Za-z0-9_.\\-]+/[A-Za-z0-9_.\\-]+" placeholder="name/piano-kid-content" value="${h(guess)}"></label>
<label>المفتاح<input id="token" dir="ltr" type="password" required autocomplete="off" placeholder="github_pat_…"></label>
<label class="tick"><input type="checkbox" id="stay">افتكرني على الجهاز ده (جهازي أنا بس)</label>
<button class="go">دخول</button><p class="bad" id="err" role="alert">${h(message)}</p>
<div><h3>منين أجيب المفتاح؟</h3><ol><li>GitHub ← Settings ← Developer settings ← Fine-grained tokens ← Generate new token</li><li>Repository access: مستودع المحتوى ده بس</li><li>Permissions ← Contents: Read and write</li></ol></div></form>`;
  $('.login').onsubmit = async e => {
    e.preventDefault();
    const go = $('.login .go'), saved = { repo: $('#repo').value.trim(), token: $('#token').value.trim() }, stay = $('#stay').checked;
    go.disabled = true; $('#err').textContent = '';
    try {
      await enter(saved);
      (stay ? localStorage : sessionStorage).setItem('login', JSON.stringify(saved));
    } catch (err) { if ($('#err')) { $('#err').textContent = err.message; go.disabled = false; } }
  };
}
async function enter({ repo, token }) {
  const git = new GitHub(repo, token);
  await git.check();
  const live = await git.read(), kept = await Store.get('kv', 'draft');
  S.git = git; S.page = 'home'; S.undo = [];
  S.live = live; S.draft = structuredClone(live);
  if (kept?.draft && JSON.stringify(kept.draft) !== JSON.stringify(kept.live)) {
    S.draft = kept.draft;
    S.live = kept.live; // publishing notices when this is no longer the newest
    render();
    toast('رجعنا المسودة اللي سبتها');
  } else render();
  await save();
}
(async () => {
  await Store.open();
  if (DEMO) {
    S.live = await (await fetch('./content.json')).json();
    S.draft = structuredClone(S.live);
    return render();
  }
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('login') || localStorage.getItem('login')); } catch { /* none */ }
  if (!saved) return login();
  try { await enter(saved); } catch (e) { login(e.message); }
})();
