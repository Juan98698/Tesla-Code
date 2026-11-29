import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  topicIndex,
  filterTopics,
  guideErrors,
  javascriptErrorHelp,
  topicHref,
} from '../js/domain/topics.js';
import { indexRoute, accessState } from '../js/domain/curriculum.js';
import {
  mountTopicLearning,
  mountTopicExercise,
  mountWalkthrough,
  mountTopicReasoning,
} from '../js/features/topic-learning.js';
import { javascriptExerciseErrors } from '../js/domain/javascript-exercise.js';
import { prepareBindingCases } from '../js/domain/javascript-contract.js';
import { runJavaScriptAsync } from './support/javascript.mjs';
import { installDOM, until, change, submit } from './support/dom.mjs';
import { installSpeechMock } from './support/speech.mjs';
import {
  mathCoverageErrors,
  mathReferences,
  MATH_METHODS,
  MATH_CONSTANTS,
  editorialCoverageErrors,
  conceptCatalogErrors,
  codeEvidence,
} from '../tools/learning-content-audit.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const route = indexRoute(read('content/curriculum/fundamentos.json'));
const catalog = read('content/learning/javascript-guides.json');
const concepts = read('content/learning/javascript-concepts.json');
const algorithmRoute = indexRoute(read('content/curriculum/algoritmia.json'));
const algorithmConcepts = read('content/learning/algoritmia-concepts.json');
const context = (topic) => ({
  routes: [route],
  state: { completed: [], xp: 100, bookmarks: ['fundamentos/js-tu-primer-programa'] },
  topic,
});
const options = {
  runnerFactory: () => ({
    cancel() {},
    dispose() {},
    async run(job) {
      return {
        version: 'prueba de interfaz',
        results: job.cases.map((item) => ({
          name: item.name,
          stdout: 'resultado\n',
          passed: true,
          expected: 'resultado',
          actual: 'resultado',
        })),
      };
    },
  }),
};
const dependencies = {
  loadConcepts: async () => concepts,
  loadGuides: async () => catalog,
  exerciseOptions: options,
};

test('method signatures and structure names find their actual lessons without requiring title wording', () => {
  const topics = topicIndex(concepts);
  for (const [query, id] of [
    ['.map', 'map'],
    ['.reduce()', 'reduce'],
    ['método .filter', 'filter'],
    ['Array.prototype.map()', 'map'],
    ['Object.entries()', 'consulta-claves-valores'],
    ['colas', 'colas'],
    ['queues', 'colas'],
    ['pilas', 'pilas'],
    ['.includes()', 'consulta-includes'],
    ['Array.prototype.includes', 'consulta-includes'],
    ['String.prototype.includes()', 'consulta-includes'],
    ['Array.prototype.entries()', 'consulta-entries-iteradores'],
    ['Map.prototype.entries', 'consulta-entries-iteradores'],
    ['.entries', 'consulta-claves-valores'],
    ['.entries', 'consulta-entries-iteradores'],
  ])
    assert.ok(
      filterTopics(topics, query).some((topic) => topic.id === id),
      query,
    );
  assert.equal(filterTopics(topics, '.map')[0].id, 'map');
  assert.deepEqual(
    filterTopics(topics, '.map').map((topic) => topic.id),
    ['map'],
  );
  assert.deepEqual(
    filterTopics(topics, '').map((topic) => topic.id),
    topics.map((topic) => topic.id),
  );
  assert.equal(filterTopics(topics, 'función inexistente').length, 0);
  assert.equal(filterTopics(topics, '??')[0].id, 'consulta-opcional-nullish');
  assert.equal(filterTopics(topics, '===')[0].id, 'comparacion');
  assert.equal(filterTopics(topics, '||')[0].id, 'logicos');
  assert.equal(filterTopics(topics, '=>')[0].id, 'flecha');
  for (const [query, id] of [
    ['for', 'for'],
    ['for of', 'for-of'],
    ['for...in', 'consulta-for-in'],
    ['for each', 'consulta-for-each'],
    ['Array.prototype.forEach()', 'consulta-for-each'],
    ['.findLastIndex()', 'find'],
    ['Promise.race()', 'componer-promesas'],
  ])
    assert.equal(filterTopics(topics, query)[0]?.id, id, query);
  assert.ok(filterTopics(topics, 'SOLID').some((entry) => entry.id === 'solid-dip'));
});

test('the concept catalogue is sequential, covers every published lesson and has independent theory', () => {
  const before = JSON.stringify(route);
  const entries = topicIndex(concepts);
  assert.deepEqual(conceptCatalogErrors(concepts, route, catalog.guides), []);
  assert.deepEqual(guideErrors(catalog.guides, route), []);
  assert.equal(entries.filter((entry) => entry.guide).length, 33);
  assert.equal(Object.keys(concepts.aliases).length, 78);
  assert.equal(entries.find((entry) => entry.id === 'consulta-math-hiperbolicas').optional, true);
  assert.equal(entries.find((entry) => entry.id === 'solid-dip').optional, true);
  assert.equal(filterTopics(entries, 'TERNARIO')[0].id, 'consulta-ternario');
  assert.equal(filterTopics(entries, 'forEach')[0].id, 'consulta-for-each');
  assert.ok(filterTopics(entries, 'Condicionál if').some((topic) => topic.id === 'if-else'));
  assert.equal(topicHref('consulta-switch'), '#/practica/javascript/temas/consulta-switch');
  assert.equal(accessState(route, 'js-decisiones', new Set()).status, 'locked');
  assert.equal(JSON.stringify(route), before);
  const broken = structuredClone(concepts);
  const methods = broken.groups.find((group) => group.id === 'metodos-de-arreglos').topics;
  const mapIndex = methods.findIndex((topic) => topic.id === 'map');
  const forEachIndex = methods.findIndex((topic) => topic.id === 'consulta-for-each');
  [methods[mapIndex], methods[forEachIndex]] = [methods[forEachIndex], methods[mapIndex]];
  const lookup = methods[mapIndex];
  lookup.requires = lookup.requires.filter((base) => base !== 'map');
  const { examples } = methods[forEachIndex].body;
  examples.push(examples[0]);
  const loops = broken.groups.find((group) => group.id === 'ciclos').topics;
  const calendar = loops.find((topic) => topic.id === 'for');
  calendar.alternatives.push({ id: 'missing', when: 'Otro tema' });
  loops[0].alternatives.push(loops[0].alternatives[0]);
  broken.groups[0].topics[0].requires.push('solid-dip');
  delete broken.groups[0].topics[0].body.experiment;
  delete broken.aliases['js-cambios-con-let'];
  broken.aliases['js-datos-con-const'] = 'let';
  const errors = conceptCatalogErrors(broken, route, catalog.guides);
  assert.ok(errors.some((error) => /fuera de secuencia/.test(error)));
  assert.ok(
    errors.includes('Base de ficha especializada fuera de secuencia: consulta-for-each → map'),
  );
  assert.ok(errors.includes('Ejemplo complementario inválido o repetido: map/map-contraste'));
  assert.ok(errors.includes('Comparación sin destino válido o repetida: for'));
  assert.ok(errors.includes('Comparación sin destino válido o repetida: while'));
  assert.ok(errors.some((error) => /Ficha sin teoría/.test(error)));
  assert.ok(errors.some((error) => /sin concepto de referencia/.test(error)));
  assert.ok(errors.some((error) => /Redirección inválida/.test(error)));
  assert.ok(guideErrors([{ id: route.lessons[0].id, after: 'missing' }], route).length >= 8);
});

const runTopicCase = (activity, code, item) =>
  runJavaScriptAsync(code, item, false, activity.entrypoint, activity.bindings, activity.syntax);

test('Algoritmia covers the published Tesla Metro sequence with runnable examples and variable exercises', async () => {
  assert.deepEqual(conceptCatalogErrors(algorithmConcepts, algorithmRoute, []), []);
  const topics = topicIndex(algorithmConcepts);
  assert.equal(topicHref('bfs', 'algoritmia'), '#/practica/algoritmia/temas/bfs');
  assert.equal(filterTopics(topics, 'búsqueda lineal')[0].id, 'busqueda-lineal');
  assert.equal(filterTopics(topics, 'A*')[0].id, 'a-estrella');
  assert.equal(filterTopics(topics, 'coin change')[0].id, 'cambio-de-monedas');

  for (const { id, body } of topics) {
    for (const example of [body.example, ...(body.examples ?? [])]) {
      const sample = { name: example.id ?? id, stdout: example.stdout };
      const { result } = await runJavaScriptAsync(example.code, sample);
      assert.equal(result.passed, true, sample.name + ' ' + JSON.stringify(result));
    }

    for (const activity of [body.challenge, body.guided, body.bug].filter(Boolean)) {
      assert.deepEqual(javascriptExerciseErrors(activity), [], id);
      assert.ok(new Set(activity.cases.map((item) => JSON.stringify(item.args))).size >= 2, id);
      assert.ok(new Set(activity.cases.map((item) => JSON.stringify(item.expected))).size >= 2, id);
      let starterRejected = false;
      for (const item of activity.cases) {
        const { result } = await runTopicCase(activity, activity.solution, item);
        assert.equal(result.passed, true, id + '/' + item.name + ' ' + JSON.stringify(result));
        if (!starterRejected) {
          try {
            starterRejected = !(await runTopicCase(activity, activity.starter, item)).result.passed;
          } catch (error) {
            assert.match(error.message, /estructuras del contrato|métodos del contrato/, id);
            starterRejected = true;
          }
        }
      }
      assert.ok(starterRejected, id + ': el código inicial debe necesitar trabajo');
    }
  }
});

test('advanced Algoritmia topics include a guided progression and a separate comparative example', () => {
  const topics = new Map(topicIndex(algorithmConcepts).map((topic) => [topic.id, topic.body]));
  const priorities = [
    'rotaciones-avl',
    'kmp',
    'fenwick',
    'flujo-residual',
    'dijkstra',
    'dividir-y-combinar',
    'memoizacion',
    'tabulacion',
    'mochila',
    'cambio-de-monedas',
    'subsecuencia-comun',
    'distancia-de-edicion',
    'rutas-en-rejilla',
    'intervalos-dp',
  ];
  for (const id of priorities) {
    const body = topics.get(id);
    assert.ok(body.walkthrough.length >= 4, id);
    assert.ok(new Set(body.walkthrough.map((step) => step.line)).size >= 3, id);
    assert.ok(body.examples.length, id);
    assert.notEqual(body.guided.entrypoint, body.challenge.entrypoint, id);
    assert.ok(
      body.challenge.cases.some((item) => item.entrypoint),
      id,
    );
  }
  const malformed = structuredClone(algorithmConcepts);
  const avl = topicIndex(malformed).find((topic) => topic.id === 'rotaciones-avl');
  avl.body.walkthrough[0].line = 1000;
  assert.ok(
    conceptCatalogErrors(malformed, algorithmRoute, []).includes(
      'Traza fuera del ejemplo o incompleta: rotaciones-avl',
    ),
  );
});

test('technique checks reject AVL median, repeated memoization work and scans that ignore the index', async () => {
  const topics = new Map(topicIndex(algorithmConcepts).map((topic) => [topic.id, topic.body]));
  const median = `function raizBalanceada(claves) {
    const datos = [...new Set(claves)].sort((a, b) => a - b);
    return [datos[Math.floor(datos.length / 2)], Math.ceil(Math.log2(datos.length + 1))];
  }`;
  const avl = topics.get('rotaciones-avl').challenge;
  const four = avl.cases.find((item) => item.name.startsWith('Cuatro inserciones'));
  const wrongRoot = (await runTopicCase(avl, median, four)).result;
  assert.equal(wrongRoot.actual, '[3,3]');
  assert.equal(wrongRoot.passed, false);

  const noCache = `function informeDeSaltos(bloqueos, metas) {
    const vistos = new Set();
    function formas(n) {
      if (n < 0) return 0;
      if (n === 0) return 1;
      vistos.add(n);
      return bloqueos[n - 1] === 1 ? 0 : formas(n - 1) + formas(n - 2);
    }
    return [metas.map(formas), vistos.size];
  }`;
  const memo = topics.get('memoizacion').challenge;
  const duplicate = memo.cases.find((item) => item.maxArrayReads === 8);

  const windows = `function coincidenciasKmp(texto, patron) {
    const posiciones = [];
    for (let i = 0; i + patron.length <= texto.length; i++) {
      let j = 0;
      while (j < patron.length && texto[i + j] === patron[j]) j++;
      if (j === patron.length) posiciones.push(i);
    }
    return posiciones;
  }`;
  const kmp = topics.get('kmp').challenge;
  const longText = kmp.cases.find((item) => item.maxArrayReads);
  const fenwickCopy = `function sumarBloques(bit, cantidad) {
    const copia = bit.slice();
    let suma = 0;
    const indices = [];
    for (let i = cantidad; i > 0; i -= i & -i) {
      suma += copia[i];
      indices.push(i);
    }
    return [suma, indices];
  }`;
  const fenwick = topics.get('fenwick').challenge;
  const longPrefix = fenwick.cases.find((item) => item.maxArrayReads === 6);

  for (const [activity, alternative, item] of [
    [memo, noCache, duplicate],
    [kmp, windows, longText],
    [fenwick, fenwickCopy, longPrefix],
  ]) {
    const result = (await runTopicCase(activity, alternative, item)).result;
    assert.equal(result.actual, JSON.stringify(item.expected), item.name);
    assert.ok(result.arrayReads > result.maxArrayReads, item.name);
    assert.equal(result.passed, false, item.name);
  }

  const flow = topics.get('flujo-residual').challenge;
  const reassignment = flow.cases.find((item) => item.name.startsWith('El segundo camino'));
  const noReverse = flow.solution.replace('residual[v][u] += paso;', '');
  assert.notEqual(noReverse, flow.solution);
  const withoutReassignment = (await runTopicCase(flow, noReverse, reassignment)).result;
  assert.equal(JSON.parse(withoutReassignment.actual)[0], 1);
  assert.equal(withoutReassignment.passed, false);
});

test('binary search checks its reading budget and weighted path algorithms agree on nonnegative edges', async () => {
  const topics = new Map(topicIndex(algorithmConcepts).map((topic) => [topic.id, topic.body]));
  const binary = topics.get('busqueda-binaria').challenge;
  const budget = binary.cases.find((item) => item.maxArrayReads);
  const linear =
    'function primeraBinaria(lista, objetivo) { let i = 0; while (i < lista.length) { if (lista[i] === objetivo) return i; i++; } return -1; }';
  const slow = (await runTopicCase(binary, linear, budget)).result;
  assert.equal(slow.passed, false);
  assert.ok(slow.arrayReads > slow.maxArrayReads);

  const dijkstra = topics.get('dijkstra').challenge;
  const floyd = topics.get('floyd-warshall').challenge;
  const edges = [
    [0, 1, 9],
    [0, 2, 0],
    [2, 1, 2],
    [1, 3, 1],
    [2, 3, 4],
  ];
  const graph = edges.reduce(
    (groups, [from, to, weight]) => {
      groups[from].push([to, weight]);
      return groups;
    },
    [[], [], [], []],
  );
  const distances = (
    await runTopicCase(floyd, floyd.solution, {
      name: 'todos los pares',
      args: [4, edges],
      expected: [
        [0, 2, 0, 3],
        [null, 0, null, 1],
        [null, 2, 0, 3],
        [null, null, null, 0],
      ],
    })
  ).result;
  assert.equal(distances.passed, true);
  for (const [origin, expected] of JSON.parse(distances.actual).entries()) {
    const single = (
      await runTopicCase(dijkstra, dijkstra.solution, {
        name: 'un origen',
        args: [graph, origin],
        expected,
      })
    ).result;
    assert.equal(single.passed, true, 'origen ' + origin);
  }
});

test('runnable examples and all concept activities agree with the JavaScript evaluator', async () => {
  let checked = 0;
  for (const { body, id } of topicIndex(concepts)) {
    if (!body) continue;
    for (const example of [body.example, ...(body.examples ?? [])]) {
      if (example.environment === 'local') continue;
      const { result } = await runJavaScriptAsync(
        example.code,
        example.sample ?? { name: id, stdout: example.stdout, stdin: example.stdin },
        false,
        example.sample?.entrypoint,
      );
      assert.equal(result.passed, true, (example.id ?? id) + ': ' + JSON.stringify(result));
      checked++;
    }
    for (const activity of [body.guided, body.bug, body.challenge, ...(body.practices ?? [])]) {
      if (!activity) continue;
      let needsRepair = false;
      for (const item of activity.cases) {
        const { result } = await runTopicCase(activity, activity.solution, item);
        assert.equal(result.passed, true, id + ': ' + JSON.stringify(result));
        if (!needsRepair) {
          needsRepair = !(await runTopicCase(activity, activity.starter, item)).result.passed;
        }
      }
      assert.equal(needsRepair, true, id + ': el código inicial ya cumple todo el contrato');
    }
  }
  assert.ok(checked >= 140);
});

test('checking a concept rejects static answers, wrong traversal and faked collaborator responses', async () => {
  const byId = new Map(topicIndex(concepts).map((topic) => [topic.id, topic.body]));
  const fixed = {
    let: 'const inicial = 4; const llegada = 2; let cajas = 6; console.log(6);',
    for: 'const primero = 1; const ultimo = 4; for (let t = 1; t <= 4; t++) console.log(t);',
  };
  for (const [id, code] of Object.entries(fixed)) {
    const activity = byId.get(id).guided;
    const [original, variant] = activity.cases;
    assert.equal((await runTopicCase(activity, code, original)).result.passed, true, id);
    assert.equal((await runTopicCase(activity, code, variant)).result.passed, false, id);
  }

  const map = byId.get('map').guided;
  assert.throws(
    () =>
      prepareBindingCases(
        'function convertir(datos) { const salida = []; for (const n of datos) salida.push(n * 60); return salida; }',
        map.cases,
        map.bindings,
        map.syntax,
      ),
    /Aplica los métodos del contrato: map/,
  );

  const dip = byId.get('solid-dip').guided;
  const callsTwice = dip.solution.replace(
    'return guardar(nombre);',
    'guardar(nombre); return guardar(nombre);',
  );
  const ignoresResponse = dip.solution.replace(
    'return guardar(nombre);',
    'guardar(nombre); return "Guardado " + nombre;',
  );
  for (const code of [callsTwice, ignoresResponse]) {
    assert.equal((await runTopicCase(dip, code, dip.cases[0])).result.passed, false);
  }
});

test('every guide links its practical contract, operation training and independent application', () => {
  assert.equal(Object.keys(catalog.editorialCoverage).length, 33);
  assert.deepEqual(editorialCoverageErrors(catalog), []);
  assert.equal(codeEvidence('"lista.splice(1, 2)"; // lista.pop()').has('method:splice'), false);
  const missing = structuredClone(catalog);
  delete missing.guides[0].teaching.output;
  missing.editorialCoverage['consulta-array-cambios'].skills.find(
    (skill) => skill.name === 'Reemplazar tramo',
  ).example = 0;
  missing.editorialCoverage['consulta-regexp'].application = 'missing';
  missing.guides.find((guide) => guide.id === 'consulta-math-redondeos').requires = [
    'consulta-math',
  ];
  const errors = editorialCoverageErrors(missing);
  assert.ok(errors.some((message) => /consulta-ternario.*contrato/.test(message)));
  assert.ok(errors.some((message) => /Reemplazar tramo.*operación/.test(message)));
  assert.ok(errors.some((message) => /consulta-regexp.*escritura libre/.test(message)));
  assert.ok(errors.some((message) => /consulta-math-redondeos.*funciones y retorno/.test(message)));
  const duplicate = structuredClone(catalog);
  duplicate.guides[0].examples[0].id = duplicate.guides[0].id + '-example';
  assert.ok(
    mathCoverageErrors(duplicate).some((message) => /identificador de ejemplo/.test(message)),
  );
});

test('reasoning survives topic changes separately from achievements and tolerates unavailable storage', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  const ctx = context('consulta-array-cambios');
  const before = JSON.stringify(ctx.state);
  const dispose = await mountTopicLearning(root, ctx, dependencies);
  await until(() => root.querySelector('.topic-reasoning textarea'));
  assert.match(root.querySelector('#lesson .topic-usage').textContent, /Qué recibe/);
  change(
    root.querySelector('.topic-reasoning textarea'),
    'Necesito copiar porque el reporte conserva la lista fuente.',
  );
  change(root.querySelector('#topic-search'), 'ternario');
  root.querySelector('a[data-topic="consulta-ternario"]').click();
  await until(() => root.querySelector('article > h2')?.textContent.includes('ternario'));
  change(root.querySelector('#topic-search'), 'splice');
  root.querySelector('a[data-topic="consulta-array-cambios"]').click();
  await until(() => root.querySelector('article > h2')?.textContent.includes('splice'));
  assert.match(root.querySelector('.topic-reasoning textarea').value, /copiar porque/);
  assert.equal(JSON.stringify(ctx.state), before);
  dispose();
  const broken = {
    getItem() {
      throw Error('blocked');
    },
    setItem() {
      throw Error('blocked');
    },
  };
  const cleanup = mountTopicReasoning(
    root,
    {
      id: 'blocked',
      teaching: { question: '<img src=x> ¿Qué elegirías?', criteria: 'Explica tu regla.' },
    },
    broken,
  );
  assert.equal(root.querySelector('img'), null);
  assert.match(root.querySelector('[data-reasoning-status]').textContent, /recuperar/);
  const input = root.querySelector('textarea');
  change(input, 'Mi decisión');
  assert.match(root.querySelector('[data-reasoning-status]').textContent, /Copia/);
  cleanup();
  assert.equal(input.oninput, null);
});

test('cross-runtime examples and practices execute; capability-specific operations are covered by the browser suite', async () => {
  for (const guide of catalog.guides) {
    if (guide.capability && typeof Math[guide.capability] !== 'function') {
      assert.ok(['sumPrecise', 'f16round'].includes(guide.capability));
      continue;
    }
    for (const example of [guide.example, ...(guide.examples ?? [])]) {
      const exampleResult = (
        await runJavaScriptAsync(
          example.code,
          example.sample ?? { name: guide.id, stdout: example.stdout },
          Boolean(example.verification),
          example.sample?.entrypoint,
        )
      ).result;
      if (example.verification) {
        assert.equal(exampleResult.error, undefined);
        assert.ok(exampleResult.stdout.trim());
        const value = Number(exampleResult.stdout.trim());
        assert.ok(
          Number.isFinite(value) &&
            value >= example.verification.min &&
            value < example.verification.maxExclusive,
          guide.id,
        );
      } else
        assert.equal(exampleResult.passed, true, guide.id + ': ' + JSON.stringify(exampleResult));
    }
  }
  let cases = 0;
  for (const [id, workshop] of [
    ...catalog.guides.map((guide) => [guide.id, guide]),
    ...Object.entries(catalog.workshops),
  ]) {
    if (workshop.capability && typeof Math[workshop.capability] !== 'function') continue;
    const activities = [
      ...['guided', 'bug', 'challenge'].map((key) => [key, workshop[key]]),
      ...(workshop.practices ?? []).map((activity) => [activity.id, activity]),
    ];
    for (const [key, exercise] of activities) {
      if (!exercise) continue;
      assert.deepEqual(javascriptExerciseErrors(exercise), [], id + '/' + key);
      let starterFails = false;
      for (const item of exercise.cases) {
        const run = async (code) => {
          try {
            return (
              await runJavaScriptAsync(
                code,
                item,
                false,
                exercise.entrypoint,
                exercise.bindings,
                exercise.syntax,
              )
            ).result;
          } catch (error) {
            return { passed: false, error: String(error) };
          }
        };
        const result = await run(exercise.solution);
        assert.equal(
          result.passed,
          true,
          id + '/' + key + '/' + item.name + ': ' + JSON.stringify(result),
        );
        assert.equal(
          (await run('console.log("respuesta incorrecta");')).passed,
          false,
          id + '/' + key,
        );
        if (key === 'bug') starterFails ||= (await run(exercise.starter)).passed !== true;
        cases++;
      }
      if (key === 'bug') assert.ok(starterFails, id + ': la incidencia debe revelar el fallo');
    }
  }
  assert.ok(cases > 120);
});

test('every reviewed Math operation has a located explanation, executable example and practice', () => {
  assert.equal(MATH_METHODS.length, 37);
  assert.equal(MATH_CONSTANTS.length, 8);
  assert.deepEqual(mathCoverageErrors(catalog), []);
  const topics = topicIndex(concepts);
  for (const [kind, names] of [
    ['methods', MATH_METHODS],
    ['constants', MATH_CONSTANTS],
  ])
    for (const name of names)
      assert.ok(
        filterTopics(topics, 'Math.' + name).some(
          (topic) => topic.id === catalog.mathCoverage[kind][name].topic,
        ),
        name,
      );
  assert.ok(mathReferences('Math["floor"](2); // Math.random()').has('floor'));
  assert.equal(mathReferences('"Math.random()";').size, 0);
  const missing = structuredClone(catalog);
  missing.mathCoverage.methods.random.practice = 'absent';
  assert.ok(mathCoverageErrors(missing).some((message) => /random.*práctica/.test(message)));
  const noExample = structuredClone(catalog);
  noExample.guides.find((guide) => guide.id === 'consulta-math-random').example.code =
    'console.log("Math.random()");';
  assert.ok(mathCoverageErrors(noExample).some((message) => /random.*ejemplo/.test(message)));
  for (const [query, id] of [
    ['math. random', 'consulta-math-random'],
    ['math floor', 'consulta-math-redondeos'],
    ['Math.trunc()', 'consulta-math-redondeos'],
    ['Math.PI', 'consulta-math-angulos'],
    ['Math.sumPrecise', 'consulta-math-suma-precisa'],
  ])
    assert.ok(
      filterTopics(topicIndex(concepts), query).some((topic) => topic.id === id),
      query,
    );
});

test('error orientation distinguishes declaration, name, syntax and incompatible value', () => {
  assert.match(javascriptErrorHelp('TypeError: Assignment to constant variable.'), /let/);
  assert.match(javascriptErrorHelp('ReferenceError: nombre is not defined'), /mayúsculas/);
  assert.match(javascriptErrorHelp('SyntaxError: Unexpected token'), /anterior/);
  assert.match(javascriptErrorHelp('TypeError: x is not a function'), /tipo/);
  assert.match(javascriptErrorHelp('Límite de ejecución'), /hipótesis/);
});

test('announced syntax is checked as code rather than output or words in comments', () => {
  const cases = [{ name: 'control', stdout: 'Adulto\n' }];
  assert.throws(
    () =>
      prepareBindingCases(
        'console.log("Adulto"); // ? :',
        cases,
        {},
        { nodes: ['ConditionalExpression'] },
      ),
    /ternario/,
  );
  assert.equal(
    prepareBindingCases(
      'console.log(true ? "Adulto" : "Menor");',
      cases,
      {},
      { nodes: ['ConditionalExpression'] },
    ).length,
    1,
  );
  assert.throws(
    () => prepareBindingCases('console.log("forEach");', cases, {}, { methods: ['forEach'] }),
    /métodos/,
  );
  assert.equal(
    prepareBindingCases(
      '[1].forEach(function(n){ console.log(n); });',
      cases,
      {},
      { methods: ['forEach'] },
    ).length,
    1,
  );
  assert.equal(
    prepareBindingCases(
      '[1]["forEach"](function(n){ console.log(n); });',
      cases,
      {},
      { methods: ['forEach'] },
    ).length,
    1,
  );
  assert.ok(
    javascriptExerciseErrors({ ...catalog.guides[0].guided, syntax: { methods: [] } }).length,
  );
  assert.ok(
    javascriptExerciseErrors({ ...catalog.guides[0].guided, syntax: { methods: [null] } }).length,
  );
});

test('prepared traces explain steps, escape source and can move backwards', (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  mountWalkthrough(root, 'console.log("<img>");\nconsole.log(2);', [
    { line: 1, state: 'primero', explanation: 'se muestra el texto' },
    { line: 2, state: 'después', explanation: 'se muestra dos' },
  ]);
  assert.equal(root.querySelector('img'), null);
  assert.equal(root.querySelector('[data-trace-back]').disabled, true);
  root.querySelector('[data-trace-forward]').click();
  assert.match(root.querySelector('[role=status]').textContent, /después/);
  assert.equal(root.querySelector('[data-trace-forward]').disabled, true);
  root.querySelector('[data-trace-back]').click();
  assert.match(root.querySelector('[role=status]').textContent, /primero/);
});

test('free consultation runs, offers progressive hints and saves drafts without changing route progress', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  const ctx = context('consulta-ternario');
  const before = JSON.stringify(ctx.state);
  localStorage.setItem('teslacode:progress:v2', before);
  const dispose = await mountTopicLearning(root, ctx, dependencies);
  await until(() => root.querySelector('[data-topic-exercise]'));
  const card = root.querySelector('[data-topic-exercise]');
  card.querySelector('[data-hint]').click();
  assert.match(card.querySelector('.practice-hint').textContent, /comparación/);
  card.querySelector('[data-hint]').click();
  assert.match(card.querySelector('.practice-hint').textContent, /presenta/);
  change(card.querySelector('.code-editor'), 'console.log("mi intento");');
  submit(card.querySelector('form'));
  await until(() => card.querySelector('.practice-feedback').classList.contains('ok'));
  assert.match(card.querySelector('.badge').textContent, /sin XP/);
  assert.equal(JSON.stringify(ctx.state), before);
  assert.equal(localStorage.getItem('teslacode:progress:v2'), before);
  assert.match(
    localStorage.getItem('teslacode:draft:v1:topics/consulta-ternario/consulta-ternario-guided'),
    /mi intento/,
  );
  change(root.querySelector('#topic-search'), 'no existe');
  assert.match(root.querySelector('nav').textContent, /No hay/);
  assert.equal(root.querySelector('[data-topic-exercise]'), card);
  change(root.querySelector('#topic-search'), 'switch');
  root.querySelector('a[data-topic="consulta-switch"]').click();
  await until(() => root.querySelector('article > h2')?.textContent.includes('switch'));
  assert.equal(location.hash, topicHref('consulta-switch'));
  change(root.querySelector('#topic-search'), 'ternario');
  root.querySelector('a[data-topic="consulta-ternario"]').click();
  await until(() => root.querySelector('article > h2')?.textContent.includes('ternario'));
  assert.match(root.querySelector('[data-topic-exercise] .code-editor').value, /mi intento/);
  dispose();
});

test('lesson redirects open the new concept and preserve the previous editable work as a reference', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  const previousKey =
    'teslacode:draft:v1:topics/js-cambios-con-let/js-cambios-con-let-topic-guided';
  localStorage.setItem(previousKey, 'console.log("<img>");');
  const dispose = await mountTopicLearning(root, context('js-cambios-con-let'), {
    ...dependencies,
    loadGuides: () => {
      throw Error('Las fichas antiguas se solicitan bajo demanda.');
    },
  });
  await until(() => root.querySelector('[data-topic-exercise]'));
  assert.equal(location.hash, topicHref('let'));
  assert.match(root.querySelector('article > h2').textContent, /let y reasignación/);
  assert.ok(root.querySelector('.topic-walkthrough'));
  assert.ok(root.querySelector('[data-topic-exercise="let-guided"]'));
  assert.ok(root.querySelector('[data-topic-exercise="let-challenge"]'));
  assert.ok(root.querySelector('#lesson').textContent.includes('visitas = visitas + 1'));
  assert.ok(
    root.querySelector('article').textContent.includes('Borradores de la consulta anterior'),
  );
  assert.equal(root.querySelector('img'), null);
  assert.equal(localStorage.getItem(previousKey), 'console.log("<img>");');
  const prediction = root.querySelector('.example-prediction textarea');
  change(prediction, 'Sube de dos a tres');
  assert.equal(
    localStorage.getItem('teslacode:prediction:v1:topics/let/let-example'),
    'Sube de dos a tres',
  );
  assert.ok(root.querySelector('#lesson-audio'));
  assert.match(root.querySelector('.topic-footer').textContent, /pasos previos/);
  dispose();
});

test('additional examples and practices retain distinct drafts and the original example prediction', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  const ctx = context('consulta-math-random');
  const before = JSON.stringify(ctx.state);
  let dispose = await mountTopicLearning(root, ctx, dependencies);
  await until(() => root.querySelector('[data-topic-exercise="math-muestra-real"]'));
  assert.equal(root.querySelectorAll('.code-example').length, 3);
  const predictions = root.querySelectorAll('.example-prediction textarea');
  change(predictions[0], 'un decimal entre cero y uno');
  change(predictions[1], 'el entero trece');
  const extra = root.querySelector('[data-topic-exercise="math-muestra-real"] .code-editor');
  change(extra, 'console.log(Math.floor(Math.random()));');
  dispose();
  assert.equal(
    localStorage.getItem(
      'teslacode:prediction:v1:topics/consulta-math-random/consulta-math-random-example',
    ),
    'un decimal entre cero y uno',
  );
  dispose = await mountTopicLearning(root, ctx, dependencies);
  await until(() => root.querySelector('[data-topic-exercise="math-muestra-real"]'));
  assert.deepEqual(
    [...root.querySelectorAll('.example-prediction textarea')]
      .slice(0, 2)
      .map((input) => input.value),
    ['un decimal entre cero y uno', 'el entero trece'],
  );
  assert.equal(
    root.querySelector('[data-topic-exercise="math-muestra-real"] .code-editor').value,
    'console.log(Math.floor(Math.random()));',
  );
  assert.equal(JSON.stringify(ctx.state), before);
  dispose();
});

test('an unavailable Math operation keeps its theory and audio without offering a misleading replacement', async (t) => {
  installDOM(t);
  const descriptor = Object.getOwnPropertyDescriptor(Math, 'sumPrecise');
  Object.defineProperty(Math, 'sumPrecise', { value: undefined, configurable: true });
  t.after(() =>
    descriptor ? Object.defineProperty(Math, 'sumPrecise', descriptor) : delete Math.sumPrecise,
  );
  const speech = installSpeechMock();
  const root = document.querySelector('#root');
  const dispose = await mountTopicLearning(
    root,
    context('consulta-math-suma-precisa'),
    dependencies,
  );
  await until(() => root.querySelector('.callout'));
  assert.match(root.querySelector('.callout').textContent, /no ofrece Math.sumPrecise/);
  assert.match(root.querySelector('#lesson').textContent, /cancelación|representación intermedia/);
  assert.equal(root.querySelectorAll('[data-topic-exercise]').length, 0);
  assert.equal(root.querySelectorAll('.code-example .code-editor').length, 0);
  root.querySelector('[data-audio-play]').click();
  assert.ok(speech.current.text.trim());
  dispose();
});

test('the published recursion topic can narrate inside the real laboratory wrapper without awarding progress', async (t) => {
  installDOM(t, '<main data-lab="practice-hub"><div id="root"></div></main>');
  const speech = installSpeechMock();
  const root = document.querySelector('#root');
  const ctx = context('js-recursion-y-arbol');
  const before = JSON.stringify(ctx.state);
  const dispose = await mountTopicLearning(root, ctx, dependencies);
  await until(() => root.querySelector('#lesson-audio [data-audio-play]'));
  const play = root.querySelector('[data-audio-play]');
  assert.equal(play.disabled, false);
  play.click();
  assert.ok(speech.current.text.length > 0);
  assert.ok(root.querySelector('#lesson').textContent.includes(speech.current.text));
  speech.start();
  assert.ok(root.querySelector('#lesson .narration-current'));
  assert.equal(JSON.stringify(ctx.state), before);
  dispose();
  assert.equal(speech.current, undefined);
});

test('every published topic provides readable theory when mounted in the laboratory', async (t) => {
  installDOM(t, '<main data-lab="practice-hub"><div id="root"></div></main>');
  const speech = installSpeechMock();
  const root = document.querySelector('#root');
  for (const topic of topicIndex(concepts)) {
    const ctx = context(topic.id);
    const before = JSON.stringify(ctx.state);
    const dispose = await mountTopicLearning(root, ctx, dependencies);
    await until(() => root.querySelector('[data-audio-play]'));
    const play = root.querySelector('[data-audio-play]');
    assert.equal(play.disabled, false, topic.id);
    play.click();
    assert.ok(speech.current?.text.trim(), topic.id);
    assert.equal(JSON.stringify(ctx.state), before, topic.id);
    dispose();
    assert.equal(speech.current, undefined, topic.id);
  }
});

test('failed guide loads can retry and late responses leave the concept already selected by keyboard', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  let calls = 0,
    release;
  const dispose = await mountTopicLearning(root, context('consulta-ternario'), {
    ...dependencies,
    loadGuides: async () => {
      calls++;
      if (calls === 1) throw Error('red');
      return new Promise((resolve) => {
        release = () => resolve(catalog);
      });
    },
  });
  await until(() => root.querySelector('[data-topic-retry]'));
  root.querySelector('[data-topic-retry]').click();
  await until(() => release);
  const search = root.querySelector('#topic-search');
  search.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.ok(root.querySelector('[data-topic-retry]') === null);
  change(search, 'let');
  search.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  await until(() => root.querySelector('article > h2'));
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(root.querySelector('article > h2').textContent, 'let y reasignación');
  dispose();
});

test('unknown links recover and detached consultation ignores pending data', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  let release;
  const dispose = await mountTopicLearning(root, context('missing'), {
    ...dependencies,
    loadGuides: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  assert.match(root.querySelector('article').textContent, /Tema no encontrado/);
  root.querySelector('article a').click();
  assert.equal(root.querySelector('article > h2').textContent, 'La consola y console.log()');
  change(root.querySelector('#topic-search'), 'ternario');
  root.querySelector('a[data-topic="consulta-ternario"]').click();
  await until(() => release);
  dispose();
  release(catalog);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(root.querySelector('article > h2'), null);
});

test('a standalone exercise uses its fallback hint and restores its source', (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  const exercise = {
    ...catalog.guides[0].guided,
    id: 'single',
    type: 'javascript',
    hints: [],
    hint: 'Revisa el límite.',
  };
  const dispose = mountTopicExercise(root, exercise, 'Práctica', 'topics/test', options);
  root.querySelector('[data-hint]').click();
  assert.match(root.querySelector('.practice-hint').textContent, /límite/);
  change(root.querySelector('.code-editor'), 'otro borrador');
  root.querySelector('[data-reset]').click();
  assert.equal(root.querySelector('.code-editor').value, exercise.starter);
  dispose();
});

test('an index response arriving after leaving the tab keeps the current view and URL', async (t) => {
  installDOM(t);
  const root = document.querySelector('#root');
  root.textContent = 'Prácticas';
  const hash = location.hash;
  const dispose = await mountTopicLearning(root, context('let'), {
    ...dependencies,
    isActive: () => false,
  });
  assert.equal(root.textContent, 'Prácticas');
  assert.equal(location.hash, hash);
  dispose();
});
