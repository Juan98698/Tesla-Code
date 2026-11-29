import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createDevServer } from '../tools/dev-server.mjs';
import { browserExecutable } from './support/runtime.mjs';
import { learningContext } from './support/browser.mjs';
import { installSpeechMock } from './support/speech.mjs';
import { MATH_METHODS, MATH_CONSTANTS } from '../tools/learning-content-audit.mjs';

// The application server avoids invoking IDE instrumentation in the serve CLI.
// The tutor is deliberately a local stub: these tests never consume an API quota.
const server = createDevServer({
  root: process.cwd(),
  handle: async () => Response.json({ ready: false }),
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const catalog = JSON.parse(readFileSync('content/learning/javascript-guides.json', 'utf8'));
const concepts = JSON.parse(readFileSync('content/learning/javascript-concepts.json', 'utf8'));
const algorithmConcepts = JSON.parse(
  readFileSync('content/learning/algoritmia-concepts.json', 'utf8'),
);
let browser;
const stored = (page) => page.evaluate(() => localStorage.getItem('teslacode:progress:v2'));
try {
  browser = await chromium.launch({ executablePath: browserExecutable(), args: ['--no-sandbox'] });
  for (const width of [1440, 390, 320]) {
    const context = await learningContext(browser, {
      viewport: { width, height: 960 },
      reducedMotion: 'reduce',
      colorScheme: 'dark',
    });
    await context.addInitScript(installSpeechMock);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const lessonRequests = [];
    const guideRequests = [];
    const algorithmRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('/content/lessons/fundamentos/'))
        lessonRequests.push(request.url());
      if (request.url().includes('/content/learning/javascript-guides.json'))
        guideRequests.push(request.url());
      if (request.url().includes('/content/learning/algoritmia-concepts.json'))
        algorithmRequests.push(request.url());
    });
    await page.goto(origin + '/#/practica');
    await page.getByRole('button', { name: 'Aprender por temas', exact: true }).waitFor();
    const before = await stored(page);
    if (width === 1440)
      await page.route('**/content/learning/javascript-concepts.json?*', (route) => route.abort(), {
        times: 1,
      });
    await page.getByRole('button', { name: 'Aprender por temas', exact: true }).press('Enter');
    if (width === 1440) {
      await page.getByRole('button', { name: 'Reintentar índice' }).click();
    }
    await page.getByRole('heading', { name: 'La consola y console.log()', exact: true }).waitFor();
    const play = page.locator('#lesson-audio [data-audio-play]');
    assert.equal(await play.isEnabled(), true);
    await play.press('Enter');
    assert.ok(await page.evaluate(() => __speech.current.text.length > 0));
    await page.locator('#lesson-audio [data-audio-stop]').click();
    const search = page.getByLabel('Buscar un tema de JavaScript');
    assert.deepEqual(
      await page
        .locator('[data-topic-group]')
        .evaluateAll((groups) => groups.map((group) => group.dataset.topicGroup)),
      concepts.groups.map((group) => group.id),
    );
    assert.deepEqual(
      await page
        .locator('[data-topic-nav] a')
        .evaluateAll((links) => links.map((link) => link.dataset.topic)),
      concepts.groups.flatMap((group) => group.topics.map((topic) => topic.id)),
    );
    assert.equal(
      await page
        .locator('[data-topic-group="matematicas"] > summary')
        .innerText()
        .then((s) => s.includes('Opcional')),
      true,
    );
    for (const [query, id] of [
      ['.reduce', 'reduce'],
      ['.map()', 'map'],
      ['.filter', 'filter'],
      ['colas', 'colas'],
      ['pilas', 'pilas'],
      ['Object.entries()', 'consulta-claves-valores'],
      ['let', 'let'],
      ['?.', 'consulta-opcional-nullish'],
      ['encapsulacion', 'encapsulacion'],
      ['SOLID', 'solid-dip'],
      ['.includes', 'consulta-includes'],
      ['Map.prototype.entries()', 'consulta-entries-iteradores'],
      ['math. random', 'consulta-math-random'],
      ['math floor', 'consulta-math-redondeos'],
      ['Math.ceil()', 'consulta-math-redondeos'],
      ['Math.trunc()', 'consulta-math-redondeos'],
      ['Math.PI', 'consulta-math-angulos'],
      ['Math.sumPrecise', 'consulta-math-suma-precisa'],
    ]) {
      await search.fill(query);
      await page.locator(`nav[data-topic-nav] a[data-topic="${id}"]`).waitFor();
    }
    await search.fill('.map()');
    await search.press('Enter');
    await page.getByRole('heading', { name: 'map() · transformar cada elemento' }).waitFor();
    const demo = page.locator('article .code-example').first();
    await demo.locator(':scope > summary').click();
    await demo.getByRole('button', { name: 'Ejecutar código' }).click();
    await demo.locator('.console-output').getByText('8,14 4,7', { exact: true }).waitFor();
    const repair = page.locator('[data-topic-exercise="map-guided"]');
    await repair.getByRole('button', { name: 'Comprobar ejercicio' }).click();
    await repair.locator('.practice-feedback.bad').waitFor();
    const map = concepts.groups
      .flatMap((group) => group.topics)
      .find((topic) => topic.id === 'map');
    await repair.locator('.code-editor').fill(map.body.guided.solution);
    await repair.getByRole('button', { name: 'Comprobar ejercicio' }).click();
    await repair.locator('.practice-feedback.ok').waitFor();
    if (width === 390) {
      await search.fill('let');
      await page.locator('nav[data-topic-nav] a[data-topic="let"]').click();
      const activity = page.locator('[data-topic-exercise="let-guided"]');
      const editor = activity.locator('.code-editor');
      const check = activity.getByRole('button', { name: 'Comprobar ejercicio' });
      await editor.fill('const inicial = 4;\nconst llegada = 2;\nlet cajas = 6;\nconsole.log(6);');
      await check.click();
      await activity.locator('.practice-feedback.bad').waitFor();
      const boxes = concepts.groups
        .flatMap((group) => group.topics)
        .find((topic) => topic.id === 'let');
      await editor.fill(boxes.body.guided.solution);
      await check.click();
      await activity.locator('.practice-feedback.ok').waitFor();
    }
    if (width === 1440) {
      for (const [query, id, output] of [
        ['encapsulacion', 'encapsulacion', 'true true false\n0\n'],
        ['SOLID', 'solid-dip', 'Ciclos\n'],
      ]) {
        await search.fill(query);
        await page.locator('nav[data-topic-nav] a[data-topic="' + id + '"]').click();
        await demo.locator(':scope > summary').click();
        await demo.getByRole('button', { name: 'Ejecutar código' }).click();
        await page.waitForFunction(
          (text) =>
            document.querySelector('article .code-example .console-output')?.textContent === text,
          output,
        );
      }
    }
    assert.equal(await stored(page), before);
    assert.deepEqual(lessonRequests, []);
    assert.deepEqual(guideRequests, []);
    if (width === 390) {
      await search.fill('for');
      await search.press('Enter');
      await page.getByRole('heading', { name: 'Ciclo for y sus variantes', exact: true }).waitFor();
      const comparisons = page.getByRole('region', { name: 'Cuándo elegir otra opción' });
      for (const id of ['for-of', 'consulta-for-in', 'consulta-for-each']) {
        await comparisons.locator(`a[data-topic="${id}"]`).waitFor();
      }

      const example = page.locator('#lesson > section').filter({
        has: page.getByRole('heading', {
          name: 'for…in · leer nombres de propiedades',
          exact: true,
        }),
      });
      await example.locator('.code-example > summary').click();
      await example.getByRole('button', { name: 'Ejecutar código' }).click();
      await example
        .locator('.console-output')
        .getByText('Norte 2 Sur 0', { exact: true })
        .waitFor();

      const activity = page.locator('[data-topic-exercise="for-agenda-foreach"]');
      const practice = concepts.groups
        .flatMap((group) => group.topics)
        .find((topic) => topic.id === 'for').body.practices[0];
      await activity.locator('.code-editor').fill(practice.solution);
      await activity.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await activity.locator('.practice-feedback.ok').waitFor();
      await activity.locator('.code-editor').fill(practice.solution + '\n// agenda propia');
      assert.deepEqual(guideRequests, []);
      await comparisons.locator('a[data-topic="consulta-for-each"]').press('Enter');
      await page.locator('[data-topic-exercise="consulta-for-each-guided"]').waitFor();
      await page.getByRole('region', { name: 'Cuándo elegir otra opción' }).waitFor();
      await search.fill('for');
      await search.press('Enter');
      await activity.locator('.code-editor').waitFor();
      assert.match(await activity.locator('.code-editor').inputValue(), /agenda propia/);
      assert.equal(await stored(page), before);
    }
    for (const [query, id, step] of [
      ['.includes()', 'consulta-includes', 'guided'],
      ['Array.prototype.entries()', 'consulta-entries-iteradores', 'challenge'],
    ]) {
      await search.fill(query);
      await page.locator(`nav[data-topic-nav] a[data-topic="${id}"]`).click();
      const card = page.locator(`[data-topic-exercise="${id}-${step}"]`);
      await card
        .locator('.code-editor')
        .fill(catalog.guides.find((guide) => guide.id === id)[step].solution);
      await card.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await card.locator('.practice-feedback.ok').waitFor();
      assert.equal(await stored(page), before);
    }

    // Run the actual browser implementation, including operations absent in Node.
    // Never replace Math.random or Math.sumPrecise with a testing implementation.
    const supported = await page.evaluate(() =>
      Object.getOwnPropertyNames(Math).filter((name) => typeof Math[name] === 'function'),
    );
    if (width === 1440) {
      assert.deepEqual(
        supported.filter((name) => !MATH_METHODS.includes(name)),
        [],
        'unreviewed Math method',
      );
      assert.deepEqual(
        (
          await page.evaluate(() =>
            Object.getOwnPropertyNames(Math).filter((name) => typeof Math[name] === 'number'),
          )
        ).sort(),
        [...MATH_CONSTANTS].sort(),
      );
      assert.ok(
        supported.includes('sumPrecise'),
        'the browser suite must exercise real sumPrecise',
      );
    }
    const selectedGuides =
      width === 1440
        ? catalog.guides
        : catalog.guides.filter((guide) =>
            [
              'consulta-math-random',
              'consulta-array-cambios',
              'consulta-desestructuracion',
              'consulta-temporizadores',
              'consulta-regexp',
              'consulta-elegir-recorrido',
            ].includes(guide.id),
          );
    for (const guide of selectedGuides) {
      await search.fill(guide.title);
      await page.locator(`nav[data-topic-nav] a[data-topic="${guide.id}"]`).click();
      await page.getByRole('heading', { name: guide.title, exact: true }).waitFor();
      const examples = [guide.example, ...(guide.examples ?? [])];
      for (const [index, exampleData] of examples.entries()) {
        const panel = page.locator('.code-example').nth(index);
        await panel.locator(':scope > summary').click();
        const run = panel.getByRole('button', { name: 'Ejecutar código', exact: true });
        await run.click();
        await page.waitForFunction((button) => !button.disabled, await run.elementHandle());
        assert.equal(await panel.locator('.console-error').isVisible(), false, guide.id);
        const output = (await panel.locator('.console-output').innerText()).trim();
        if (exampleData.verification) {
          assert.ok(output.length, guide.id);
          const value = Number(output);
          assert.ok(value >= 0 && value < 1 && Number.isFinite(value), output);
        } else if (exampleData.sample)
          assert.ok(
            output.endsWith('Resultado devuelto: ' + JSON.stringify(exampleData.sample.expected)),
            guide.id + ': ' + output,
          );
        else assert.equal(output, exampleData.stdout.trim(), guide.id);
      }
      const activities = [
        ...['guided', 'bug', 'challenge'].map((step) => ({
          ...guide[step],
          id: `${guide.id}-${step}`,
        })),
        ...(guide.practices ?? []),
      ];
      for (const activity of activities) {
        const card = page.locator(`[data-topic-exercise="${activity.id}"]`);
        if (activity.id.endsWith('-bug')) {
          await card.locator('.code-editor').fill(activity.starter);
          await card.getByRole('button', { name: 'Comprobar ejercicio' }).click();
          await card.locator('.practice-feedback.bad').waitFor();
        }
        await card.locator('.code-editor').fill(activity.solution);
        await card.getByRole('button', { name: 'Comprobar ejercicio' }).click();
        await card.locator('.practice-feedback.ok').waitFor();
      }
      await page
        .locator('.topic-reasoning textarea')
        .fill('Elijo según el retorno y conservo las entradas cuando lo pide el contrato.');
      assert.equal(await stored(page), before);
      console.log(`✓ ${guide.id}: ejemplos y casos reales a ${width}px.`);
    }
    console.log(
      `✓ Consulta editorial: ${selectedGuides.length} fichas a ${width}px, sin créditos de la ruta.`,
    );
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    for (const theme of ['dark', 'light']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
      const violations = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector('[data-topic-learning]'), {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
          })
        ).violations.map((item) => item.id),
      );
      assert.deepEqual(violations, [], `${width}px ${theme}: contrato, razonamiento e índice`);
    }
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    await search.fill('ternario');
    await page.locator('nav[data-topic-nav] a[data-topic="consulta-ternario"]').press('Enter');
    await page
      .getByRole('heading', { name: 'Operador ternario: elegir un valor con ? :', exact: true })
      .waitFor();
    assert.match(page.url(), /#\/practica\/javascript\/temas\/consulta-ternario$/);
    assert.equal(await play.isEnabled(), true);
    const exercise = page.locator('[data-topic-exercise="consulta-ternario-guided"]');
    await exercise.locator('.code-editor').fill('const edad = 18;\nconsole.log("mi borrador");');
    await page
      .locator('.topic-reasoning textarea')
      .fill('Escojo el valor según la frontera de edad.');
    await exercise.getByRole('button', { name: 'Comprobar ejercicio' }).click();
    await exercise.locator('.practice-feedback.bad').waitFor();
    await exercise.getByRole('button', { name: 'Necesito una pista' }).click();
    await exercise.locator('.practice-hint:not([hidden])').waitFor();
    await search.fill('nada coincide');
    await page
      .getByText('No hay coincidencias. Prueba otro término o borra la búsqueda.')
      .waitFor();
    assert.match(await exercise.locator('.code-editor').inputValue(), /mi borrador/);
    assert.equal(
      await page.locator('.topic-reasoning textarea').inputValue(),
      'Escojo el valor según la frontera de edad.',
    );
    await search.fill('forEach');
    await page.locator('nav[data-topic-nav] a[data-topic="consulta-for-each"]').click();
    await page
      .getByRole('heading', { name: 'forEach: una acción por cada elemento', exact: true })
      .waitFor();
    await search.fill('ternario');
    await page.locator('nav[data-topic-nav] a[data-topic="consulta-ternario"]').click();
    await exercise.waitFor();
    assert.match(await exercise.locator('.code-editor').inputValue(), /mi borrador/);
    await exercise.locator('.code-editor').fill(catalog.guides[0].guided.solution);
    await exercise.getByRole('button', { name: 'Comprobar ejercicio' }).click();
    await exercise.locator('.practice-feedback.ok').waitFor();
    assert.equal(await stored(page), before);

    // A prepared fault has a useful explanation; free execution does not award XP.
    const bug = page.locator('[data-topic-exercise="consulta-ternario-bug"]');
    await bug.locator('.code-editor').fill('const edad = 18;\nedad = 20;');
    await bug.getByRole('button', { name: 'Ejecutar código' }).click();
    await bug.locator('.console-error:not([hidden])').waitFor();
    assert.match(await bug.locator('.console-error').innerText(), /declaración con let/);

    // A direct URL survives reload and cannot complete the protected source lesson.
    await page.reload();
    await exercise.waitFor();
    assert.equal(
      await page.locator('.topic-reasoning textarea').inputValue(),
      'Escojo el valor según la frontera de edad.',
    );
    assert.equal(
      await exercise.locator('.code-editor').inputValue(),
      catalog.guides[0].guided.solution,
    );
    await page.getByRole('link', { name: 'Ver lección de referencia →' }).click();
    await page
      .getByText(
        'Completa la práctica y la comprobación de los pasos previos para desbloquear esta lección.',
      )
      .waitFor();
    assert.equal(await stored(page), before);
    await page.goto(origin + '/#/practica/javascript/temas/js-cambios-con-let');
    await page.getByRole('heading', { name: 'let y reasignación', exact: true }).waitFor();
    assert.match(page.url(), /\/temas\/let$/);
    await page.getByRole('button', { name: 'Siguiente momento' }).click();
    await page.getByText('2 de 4 · Salida: 2', { exact: true }).waitFor();
    const example = page.locator('.code-example').first();
    await example.locator(':scope > summary').click();
    await example.locator('.example-prediction textarea').fill('visitas cambia de 2 a 3');
    await example.getByRole('button', { name: 'Ejecutar código' }).click();
    await page.waitForFunction(
      () => document.querySelector('.code-example .console-output')?.textContent === '2\n3\n',
    );
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    for (const theme of ['dark', 'light']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
      const violations = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector('[data-topic-learning]'), {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
          })
        ).violations.map((item) => ({
          id: item.id,
          targets: item.nodes.map((node) => node.target),
        })),
      );
      assert.deepEqual(violations, [], `${width}px ${theme}: ${JSON.stringify(violations)}`);
    }
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      true,
      `${width}px sin desbordamiento horizontal`,
    );
    await page.screenshot({ path: `coverage/topics-${width}.png`, fullPage: false });
    await page.getByRole('button', { name: 'Retos y simuladores', exact: true }).click();
    await page.getByRole('button', { name: 'Aprender por temas', exact: true }).click();
    await example.waitFor();
    await example.locator(':scope > summary').click();
    assert.equal(
      await example.locator('.example-prediction textarea').inputValue(),
      'visitas cambia de 2 a 3',
    );
    assert.equal(await stored(page), before);
    await page.goto(origin + '/#/practica/javascript/temas/js-recursion-y-arbol');
    await page
      .getByRole('heading', {
        name: 'Recursión y caso base',
        exact: true,
      })
      .waitFor();
    assert.equal(await play.isEnabled(), true);
    await play.press('Enter');
    assert.ok(await page.evaluate(() => __speech.current.text.length > 0));
    const cancels = await page.evaluate(() => __speech.cancels);
    await page.getByLabel('Buscar un tema de JavaScript').fill('let');
    await page.locator('nav[data-topic-nav] a[data-topic="let"]').click();
    await page.getByRole('heading', { name: 'let y reasignación', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => __speech.current), undefined);
    assert.ok(await page.evaluate((before) => __speech.cancels > before, cancels));
    assert.deepEqual(algorithmRequests, []);
    const libraries = page.getByRole('navigation', { name: 'Rutas para aprender por temas' });
    const openAlgorithms = libraries.getByRole('link', { name: 'Algoritmia con JavaScript' });
    const index = page.locator('.topic-index');
    const indexToggle = index.locator(':scope > summary');
    await indexToggle.press('Enter');
    assert.equal(await index.evaluate((details) => details.open), false);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await openAlgorithms.evaluate((link) => link === document.activeElement), true);
    if (width === 1440) {
      await page
        .getByRole('heading', { name: 'let y reasignación', exact: true })
        .evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
      assert.equal(
        await openAlgorithms.evaluate((link) => {
          const bounds = link.getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= innerHeight;
        }),
        true,
        'El selector de rutas sigue a la vista al bajar por la ficha con el índice plegado.',
      );
    }
    if (width === 390) {
      await page.keyboard.press('Enter');
      await page
        .getByRole('heading', { name: 'Entradas, reglas y resultado', exact: true })
        .waitFor();
      assert.equal(algorithmRequests.length, 1);
      assert.equal(await openAlgorithms.getAttribute('aria-current'), 'page');
      const findAlgorithm = page.getByLabel('Buscar un tema de Algoritmia');
      await findAlgorithm.fill('BFS');
      await findAlgorithm.press('Enter');
      await page
        .getByRole('heading', { name: 'BFS por niveles y distancia en aristas', exact: true })
        .waitFor();
      assert.match(page.url(), /\/algoritmia\/temas\/bfs$/);

      const preview = page.locator('.code-example').first();
      await preview.locator(':scope > summary').click();
      await preview.getByRole('button', { name: 'Ejecutar código' }).click();
      await preview.locator('.console-output').getByText('[0,1,1,2,-1]', { exact: true }).waitFor();
      const practice = page.locator('[data-topic-exercise="bfs-challenge"]');
      const solution = algorithmConcepts.groups
        .flatMap((group) => group.topics)
        .find((topic) => topic.id === 'bfs').body.challenge.solution;
      await practice.locator('.code-editor').fill(solution);
      await practice.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await practice.locator('.practice-feedback.ok').waitFor();
      await practice.locator('.code-editor').fill(solution + '\n// mi consulta de grafos');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.equal(await stored(page), before);

      await page.getByRole('link', { name: 'Ver lección de referencia →' }).click();
      await page
        .getByText(
          'Completa la práctica y la comprobación de los pasos previos para desbloquear esta lección.',
        )
        .waitFor();
      await page.goto(origin + '/#/practica/algoritmia/temas/gr-bfs');
      await practice.locator('.code-editor').waitFor();
      assert.match(page.url(), /\/algoritmia\/temas\/bfs$/);
      assert.match(await practice.locator('.code-editor').inputValue(), /mi consulta de grafos/);

      await findAlgorithm.fill('Fenwick');
      await findAlgorithm.press('Enter');
      await page
        .getByRole('heading', { name: 'Fenwick para prefijos con actualizaciones', exact: true })
        .waitFor();
      const trace = page.getByRole('region', { name: 'Recorrido del ejemplo original' });
      await trace
        .getByRole('status')
        .getByText(/1 de 4.*bit/)
        .waitFor();
      await trace.getByRole('button', { name: 'Siguiente momento' }).press('Enter');
      await trace
        .getByRole('status')
        .getByText(/2 de 4.*dos primeros datos/)
        .waitFor();
      await trace.getByRole('button', { name: 'Anterior', exact: true }).press('Enter');
      await trace
        .getByRole('status')
        .getByText(/1 de 4/)
        .waitFor();

      const comparison = page.locator('#lesson > section').filter({
        has: page.getByRole('heading', {
          name: 'Mismo cambio en prefijos simples y en Fenwick',
          exact: true,
        }),
      });
      await comparison.locator('.code-example > summary').click();
      await comparison.getByRole('button', { name: 'Ejecutar código' }).click();
      await comparison
        .locator('.console-output')
        .getByText('[4,[3,4],[17,[6,4]]]', { exact: true })
        .waitFor();
      const guided = page.locator('[data-topic-exercise="fenwick-guided"]');
      await guided.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await guided.locator('.practice-feedback.bad').waitFor();
      const fenwick = algorithmConcepts.groups
        .flatMap((group) => group.topics)
        .find((topic) => topic.id === 'fenwick');
      await guided.locator('.code-editor').fill(fenwick.body.guided.solution);
      await guided.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await guided.locator('.practice-feedback.ok').waitFor();
      await guided
        .getByText(/Lecturas observadas 2 de 2 permitidas/)
        .first()
        .waitFor();
      const challenge = page.locator('[data-topic-exercise="fenwick-challenge"]');
      await challenge.locator('.code-editor').fill(fenwick.body.challenge.solution);
      await challenge.getByRole('button', { name: 'Comprobar ejercicio' }).click();
      await challenge.locator('.practice-feedback.ok').waitFor();
      await challenge
        .getByText(/Lecturas observadas 6 de 6 permitidas/)
        .first()
        .waitFor();
      assert.equal(await stored(page), before);
      await libraries.getByRole('link', { name: 'Fundamentos con JavaScript' }).press('Enter');
      await page
        .getByRole('heading', { name: 'La consola y console.log()', exact: true })
        .waitFor();
      assert.equal(await stored(page), before);

      await page.goto(origin + '/#/leccion/algoritmia/tm-contrato/aprender');
      await page.getByRole('link', { name: 'Explorar este tema en el Laboratorio →' }).click();
      await page
        .getByRole('heading', { name: 'Entradas, reglas y resultado', exact: true })
        .waitFor();
      assert.match(page.url(), /\/algoritmia\/temas\/contrato$/);
      console.log(
        '✓ Algoritmia por temas: búsqueda, consola, casos, borradores y acceso a Tesla Metro.',
      );
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `✓ Aprender por temas: navegación, consola real, borradores, límites y WCAG a ${width}px.`,
    );
  }

  const older = await learningContext(browser, {
    viewport: { width: 390, height: 960 },
    reducedMotion: 'reduce',
  });
  await older.addInitScript(() =>
    Object.defineProperty(Math, 'sumPrecise', { value: undefined, configurable: true }),
  );
  await older.addInitScript(installSpeechMock);
  const page = await older.newPage();
  await page.goto(origin + '/#/practica/javascript/temas/consulta-math-suma-precisa');
  await page.getByText('Este navegador no ofrece Math.sumPrecise().', { exact: false }).waitFor();
  assert.equal(await page.locator('[data-topic-exercise]').count(), 0);
  await page.locator('#lesson-audio [data-audio-play]').click();
  assert.ok(await page.evaluate(() => __speech.current.text.trim()));
  await older.close();
  console.log(
    '✓ Math sin sumPrecise: aviso, teoría y audio disponibles; ninguna sustitución silenciosa.',
  );
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
