// Reads DRILLS.md, the one source of truth for every drill and routine.
// Edit DRILLS.md and the app picks up the change; nothing else to update.

export const CLASSES = ['GM', 'M', 'A', 'B', 'C', 'D'];

export class ParError extends Error {}

const MIN_PAR = 0.1, MAX_PAR = 60, MAX_PARS = 5;
const MIN_DELAY = 0.5, MAX_DELAY = 10;
export const MAX_REPS = 20, MAX_REST = 120;

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Returns { title, sections, drills, routines, wall, howto, problems }.
// problems lists every mistake found, as { title, message, skipped }. A drill whose
// pars can't be used is left out of drills (skipped: true) rather than run with a bad par.
export function parseDrills(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const doc = { title: '', sections: [], drills: [], routines: [], problems: [] };
  let section = null, item = null;
  for (const line of lines) {
    if (line.startsWith('# ')) { doc.title = line.slice(2).trim(); continue; }
    if (line.startsWith('## ')) {
      section = { name: line.slice(3).trim(), body: [], items: [] };
      doc.sections.push(section);
      item = null;
      continue;
    }
    if (line.startsWith('### ') && section) {
      item = { title: line.slice(4).trim(), lines: [] };
      section.items.push(item);
      continue;
    }
    if (item) item.lines.push(line);
    else if (section) section.body.push(line);
  }

  const ids = new Set();
  const skipped = new Set();
  for (const s of doc.sections) {
    for (const it of s.items) {
      if (/^routines?$/i.test(s.name)) { doc.routines.push(parseRoutine(it)); continue; }
      const problems = [];
      const d = parseDrill(it, s.name, problems);
      if (ids.has(d.id)) problems.push({ message: `Bot name \`${d.id}\` is used by another drill too. Each drill needs its own.`, skip: true });
      const skip = problems.some(p => p.skip);
      for (const p of problems) doc.problems.push({ title: d.title, message: p.message, skipped: skip });
      if (skip) { skipped.add(d.title.toLowerCase()); continue; }
      ids.add(d.id);
      doc.drills.push(d);
    }
  }

  const byTitle = new Map(doc.drills.map(d => [d.title.toLowerCase(), d]));
  for (const r of doc.routines) {
    for (const step of r.steps) {
      step.drill = byTitle.get(step.title.toLowerCase()) || null;
      if (!step.drill) {
        doc.problems.push({
          title: r.title, skipped: false,
          message: skipped.has(step.title.toLowerCase())
            ? `step "${step.title}" is hidden (see above), so the routine skips it.`
            : `step "${step.title}" doesn't match any drill title, so the routine skips it.`,
        });
      }
    }
  }
  doc.wall = sectionText(doc, /wall/i);
  doc.howto = sectionText(doc, /how to use/i);
  return doc;
}

function sectionText(doc, re) {
  const s = doc.sections.find(x => re.test(x.name) && !x.items.length);
  return s ? s.body.join('\n').trim() : '';
}

// One par cell, like "1.25" or "0.75 / 1.60". Returns the pars, or a reason they can't be used.
function parCell(text) {
  const parts = text.replace(/\*/g, '').split('/').map(x => x.trim().replace(/s$/i, ''));
  if (parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return `"${text}" isn't a number of seconds`;
  const pars = parts.map(Number);
  if (pars.some(p => p < MIN_PAR || p > MAX_PAR)) return `"${text}" is outside ${MIN_PAR} to ${MAX_PAR} seconds`;
  if (pars.length > MAX_PARS) return `"${text}" has more than ${MAX_PARS} pars`;
  if (pars.some((p, i) => i && p <= pars[i - 1])) return `"${text}" should go from shortest to longest`;
  return pars;
}

// Adds to problems; a problem with skip: true means the drill can't be run.
function parseDrill(it, category, problems) {
  const f = {};
  for (const line of it.lines) {
    const m = line.match(/^\s*-\s*\*\*(.+?):\*\*\s*(.*)$/);
    if (m) f[m[1].trim().toLowerCase()] = m[2].trim();
  }
  const reps = (f.reps || '').match(/(\d+)(?:.*?rest\s*([\d.]+)\s*s)?/i);

  // Saved pars are kept under the id, so it must not change when the title does.
  let id = ((f['bot name'] || '').match(/`([^`]+)`/) || [])[1];
  if (!id) {
    id = slug(it.title);
    problems.push({ message: `no Bot name, so its id comes from the title ("${id}"). Renaming it would lose everyone's saved pars. Give it a Bot name line.` });
  }

  // A beep-string exercise ("- **Beeps:** 10 per string, random 0.5–1.5s apart") has no par.
  let beeps = null;
  if (f.beeps != null) {
    // Gap ranges, optionally named as difficulty levels: "Easy 1.5–2.5s apart, Medium 1–2s, Hard 0.5–1.5s".
    // A single unnamed range ("random 1–2s apart") is one level. A level's name is the one
    // word right before its range (a colon after it is fine), so "Very hard 0.5-1s" is "Hard".
    const n = f.beeps.match(/^\s*(\d+)(?![\d.\-–—])\s*(?:per\b|beeps?\b|,|$)/i);
    const count = n ? Number(n[1]) : NaN;
    const range = /(?:\b([A-Za-z]+):?\s+)?(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*s/gi;
    // Every range written, with or without its "s", so a range missing the unit isn't dropped quietly.
    const written = (f.beeps.match(/\d+(?:\.\d+)?\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?/gi) || []).length;
    const levels = [...f.beeps.matchAll(range)].map(m => ({
      name: m[1] && !/^(random|apart|at|gaps?)$/i.test(m[1]) ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '',
      gap: [Number(m[2]), Number(m[3])],
    }));
    const badGap = levels.find(l => !(l.gap[0] >= 0.3 && l.gap[1] >= l.gap[0] && l.gap[1] <= 10));
    if (!(count >= 1 && count <= 50)) problems.push({ message: 'Beeps should start with how many, 1 to 50, like "10 per string".', skip: true });
    else if (written !== levels.length) problems.push({ message: 'every gap range in Beeps needs its seconds, like "1.5-2.5s".', skip: true });
    else if (levels.length > 1 && levels.every(l => l.name) && new Set(levels.map(l => l.name)).size < levels.length) problems.push({ message: 'two levels in Beeps have the same name. Give each its own.', skip: true });
    else if (!levels.length || badGap) problems.push({ message: 'Beeps needs gap ranges in seconds from 0.3 to 10, like "random 1-2s apart" or "Easy 1.5-2.5s apart, Hard 0.5-1.5s".', skip: true });
    else if (levels.length > 1 && levels.some(l => !l.name)) problems.push({ message: 'with more than one gap range in Beeps, give each a level name, like "Easy 1.5-2.5s".', skip: true });
    else beeps = { count, gap: levels[0].gap, levels: levels.length > 1 ? levels : null };
  }

  const pars = {};
  const flat = it.lines.join('\n').match(/Par for every class:\s*\**\s*([^*\n]*)/i);
  if (f.beeps != null) {
    // An exercise has no par; say so if one was written anyway.
    if (flat || it.lines.some(l => /^\s*\|.*\bGM\b/.test(l))) {
      problems.push({ message: 'has a Beeps line, so it runs as an untimed exercise and its par is not used.' });
    }
  } else if (flat) {
    const p = parCell(flat[1].trim());
    if (typeof p === 'string') problems.push({ message: `par ${p}.`, skip: true });
    else for (const c of CLASSES) pars[c] = p;
  } else {
    const rows = it.lines.filter(l => l.trim().startsWith('|'));
    const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const header = rows.find(r => cells(r).includes('GM'));
    const values = header && rows[rows.indexOf(header) + 2];
    if (!header || !values) {
      problems.push({ message: 'no par table and no "Par for every class" line.', skip: true });
    } else {
      const h = cells(header), v = cells(values);
      const missing = CLASSES.filter(c => !h.includes(c) || !v[h.indexOf(c)]);
      if (missing.length) problems.push({ message: `no par for class ${missing.join(', ')}.`, skip: true });
      h.forEach((c, i) => {
        if (!CLASSES.includes(c) || !v[i]) return;
        const p = parCell(v[i]);
        if (typeof p === 'string') problems.push({ message: `class ${c} par ${p}.`, skip: true });
        else pars[c] = p;
      });
      const counts = new Set(Object.values(pars).map(p => p.length));
      if (counts.size > 1) problems.push({ message: 'some classes have a different number of pars than others.', skip: true });
    }
  }

  let repCount = reps ? Number(reps[1]) : 5, rest = reps && reps[2] ? Number(reps[2]) : 5;
  if (repCount < 1 || repCount > MAX_REPS) {
    problems.push({ message: `Reps should be 1 to ${MAX_REPS}, so it uses 5.` });
    repCount = 5;
  }
  if (!(rest >= 0 && rest <= MAX_REST)) {
    problems.push({ message: `rest should be 0 to ${MAX_REST} seconds, so it uses 5.` });
    rest = 5;
  }

  return {
    id,
    title: it.title,
    category,
    targets: f.targets || '',
    start: f.start || '',
    do: f.do || '',
    reps: repCount,
    rest,
    pars,
    beeps,
    exercise: !!beeps,
    uses: targetsUsed(f.targets || ''),
  };
}

function targetsUsed(text) {
  const uses = new Set();
  for (const m of text.matchAll(/T([1-4])\s*to\s*T([1-4])/gi)) {
    for (let i = Number(m[1]); i <= Number(m[2]); i++) uses.add('T' + i);
  }
  for (const m of text.matchAll(/\bT([1-4])\b/g)) uses.add('T' + m[1]);
  return uses;
}

function parseRoutine(it) {
  const steps = [];
  let about = '', id = '';
  for (const raw of it.lines) {
    const line = raw.trim();
    if (!line) continue;
    const step = line.match(/^\d+\.\s+(.+?)\s*[×x]\s*(\d+)\s*$/);
    const bot = line.match(/Bot name:\**\s*`([^`]+)`/i);
    if (step) steps.push({ title: step[1].trim(), reps: Number(step[2]) });
    else if (bot) id = bot[1];
    else if (!about) about = line;
  }
  return { id: id || slug(it.title), title: it.title, about, steps };
}

// Where the phone writes decimals with a comma (1,5), its number keyboard has no period.
// There a comma between two digits is read as the decimal point, and pars are split by
// spaces, semicolons, slashes, or a comma followed by a space.
const decimalComma = (() => {
  try { return (1.5).toLocaleString().includes(','); } catch { return false; }
})();
const withPoints = (text, comma) => (comma ? text.replace(/(\d),(?=\d)/g, '$1.') : text);

// Same rules as the Discord bot's /par command. Only plain decimals count as numbers.
export function parsePars(text, comma = decimalComma) {
  const parts = withPoints((text || '').trim().toLowerCase(), comma).replace(/s$/, '')
    .split(/[,\s;/]+/).filter(Boolean);
  if (!parts.length) throw new ParError('Give at least one par time in seconds, like 2.5 or 1.5, 3.');
  const pars = parts.map(p => {
    const n = p.replace(/s$/, '');
    const v = /^(\d+\.?\d*|\.\d+)$/.test(n) ? Number(n) : NaN;
    if (!Number.isFinite(v)) throw new ParError(`"${p}" isn't a number of seconds. Try something like 2.5.`);
    if (v < MIN_PAR || v > MAX_PAR) throw new ParError(`Par times must be between ${MIN_PAR} and ${MAX_PAR} seconds.`);
    return Math.round(v * 1000) / 1000;
  });
  if (pars.length > MAX_PARS) throw new ParError(`Up to ${MAX_PARS} par times at once.`);
  for (let i = 1; i < pars.length; i++) {
    if (pars[i] <= pars[i - 1]) throw new ParError('List multiple par times from shortest to longest, like 1.5, 3.');
  }
  return pars;
}

export function parseDelay(text, comma = decimalComma) {
  const t = withPoints((text || '').trim().toLowerCase(), comma).replace(/s$/, '');
  if (!t || t === 'random') return [2, 4];
  // Phones often turn a hyphen into a dash, so any dash works.
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)s?$/);
  let lo, hi;
  if (m) { lo = Number(m[1]); hi = Number(m[2]); }
  else { lo = hi = Number(t); }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new ParError('Delay should be seconds, like 3, or a range like 2-4.');
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo < MIN_DELAY || hi > MAX_DELAY) throw new ParError(`Delay must be between ${MIN_DELAY} and ${MAX_DELAY} seconds.`);
  return [lo, hi];
}

// Move every par by delta; refuse a change that would leave the allowed range.
export function shiftPars(pars, delta) {
  const out = pars.map(p => Math.round((p + delta) * 100) / 100);
  if (out[0] < MIN_PAR || out[out.length - 1] > MAX_PAR) return pars;
  return out;
}
