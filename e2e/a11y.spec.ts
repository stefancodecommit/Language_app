/**
 * T117 — accessibility end to end (constitution V, SC-007, quickstart V12):
 *   1. an axe scan of every screen (WCAG 2.0–2.2 A and AA rules),
 *   2. US1 and US2 done with the keyboard only,
 *   3. every screen at 200% zoom without horizontal scrolling or clipped content.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { ElectronApplication, Page } from '@playwright/test';
import { LEVELS } from '@langapp/shared';
import { test, expect, launchApp } from './fixtures/app.js';
import { currentItem, skipSetup } from './helpers.js';

const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');

type Violation = { id: string; help: string; nodes: { target: string[] }[] };

/** Runs axe in the page (evaluate is not subject to the page's CSP). */
async function axeViolations(page: Page): Promise<string[]> {
  await page.evaluate(AXE);
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: { run: (ctx: Document, opts: object) => Promise<{ violations: Violation[] }> };
      }
    ).axe;
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations;
  });
  return violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  );
}

/** No horizontal scrolling and no element whose content is cut off. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1) {
      problems.push(`page scrolls horizontally (${doc.scrollWidth} > ${window.innerWidth})`);
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('main *'))) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.closest('.visually-hidden, svg')) continue;
      // The standard "visually hidden" pattern (1×1 px, clipped), e.g. React Aria's native inputs.
      if (el.clientWidth <= 1 && el.clientHeight <= 1) continue;
      const clips =
        ['hidden', 'clip'].includes(style.overflowX) ||
        ['hidden', 'clip'].includes(style.overflowY);
      if (clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        problems.push(
          `clipped: <${el.tagName.toLowerCase()} class="${el.className}"> in <${el.parentElement?.tagName.toLowerCase()} class="${el.parentElement?.className}"> "${(el.textContent ?? '').trim().slice(0, 40)}" (${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}, overflow ${style.overflowX}/${style.overflowY})`,
        );
      }
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > window.innerWidth + 1) {
        problems.push(
          `sticks out on the right: <${el.tagName.toLowerCase()} class="${el.className}">`,
        );
      }
    }
    return [...new Set(problems)];
  });
}

async function setZoom(app: ElectronApplication, factor: number) {
  await app.evaluate(({ BrowserWindow }, f) => {
    BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(f);
  }, factor);
}

/** Checks the current screen: axe, and the layout at 200% zoom. */
async function checkScreen(app: ElectronApplication, page: Page, name: string) {
  expect(await axeViolations(page), `axe on ${name}`).toEqual([]);
  await setZoom(app, 2);
  await page.waitForTimeout(150);
  expect(await layoutProblems(page), `200% zoom on ${name}`).toEqual([]);
  await setZoom(app, 1);
}

/** Presses Tab until the focused element matches, like a keyboard user would. */
async function tabTo(page: Page, matches: (el: Element) => boolean, what: string) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const ok = await page.evaluate((src) => {
      const el = document.activeElement;
      return el
        ? (new Function('el', `return (${src})(el)`) as (e: Element) => boolean)(el)
        : false;
    }, matches.toString());
    if (ok) return;
  }
  throw new Error(`could not reach ${what} with Tab`);
}

const isButton = (name: string) => {
  const fn = (el: Element) =>
    el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === '__NAME__';
  return new Function('el', `return (${fn.toString().replace('__NAME__', name)})(el)`) as (
    el: Element,
  ) => boolean;
};

/** Answers the item on screen correctly using only the keyboard. */
async function answerByKeyboard(page: Page) {
  const item = await currentItem(page);
  if (item.type === 'multiple-choice') {
    await tabTo(page, (el) => el.getAttribute('type') === 'radio', 'the choices');
    const choices = item.choices!;
    const target = choices.indexOf(item.answers[0]!);
    // React Aria: arrow keys move through the group from the first radio.
    for (let i = 0; i < target; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await tabTo(page, isButton('Controleren'), 'Controleren');
    await page.keyboard.press('Enter');
  } else if (item.type === 'speak') {
    await tabTo(page, isButton('Opname starten'), 'Opname starten');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1200);
    await page.keyboard.press('Enter'); // focus stays on the same button, now "Opname stoppen"
  } else {
    await tabTo(
      page,
      (el) => el.tagName === 'INPUT' && el.getAttribute('type') !== 'radio',
      'the answer field',
    );
    await page.keyboard.type(item.answers[0]!);
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('.feedback-result')).toBeVisible();
}

test('every screen passes axe and works at 200% zoom; US1 and US2 by keyboard only', async ({
  dataDir,
}) => {
  test.setTimeout(300_000);
  const app = await launchApp(dataDir);
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Spraak en uitleg instellen' }),
    ).toBeVisible({
      timeout: 60_000,
    });
    await checkScreen(app, page, 'Setup');

    // Keyboard only from here on (US1).
    await tabTo(page, isButton('Nu overslaan'), 'Nu overslaan');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
    await checkScreen(app, page, 'Oefenen (nieuwe cursus)');

    await tabTo(page, isButton('Zelf een niveau kiezen'), 'Zelf een niveau kiezen');
    await page.keyboard.press('Enter');
    await tabTo(page, isButton('Gemengd oefenen'), 'Gemengd oefenen');
    await page.keyboard.press('Enter');
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    await checkScreen(app, page, 'Oefensessie');
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    for (let i = 1; i <= total; i++) {
      await answerByKeyboard(page);
      if (i === 1) await checkScreen(app, page, 'Oefensessie met feedback');
      // Focus is on the "next" button after feedback.
      await expect(
        page.getByRole('button', {
          name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening',
        }),
      ).toBeFocused();
      await page.keyboard.press('Enter');
    }
    await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
    await checkScreen(app, page, 'Resultaat');

    // US2 by keyboard: start the placement test, answer a block, pause and resume.
    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Oefenen' })
      .focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
    await checkScreen(app, page, 'Oefenen (niveau kiezen)');
    await tabTo(page, isButton('Niveautest opnieuw doen'), 'Niveautest opnieuw doen');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Niveautest' })).toBeVisible();
    await checkScreen(app, page, 'Niveautest');
    for (let i = 0; i < 6; i++) {
      await answerByKeyboard(page);
      await expect(page.getByRole('button', { name: 'Volgende vraag' })).toBeFocused();
      if (i === 2) {
        await tabTo(page, isButton('Pauzeren'), 'Pauzeren');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Verder gaan' })).toBeFocused();
        await checkScreen(app, page, 'Niveautest gepauzeerd');
        await page.keyboard.press('Enter');
        await tabTo(page, isButton('Volgende vraag'), 'Volgende vraag');
      }
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('.placement-status p').first()).toHaveText(/^Blok 2 /);

    // The other screens.
    for (const [link, heading] of [
      ['Voortgang', 'Voortgang'],
      ['Instellingen', 'Instellingen'],
    ] as const) {
      await page
        .getByRole('navigation', { name: 'Hoofdmenu' })
        .getByRole('link', { name: link })
        .focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await checkScreen(app, page, heading);
    }
    await page.getByRole('button', { name: 'Alle gegevens verwijderen' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: /Typ VERWIJDER/ })).toBeFocused();
    await checkScreen(app, page, 'Instellingen (verwijderen bevestigen)');

    await page.getByRole('link', { name: 'Bronnen en licenties' }).click();
    await expect(page.getByRole('region', { name: 'Software' })).toBeVisible();
    await checkScreen(app, page, 'Bronnen');
  } finally {
    await app.close();
  }
});

const DAY = 86_400_000;
const isLink = (name: string) =>
  new Function(
    'el',
    `return el.tagName === 'A' && (el.textContent ?? '').trim() === ${JSON.stringify(name)}`,
  ) as (el: Element) => boolean;

/** The parts of the open chapter, moving through the tabs with the arrow keys. */
async function visitTabs(page: Page, visit: (tab: string) => Promise<void>) {
  await tabTo(page, (el) => el.getAttribute('role') === 'tab', 'the chapter tabs');
  const content: [string, string][] = [
    ['Uitleg', '.lesson-blocks'],
    ['Woorden', '.vocabulary li'],
    ['Tekst', 'button[aria-label="Tekst afspelen"]'],
    ['Oefenen', '[role=tabpanel] button'],
  ];
  for (const [i, [name, shown]] of content.entries()) {
    if (i) await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name })).toBeFocused();
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(shown).first()).toBeVisible();
    await visit(name);
  }
}

test('002: overview, a chapter and a recall exercise pass axe, 200% zoom and keyboard only', async ({
  dataDir,
}) => {
  test.setTimeout(240_000);
  let app = await launchApp(dataDir);
  try {
    let page = await app.firstWindow();
    await expect(page.getByRole('button', { name: 'Nu overslaan' })).toBeVisible({
      timeout: 60_000,
    });
    await tabTo(page, isButton('Nu overslaan'), 'Nu overslaan');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'Cursusoverzicht' })).toBeVisible();
    await tabTo(page, isLink('Cursusoverzicht'), 'Cursusoverzicht');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'A1 – Beginner' })).toBeVisible();
    await checkScreen(app, page, 'Cursusoverzicht');

    await tabTo(page, isLink('Hoofdstuk 1: Kennismaken'), 'chapter 1');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: /Kennismaken/ })).toBeVisible();
    await visitTabs(page, (tab) => checkScreen(app, page, `Hoofdstuk 1 · ${tab}`));

    // The exercises of the chapter, up to and including the result.
    await tabTo(page, isButton('Start oefenen'), 'Start oefenen');
    await page.keyboard.press('Enter');
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    let total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    for (let i = 1; i <= total; i++) {
      await answerByKeyboard(page);
      const next = i === total ? 'Bekijk je resultaat' : 'Volgende oefening';
      await expect(page.getByRole('button', { name: next })).toBeFocused();
      await page.keyboard.press('Enter');
    }
    await expect(page.getByText('Hoofdstuk afgerond!')).toBeVisible();
    await checkScreen(app, page, 'Resultaat van een hoofdstuk');

    // Two days later the words of the chapter come back as recall exercises.
    await app.close();
    app = await launchApp(dataDir, { LANGAPP_CLOCK_OFFSET_MS: String(2 * DAY) });
    page = await app.firstWindow();
    await expect(page.getByRole('link', { name: 'Cursusoverzicht' })).toBeVisible({
      timeout: 60_000,
    });
    await tabTo(page, isButton('Gemengd oefenen'), 'Gemengd oefenen');
    await page.keyboard.press('Enter');
    const mixed = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(mixed).toBeVisible();
    total = Number(/van (\d+)/.exec((await mixed.getAttribute('aria-valuetext'))!)![1]);
    let recalled = false;
    for (let i = 1; i <= total && !recalled; i++) {
      await expect(mixed).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      recalled = (await currentItem(page)).type === 'recall';
      if (recalled) await checkScreen(app, page, 'Woord herhalen');
      await answerByKeyboard(page);
      if (recalled) {
        await expect(page.locator('.feedback-result')).toHaveText(/Goed!/);
        await checkScreen(app, page, 'Woord herhalen met feedback');
      }
      const next = i === total ? 'Bekijk je resultaat' : 'Volgende oefening';
      await expect(page.getByRole('button', { name: next })).toBeFocused();
      await page.keyboard.press('Enter');
    }
    expect(recalled).toBe(true);
  } finally {
    await app.close();
  }
});

const chapterCount = LEVELS.map((l) => `content/nl-es/${l}`)
  .filter((dir) => existsSync(dir))
  .reduce((n, dir) => n + readdirSync(dir).filter((f) => f.endsWith('.json')).length, 0);

test('002: every tab of every chapter passes axe and works at 200% zoom', async ({ dataDir }) => {
  test.setTimeout(240_000);
  const app = await launchApp(dataDir);
  try {
    const page = await app.firstWindow();
    await skipSetup(page);
    await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
    const links = page.locator('.chapter-list').getByRole('link');
    await expect(links).toHaveCount(chapterCount);
    const hrefs = await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
    for (const href of hrefs) {
      await page.goto(href);
      await expect(page.getByRole('tab', { name: 'Uitleg' })).toBeVisible();
      const title = await page.getByRole('heading', { level: 1 }).textContent();
      await visitTabs(page, async (tab) => {
        if (tab === 'Tekst')
          await page.locator('label').filter({ hasText: 'Vertaling tonen' }).click();
        await checkScreen(app, page, `${title} · ${tab}`);
        if (tab === 'Tekst') await page.getByRole('tab', { name: 'Tekst' }).focus();
      });
    }
  } finally {
    await app.close();
  }
});
