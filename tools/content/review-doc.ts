/**
 * npm run content:review [-- <level> [courseId]] — one web page (review/<course>-<level>.html) for
 * the reviewer of a level (002 T081): every text with its audio and room for corrections. The page
 * works without internet; the reviewer saves the corrections as a JSON file and sends that back.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SKILLS,
  formatIssue,
  type ChapterData,
  type Exercise,
  type LessonBlock,
  type Skill,
} from '@langapp/shared';
import { validateCourseFolder } from '@langapp/shared/node';

const SKILL_NAMES: Record<Skill, string> = {
  reading: 'Lezen',
  writing: 'Schrijven',
  listening: 'Luisteren',
  speaking: 'Spreken',
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function reviewDocument(
  contentDir: string,
  courseId: string,
  level: string,
): { html: string; version: string; chapters: number; problems: string[] } {
  const r = validateCourseFolder(contentDir, courseId, { includeConcept: true });
  const problems = [
    ...r.issues,
    ...r.chapterIssues.filter((i) => i.file.startsWith(`${courseId}/${level}/`)),
  ].map(formatIssue);
  const lang = r.course?.manifest.targetLang ?? '';
  const chapters = (r.course?.chapters ?? [])
    .filter((c) => c.level === level)
    .sort((a, b) => a.number - b.number)
    .map((c) => ({
      ...c,
      exercises: r.course!.exercises.filter((e) => e.chapterId === c.id),
    }));
  if (!chapters.length) problems.push(`${courseId}: no chapters for level ${level}`);

  const audio: Record<string, string> = {};
  const target = (s: string) => `<span lang="${lang}">${esc(s)}</span>`;
  const marked = (s: string) =>
    esc(s).replace(/\{\{(.+?)\}\}/g, (_, w: string) => `<span lang="${lang}">${w}</span>`);
  const play = (file: string | undefined, what: string) => {
    if (!file) return '';
    audio[file] ??= readFileSync(join(contentDir, courseId, file)).toString('base64');
    return `<button type="button" class="play" data-audio="${esc(file)}" aria-label="Afspelen: ${esc(what)}">▶</button> `;
  };
  const item = (id: string, where: string, body: string) =>
    `<div class="item"><div class="body">${body}</div><textarea data-item="${esc(id)}" data-where="${esc(where)}" rows="2" aria-label="Correctie bij ${esc(where)}" placeholder="Correctie"></textarea></div>`;

  const block = (b: LessonBlock): string => {
    switch (b.type) {
      case 'p':
        return `<p>${marked(b.text)}</p>`;
      case 'tip':
        return `<p><strong>Tip:</strong> ${marked(b.text)}</p>`;
      case 'list':
        return `<ul>${b.items.map((i) => `<li>${marked(i)}</li>`).join('')}</ul>`;
      case 'table': {
        const cells = (tag: string, row: string[]) =>
          `<tr>${row.map((c) => `<${c ? tag : 'td'}>${marked(c)}</${c ? tag : 'td'}>`).join('')}</tr>`;
        return `<table><thead>${cells('th', b.head)}</thead><tbody>${b.rows.map((x) => cells('td', x)).join('')}</tbody></table>`;
      }
      case 'example':
        return `<p>${play(b.audio, b.target)}${target(b.target)}<br><span class="nl">${esc(b.translation)}</span></p>`;
    }
  };

  const exercise = (e: Exercise): string => {
    const lines = [`<p class="instruction">${esc(e.instruction)}</p>`];
    if (e.prompt.passage) lines.push(`<p>${target(e.prompt.passage)}</p>`);
    if (e.prompt.audio) {
      const said = e.transcript ?? e.answers[0]!;
      lines.push(`<p>${play(e.prompt.audio, said)}${target(said)}</p>`);
    }
    // The instruction of a speaking exercise already contains its text.
    if (e.prompt.text && !e.instruction.includes(e.prompt.text))
      lines.push(`<p>${esc(e.prompt.text)}</p>`);
    if (e.choices) {
      lines.push(
        `<ul class="choices">${e.choices
          .map((c) =>
            e.answers.includes(c)
              ? `<li><strong>${esc(c)}</strong> ✓ goed antwoord</li>`
              : `<li>${esc(c)}</li>`,
          )
          .join('')}</ul>`,
      );
    } else {
      lines.push(`<p>Goed antwoord: <strong>${e.answers.map(esc).join(' / ')}</strong></p>`);
      if (e.acceptAlso.length)
        lines.push(`<p>Ook goed gerekend: ${e.acceptAlso.map(esc).join(' / ')}</p>`);
    }
    return lines.join('');
  };

  const section = (c: ChapterData, index: number): string => {
    const name = `H${c.number}`;
    const { grammar, vocabulary, text } = c.lesson;
    const earlier = chapters.slice(0, index);
    const words = vocabulary.map((v, i) => {
      const gender = v.gender ? ` <span class="nl">(${v.gender})</span>` : '';
      return item(
        v.id,
        `${name} woord ${i + 1}`,
        `<p>${play(v.audio, v.term)}<strong lang="${lang}">${esc(v.term)}</strong>${gender} = ${esc(v.meaning)}</p>` +
          `<p>${play(v.example.audio, v.example.text)}${target(v.example.text)}<br><span class="nl">${esc(v.example.translation)}</span></p>`,
      );
    });
    const lines = text.lines.map((l, i) =>
      item(
        `${c.id}.text.${i + 1}`,
        `${name} tekst, regel ${i + 1}`,
        `<p>${l.speaker ? `<strong>${esc(l.speaker)}:</strong> ` : ''}${target(l.text)}<br><span class="nl">${esc(l.translation)}</span></p>`,
      ),
    );
    if (text.glossary.length)
      lines.push(
        item(
          `${c.id}.glossary`,
          `${name} woordenlijst bij de tekst`,
          `<ul>${text.glossary.map((g) => `<li>${target(g.word)} = ${esc(g.meaning)}</li>`).join('')}</ul>`,
        ),
      );
    const exercises = SKILLS.map((skill) => {
      const list = c.exercises.filter((e) => e.skill === skill);
      return (
        `<h4>${SKILL_NAMES[skill]}</h4>` +
        list
          .map((e, i) =>
            item(e.id, `${name} ${SKILL_NAMES[skill].toLowerCase()} ${i + 1}`, exercise(e)),
          )
          .join('')
      );
    });
    return `<section id="h${c.number}" data-chapter="${esc(c.id)}" data-number="${c.number}" data-title="${esc(c.title)}">
<h2>${c.number}. ${esc(c.title)}</h2>
${item(`${c.id}.title`, `${name} titel en leerdoel`, `<p><strong>Leerdoel:</strong> ${esc(c.goal)}</p>`)}
${earlier.length ? `<details><summary>Grammatica die al is uitgelegd</summary><ul>${earlier.map((e) => `<li>${e.number}. ${esc(e.title)}: ${esc(e.lesson.grammar.title)}</li>`).join('')}</ul></details>` : ''}
<h3>Uitleg: ${esc(grammar.title)}</h3>
${grammar.blocks.map((b, i) => item(`${c.id}.grammar.${i + 1}`, `${name} uitleg ${i + 1}`, block(b))).join('\n')}
<h3>Woorden</h3>
${words.join('\n')}
<h3>Tekst: ${target(text.title)}</h3>
<p>${play(text.audio, text.title)}Hele tekst beluisteren</p>
${lines.join('\n')}
<h3>Oefeningen</h3>
${exercises.join('\n')}
<div class="done">
<h3>Hoofdstuk ${c.number} afronden</h3>
<label>Algemene opmerkingen<textarea data-item="${esc(c.id)}.remark" data-where="${name} algemeen" rows="3"></textarea></label>
<label class="check"><input type="checkbox" data-approve="${esc(c.id)}"> Ik heb dit hoofdstuk helemaal gelezen en beluisterd. Met mijn correcties is het goed.</label>
</div>
</section>`;
  };

  const sections = chapters.map(section).join('\n');
  const version = createHash('sha256')
    .update(JSON.stringify([chapters, audio]))
    .digest('hex')
    .slice(0, 12);
  const course = r.course?.manifest.name ?? courseId;
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nakijken: ${esc(course)} ${level}</title>
<style>${CSS}</style>
</head>
<body>
<header>
<h1>Nakijken: ${esc(course)} ${level}</h1>
<p>Deze ${chapters.length} hoofdstukken zijn voor Nederlandstaligen die beginnen met Spaans. Ze zijn met AI geschreven en nog door niemand nagekeken. De stemmen komen uit de computer. Pas na jouw controle komen de hoofdstukken in de app.</p>
<h2>Waar let je op?</h2>
<ul>
<li>Is het Spaans correct, en zou een Spanjaard het zo zeggen?</li>
<li>Klopt het Nederlands, en is de vertaling juist?</li>
<li>Is het goede antwoord echt goed, en zijn de andere keuzes echt fout?</li>
<li>Zijn er nog andere goede antwoorden? Schrijf ze erbij.</li>
<li>Is alle gebruikte grammatica in dit hoofdstuk of eerder uitgelegd?</li>
<li>Klinkt de opname goed?</li>
</ul>
<h2>Zo werkt het</h2>
<ol>
<li>Schrijf je verbetering in het vak naast de tekst. Is iets goed, laat het vak dan leeg.</li>
<li>Vink onderaan elk hoofdstuk aan dat je klaar bent.</li>
<li>Klik op <strong>Correcties opslaan</strong> en stuur het bestand terug. Dat kan ook per hoofdstuk.</li>
</ol>
<p>Ga je later verder? Sla dan eerst op. Met <strong>Correcties openen</strong> haal je het bestand terug, ook op een andere computer.</p>
<div class="who">
<label>Je naam<input id="reviewer" autocomplete="name"></label>
<label>Je niveau Spaans<select id="reviewerLevel"><option value="">Kies…</option><option value="native">Moedertaal</option><option>C2</option><option>C1</option><option>B2</option></select></label>
</div>
<noscript><p><strong>Zet JavaScript aan: zonder werken geluid en opslaan niet.</strong></p></noscript>
</header>
<div class="bar">
<nav aria-label="Hoofdstukken">${chapters.map((c) => `<a href="#h${c.number}" data-link="${esc(c.id)}" title="${esc(c.title)}">${c.number}<span class="tick"></span></a>`).join('')}</nav>
<button type="button" id="save">Correcties opslaan</button>
<label class="open">Correcties openen<input type="file" id="load" accept=".json,application/json"></label>
<span id="status" role="status"></span>
</div>
<main>
${sections}
</main>
<script type="application/json" id="meta">${json({ courseId, level, version })}</script>
<script type="application/json" id="audio">${json(audio)}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
  return { html, version, chapters: chapters.length, problems };
}

const CSS = `
:root{color-scheme:light;--line:#c9ccd1;--soft:#5a6068;--accent:#1f5fa8}
*{box-sizing:border-box}
body{font:16px/1.5 system-ui,sans-serif;color:#1b1e22;background:#fff;margin:0}
header,main{max-width:68rem;margin:0 auto;padding:1rem}
h1{font-size:1.75rem;line-height:1.2}
h2{font-size:1.35rem;margin-top:2rem}
section>h2{border-top:3px solid var(--accent);padding-top:1rem;margin-top:3rem}
h3{font-size:1.1rem;margin-top:2rem}
section{scroll-margin-top:4rem}
p,ul{margin:.25rem 0}
.item{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:1rem;padding:.6rem 0;border-bottom:1px solid var(--line);break-inside:avoid}
.nl,.instruction{color:var(--soft)}
textarea,input:not([type=checkbox]):not([type=file]),select{font:inherit;width:100%;padding:.35rem .5rem;border:1px solid #767c85;border-radius:4px;background:#fff;color:inherit}
textarea{resize:vertical}
textarea.filled{border-color:#8a5a00;background:#fff8e6}
textarea::placeholder{color:#6a7078}
button,.open{font:inherit;padding:.35rem .75rem;border:1px solid var(--accent);border-radius:4px;background:#fff;color:var(--accent);cursor:pointer}
#save{background:var(--accent);color:#fff}
.play{padding:0;width:2rem;height:2rem;margin-right:.25rem}
.play.on{background:var(--accent);color:#fff}
.open{position:relative;overflow:hidden}
.open input{position:absolute;inset:0;opacity:0;cursor:pointer}
:focus-visible,.open:focus-within{outline:3px solid #e08a00;outline-offset:2px}
.bar{position:sticky;top:0;z-index:1;background:#f3f5f8;border-block:1px solid var(--line);padding:.5rem 1rem;display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:center}
nav{display:flex;flex-wrap:wrap;gap:.25rem}
nav a{min-width:2rem;padding:.25rem .5rem;text-align:center;color:var(--accent)}
table{border-collapse:collapse}
td,th{border:1px solid var(--line);padding:.25rem .6rem;text-align:left}
.who{display:flex;flex-wrap:wrap;gap:1rem}
.who label{flex:1 1 14rem}
.done{background:#f3f5f8;padding:.5rem 1rem 1rem;margin-top:1.5rem;break-inside:avoid}
.done h3{margin-top:.5rem}
.check{display:block;margin-top:.75rem}
@media(max-width:40rem){.item{grid-template-columns:1fr;gap:.4rem}}
@media print{.bar,.play{display:none}}
`;

/** Runs in the reviewer's browser; plain JavaScript, no dependencies. */
const SCRIPT = `
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var all = function (q, root) { return Array.from((root || document).querySelectorAll(q)); };
  var meta = JSON.parse($('meta').textContent);
  var audio = JSON.parse($('audio').textContent);
  var key = 'langapp-review-' + meta.courseId + '-' + meta.level + '-' + meta.version;
  var say = function (text) { $('status').textContent = text; };
  var unsaved = false;

  var player = new Audio();
  var playing = null;
  var stop = function () { if (playing) playing.classList.remove('on'); playing = null; player.pause(); };
  player.addEventListener('ended', stop);
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-audio]');
    if (!b) return;
    var again = b === playing;
    stop();
    if (again) return;
    playing = b;
    b.classList.add('on');
    player.src = 'data:audio/ogg;base64,' + audio[b.dataset.audio];
    player.play().catch(function (err) {
      if (err.name === 'AbortError') return;
      stop();
      say('Deze browser kan het geluid niet afspelen. Probeer Firefox of Chrome.');
    });
  });

  var collect = function () {
    return {
      format: 'langapp-review-1',
      courseId: meta.courseId,
      level: meta.level,
      version: meta.version,
      reviewer: $('reviewer').value.trim(),
      reviewerLevel: $('reviewerLevel').value,
      date: new Date().toLocaleDateString('sv-SE'),
      chapters: all('section[data-chapter]').map(function (s) {
        return {
          id: s.dataset.chapter,
          number: Number(s.dataset.number),
          title: s.dataset.title,
          approved: s.querySelector('[data-approve]').checked,
          corrections: all('textarea[data-item]', s)
            .filter(function (t) { return t.value.trim(); })
            .map(function (t) {
              var body = t.parentElement.querySelector('.body');
              return {
                id: t.dataset.item,
                where: t.dataset.where,
                current: body ? body.innerText.replace(/▶/g, '').trim() : '',
                correction: t.value.trim(),
              };
            }),
        };
      }),
    };
  };

  var show = function () {
    all('textarea[data-item]').forEach(function (t) { t.classList.toggle('filled', !!t.value.trim()); });
    all('[data-approve]').forEach(function (c) {
      var a = document.querySelector('[data-link="' + c.dataset.approve + '"]');
      a.querySelector('.tick').textContent = c.checked ? ' ✓' : '';
      if (c.checked) a.setAttribute('aria-label', a.title + ', klaar');
      else a.setAttribute('aria-label', a.title);
    });
  };

  var fill = function (d) {
    $('reviewer').value = d.reviewer || '';
    $('reviewerLevel').value = d.reviewerLevel || '';
    var texts = {};
    var approved = {};
    (d.chapters || []).forEach(function (c) {
      approved[c.id] = c.approved === true;
      (c.corrections || []).forEach(function (x) { texts[x.id] = x.correction; });
    });
    var missing = Object.keys(texts).length;
    all('textarea[data-item]').forEach(function (t) {
      var v = texts[t.dataset.item];
      t.value = v || '';
      if (v) missing--;
    });
    all('[data-approve]').forEach(function (c) { c.checked = !!approved[c.dataset.approve]; });
    show();
    return missing;
  };

  var keep = function () {
    try { localStorage.setItem(key, JSON.stringify(collect())); } catch (e) { /* the file is the copy that counts */ }
  };
  var timer;
  document.addEventListener('input', function (e) {
    if (e.target.id === 'load') return;
    unsaved = true;
    say('Nog niet opgeslagen');
    show();
    clearTimeout(timer);
    timer = setTimeout(keep, 400);
  });

  $('save').addEventListener('click', function () {
    keep();
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(collect(), null, 2)], { type: 'application/json' }));
    a.download = 'correcties-' + meta.courseId + '-' + meta.level + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    unsaved = false;
    say($('reviewer').value.trim() ? 'Opgeslagen in je map Downloads' : 'Opgeslagen in je map Downloads. Je naam is nog niet ingevuld.');
  });

  $('load').addEventListener('change', function () {
    var input = this;
    var file = input.files[0];
    if (!file) return;
    file.text().then(function (text) {
      var d = JSON.parse(text);
      if (d.format !== 'langapp-review-1' || d.courseId !== meta.courseId || d.level !== meta.level) throw new Error('other file');
      if (unsaved && !confirm('Dit vervangt wat je nu hebt ingevuld. Doorgaan?')) return;
      var missing = fill(d);
      keep();
      unsaved = false;
      say(missing ? missing + ' correcties horen bij tekst die er niet meer is.' : d.version !== meta.version ? 'Geopend. Let op: de teksten zijn sindsdien aangepast.' : 'Correcties geopend');
    }).catch(function () { say('Dit is geen bestand met correcties voor dit niveau.'); })
      .then(function () { input.value = ''; });
  });

  window.addEventListener('beforeunload', function (e) { if (unsaved) { keep(); e.preventDefault(); } });
  try { var saved = localStorage.getItem(key); if (saved) { fill(JSON.parse(saved)); say('Je vorige invoer staat er nog'); } } catch (e) { /* start empty */ }
  show();
})();
`;

export function runReviewDoc(
  contentDir: string,
  courseId: string,
  level: string,
  outDir: string,
  out: (s: string) => void = console.log,
): number {
  const { html, version, chapters, problems } = reviewDocument(contentDir, courseId, level);
  if (problems.length) {
    out('No review document made:');
    for (const p of problems) out(`  ${p}`);
    return 1;
  }
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${courseId}-${level}.html`);
  writeFileSync(file, html);
  out(
    `${file}: ${chapters} chapters, version ${version}, ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB`,
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const [level = 'A1', courseId = 'nl-es'] = process.argv.slice(2);
  process.exit(runReviewDoc(join(root, 'content'), courseId, level, join(root, 'review')));
}
