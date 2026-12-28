// The rules of content.json: the same ones as lib/models/content.dart.
const LIMIT = { sections: 9, categories: 4, items: 9 };
const LANGS = ['ar', 'en'];
const PATH = /^[a-z0-9_]+(\/[a-z0-9_]+)*\.[a-z0-9]+$/;

function* entries(json) {
  for (const s of json.sections) {
    yield { kind: 'section', it: s, in: [s] };
    for (const c of s.categories) {
      yield { kind: 'category', it: c, in: [s, c] };
      for (const i of c.items) yield { kind: 'item', it: i, in: [s, c, i] };
    }
  }
}

function mediaOf(json) {
  const all = new Set();
  for (const { kind, it } of entries(json)) {
    all.add(kind === 'item' ? it.image : it.cover);
    if (kind === 'item') for (const l of LANGS) if (it.audio?.[l]) all.add(it.audio[l]);
  }
  all.delete(undefined);
  return all;
}

const sayOf = (item, l) => item.say?.[l] || item[l];

function silent(json) {
  const out = [];
  for (const { kind, it, in: path } of entries(json))
    if (kind === 'item' && !path.some(p => p.hidden))
      for (const l of LANGS) if (!it.audio?.[l]) out.push({ path, item: it, lang: l });
  return out;
}

// What stops the app from using this content, in words for the person.
function problems(json) {
  const out = [], where = p => p.map(x => x.ar || x.en || 'بدون اسم').join(' ← ');
  const list = (l, max, what, p) => {
    const n = l.filter(x => !x.hidden).length;
    if (n < 1) out.push(`${where(p) || 'التطبيق'}: لازم ${what} واحد ظاهر على الأقل`);
    if (n > max) out.push(`${where(p) || 'التطبيق'}: الحد الأقصى ${max} ${what} ظاهرين، وعندك ${n}`);
    if (new Set(l.map(x => x.id)).size !== l.length) out.push(`${where(p) || 'التطبيق'}: فيه عنصرين بنفس الكود`);
  };
  list(json.sections, LIMIT.sections, 'قسم', []);
  for (const { kind, it, in: p } of entries(json)) {
    if (!it.ar?.trim() || !it.en?.trim()) out.push(`${where(p)}: ناقص الاسم ${it.ar?.trim() ? 'الإنجليزي' : 'العربي'}`);
    const picture = kind === 'item' ? it.image : it.cover;
    if (!picture) out.push(`${where(p)}: ناقص صورة`);
    else if (!PATH.test(picture)) out.push(`${where(p)}: مسار الصورة مش سليم`);
    if (kind === 'section' && !/^#[0-9a-f]{6}$/i.test(it.color)) out.push(`${where(p)}: اللون مش سليم`);
    if (kind === 'section') list(it.categories, LIMIT.categories, 'مجموعة', p);
    if (kind === 'category') list(it.items, LIMIT.items, 'زر', p);
    if (kind === 'item') for (const l of LANGS) if (it.audio?.[l] && !PATH.test(it.audio[l])) out.push(`${where(p)}: مسار الصوت مش سليم`);
  }
  return out;
}

// How the draft differs from what the children have now.
function changes(before, after) {
  const flat = j => new Map([...entries(j)].map(({ kind, it, in: p }) => {
    const { categories, items, ...own } = it;
    const kids = (categories || items || []).map(x => x.id).join();
    return [p.map(x => x.id).join('/'), { kind, name: p.map(x => x.ar).filter((n, i, l) => n !== l[i - 1]).join(' ← '), own: JSON.stringify(own), kids }];
  }));
  const a = flat(before), b = flat(after), out = [];
  for (const [k, v] of b) {
    const old = a.get(k);
    if (!old) out.push({ how: 'جديد', name: v.name });
    else if (old.own !== v.own) out.push({ how: 'اتعدّل', name: v.name });
    else if (old.kids !== v.kids && [...old.kids].sort().join() === [...v.kids].sort().join()) out.push({ how: 'ترتيب', name: v.name });
  }
  for (const [k, v] of a) if (!b.has(k)) out.push({ how: 'اتمسح', name: v.name });
  const order = (x, y) => x.sections.map(s => s.id).filter(id => y.sections.some(s => s.id === id)).join();
  if (order(before, after) !== order(after, before)) out.push({ how: 'ترتيب', name: 'الأقسام' });
  return out;
}

const contrast = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05);
};
