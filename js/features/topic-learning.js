import { escapeHtml as e } from '../core/html.js';
import { topicIndex, filterTopics, topicHref, topicCollections } from '../domain/topics.js';
import { isUnlocked, nextLesson } from '../domain/curriculum.js';
import { getJson } from '../repositories/content-repository.js';
import {
  codeActivityMarkup,
  mountCodeActivity,
  mountCodeExamples,
  arrangeCodeWorkbench,
} from './code-activity.js';
import { mountLessonAudio } from './lesson-audio.js';

const glossary = [
  [
    'Declaración',
    'Presenta un nombre en el programa. const mantiene su asignación; let permite reasignarlo.',
  ],
  ['Expresión', 'Una escritura que produce un valor, como 2 + 3 o minutos >= 20.'],
  [
    'Condición',
    'Expresión cuya interpretación booleana decide si se entra en una alternativa o se repite.',
  ],
  [
    'Parámetro',
    'Nombre que una función usa para recibir un dato. El argumento es el valor enviado en la llamada.',
  ],
  [
    'Retorno',
    'Valor que return entrega a quien llamó a una función. Mostrarlo con console.log es una acción distinta.',
  ],
  [
    'Callback',
    'Función entregada a otra operación para que esta la llame cuando corresponda. No significa necesariamente asincronía.',
  ],
  [
    'Mutación',
    'Cambio en el contenido de un objeto o arreglo existente. Reasignar cambia el valor asociado a un nombre.',
  ],
  [
    'Promesa',
    'Objeto que representa el resultado futuro de una operación: puede cumplirse o rechazarse.',
  ],
];

function teachingMarkup(teaching) {
  if (!teaching) return '';
  return `<section class="topic-usage"><h3>El problema que vas a resolver</h3><p>${e(teaching.problem)}</p>
    <dl><dt>Qué recibe</dt><dd>${e(teaching.input)}</dd><dt>Qué produce</dt><dd>${e(teaching.output)}</dd><dt>Qué cambia</dt><dd>${e(teaching.effect)}</dd></dl>
    <h3>Usos prácticos y elección de herramienta</h3><ul>${teaching.uses.map((use) => `<li>${e(use)}</li>`).join('')}</ul><p>${e(teaching.choice)}</p></section>`;
}

export function mountTopicReasoning(
  root,
  topic,
  storage = {
    getItem: (key) => globalThis.localStorage.getItem(key),
    setItem: (key, value) => globalThis.localStorage.setItem(key, value),
  },
) {
  const key = 'teslacode:topic-reasoning:v1:' + topic.id;
  root.innerHTML = `<section class="topic-reasoning"><h3>Elige y explica antes de programar</h3><label for="topic-reasoning">${e(topic.teaching.question)}</label>
    <textarea id="topic-reasoning" rows="3" maxlength="4000"></textarea><p data-reasoning-status role="status">Tu explicación se guarda aparte del progreso. No recibe una calificación automática.</p>
    <details><summary>Criterios para revisar tu decisión</summary><p>${e(topic.teaching.criteria)}</p></details></section>`;
  const input = root.querySelector('textarea');
  const status = root.querySelector('[data-reasoning-status]');
  try {
    input.value = storage.getItem(key)?.slice(0, 4000) ?? '';
  } catch {
    status.textContent =
      'No se pudo recuperar tu explicación. Puedes escribir y copiarla antes de salir.';
  }
  input.oninput = () => {
    try {
      storage.setItem(key, input.value);
      status.textContent =
        'Explicación guardada en este navegador. Revisa tus razones con los criterios; no se califican automáticamente.';
    } catch {
      status.textContent = 'No se pudo guardar. Copia tu explicación antes de salir.';
    }
  };
  return () => {
    input.oninput = null;
  };
}

function earlierDrafts(topic, aliases, doc) {
  if (aliases[topic.reference] !== topic.id) return '';
  try {
    const storage = doc.defaultView.localStorage;
    const prefix = 'teslacode:draft:v1:topics/' + topic.reference + '/';
    const drafts = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(prefix)) {
        const code = storage.getItem(key);
        if (code)
          drafts.push(`<h4>${e(key.slice(prefix.length))}</h4><pre tabindex="0">${e(code)}</pre>`);
      }
    }
    return drafts.length
      ? `<details class="topic-bases"><summary>Borradores de la consulta anterior</summary>${drafts.join('')}</details>`
      : '';
  } catch {
    return '';
  }
}

export function mountWalkthrough(root, code, steps) {
  let position = 0;
  root.innerHTML = `<section class="topic-walkthrough" aria-label="Recorrido del ejemplo original">
    <h3>Recorrido del ejemplo original</h3><p>Esta traza preparada explica el código de partida. Tus cambios se comprueban en la consola.</p>
    <pre tabindex="0" data-trace-code></pre><p role="status" data-trace-state></p><p data-trace-explanation></p>
    <div class="btns"><button class="btn ghost small" data-trace-back>Anterior</button><button class="btn small" data-trace-forward>Siguiente momento</button></div></section>`;
  const back = root.querySelector('[data-trace-back]');
  const forward = root.querySelector('[data-trace-forward]');
  function show() {
    const step = steps[position];
    root.querySelector('pre').innerHTML = code
      .split('\n')
      .map(
        (line, i) =>
          `<span class="${i + 1 === step.line ? 'trace-current' : ''}">${i + 1}. ${e(line)}</span>`,
      )
      .join('\n');
    root.querySelector('[data-trace-state]').textContent =
      `${position + 1} de ${steps.length} · ${step.state}`;
    root.querySelector('[data-trace-explanation]').textContent = step.explanation;
    back.disabled = position === 0;
    forward.disabled = position === steps.length - 1;
  }
  back.onclick = () => {
    position--;
    show();
  };
  forward.onclick = () => {
    position++;
    show();
  };
  show();
}

export function mountTopicExercise(root, activity, title, context, options = {}) {
  root.innerHTML = `<section class="card practice-card" data-topic-exercise="${e(activity.id)}"><span class="badge">Práctica de consulta</span>
    <h3>${e(title)}</h3><p>${e(activity.prompt)}</p>${codeActivityMarkup(activity)}
    <p class="practice-hint" role="status" hidden></p><div class="practice-feedback" role="status" hidden></div>
    <details class="topic-solution"><summary>Consultar una posible solución</summary><p>Compárala con tu intento y explica la diferencia. Verla no acredita aprendizaje.</p><pre tabindex="0">${e(activity.solution)}</pre></details></section>`;
  const section = root.firstElementChild;
  arrangeCodeWorkbench(section);
  section.addEventListener('input', (event) => {
    if (!event.target.matches('.code-editor')) return;
    section.querySelector('.badge').textContent = 'Práctica de consulta';
    section.querySelector('.practice-feedback').hidden = true;
  });
  let hint = 0;
  section.querySelector('[data-hint]').onclick = () => {
    const messages = activity.hints?.length
      ? activity.hints
      : [activity.hint ?? activity.explanation];
    const panel = section.querySelector('.practice-hint');
    panel.hidden = false;
    panel.textContent = messages[Math.min(hint++, messages.length - 1)];
  };
  return mountCodeActivity(
    section,
    activity,
    () => {
      section.querySelector('.badge').textContent = 'Casos comprobados · sin XP';
    },
    { context, ...options },
  );
}

export async function mountTopicLearning(root, ctx, dependencies = {}) {
  const routeId = ctx.topicRoute ?? 'fundamentos';
  const collection = topicCollections[routeId];
  const draftScope = routeId === 'fundamentos' ? 'topics/' : 'topics/' + routeId + '/';
  const topicLink = (topic, label = topic.title) =>
    `<a class="text-link" href="${topicHref(topic.id, routeId)}" data-topic="${e(topic.id)}">${e(label)}</a>`;
  const loadConcepts = dependencies.loadConcepts ?? (() => getJson(collection.catalog));
  const loadGuides =
    dependencies.loadGuides ?? (() => getJson('content/learning/javascript-guides.json'));
  const exerciseOptions = dependencies.exerciseOptions ?? {};
  const isActive = dependencies.isActive ?? (() => true);
  const route = ctx.routes.find((item) => item.id === routeId);
  const catalog = await loadConcepts();
  if (!isActive()) return () => {};
  const topics = topicIndex(catalog);
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const view = root.ownerDocument.defaultView;
  const requested = ctx.topic ?? topics[0].id;
  let selected = Object.hasOwn(catalog.aliases, requested) ? catalog.aliases[requested] : requested;
  let alive = true;
  let revision = 0;
  let cleanups = [];
  view.history.replaceState(null, '', topicHref(selected, routeId));
  const disposeContent = () => {
    cleanups.forEach((dispose) => dispose());
    cleanups = [];
  };

  const collections = ctx.routes.filter((item) => Object.hasOwn(topicCollections, item.id));
  const searchSubject = routeId === 'algoritmia' ? 'Algoritmia' : 'JavaScript';
  const introduction =
    routeId === 'algoritmia'
      ? 'Empieza por entradas, pasos y pruebas. Después compara estructuras, búsquedas, grafos y programación dinámica con los datos de cada ejemplo.'
      : 'Sigue el índice desde el primer programa o busca una palabra, un operador o un método. Cada ficha explica una idea y te permite probarla con un ejemplo propio.';
  root.innerHTML = `<section class="topic-learning" aria-label="${e(collection.title)}">
    <header class="topic-intro"><h2>${e(collection.title)}</h2>
    <p>${e(introduction)}</p>
    <p class="topic-consultation-note">Consulta libre · Tus borradores se guardan en este navegador. El proyecto y el progreso se trabajan en la ruta.</p></header>
    <div class="topic-layout"><div class="topic-sidebar">
    ${collections.length > 1 ? `<nav class="topic-routes" aria-label="Rutas para aprender por temas">${collections.map((item) => `<a class="btn ghost small" href="${topicHref(undefined, item.id)}" ${item.id === routeId ? 'aria-current="page"' : ''}>${e(topicCollections[item.id].label)}</a>`).join('')}</nav>` : ''}
    <details class="topic-index" open><summary>Índice de ${searchSubject} <span>${topics.length} conceptos</span></summary>
    <label for="topic-search">Buscar un tema de ${searchSubject}</label><input type="search" id="topic-search" placeholder="${e(collection.hint)}" maxlength="100">
    <p data-topic-count role="status"></p><nav aria-label="Temas de ${searchSubject}" data-topic-nav></nav></details></div>
    <article class="topic-content"></article></div></section>`;
  const search = root.querySelector('input');
  const nav = root.querySelector('[data-topic-nav]');
  const article = root.querySelector('article');
  const count = root.querySelector('[data-topic-count]');
  const expanded = new Set();

  function drawIndex() {
    const shown = filterTopics(topics, search.value);
    count.textContent = `${shown.length} de ${topics.length} conceptos`;
    nav.replaceChildren();
    for (const group of catalog.groups) {
      const members = shown.filter((topic) => topic.group === group.id);
      if (!members.length) continue;
      const block = root.ownerDocument.createElement('details');
      block.className = 'topic-collection';
      block.dataset.topicGroup = group.id;
      block.open =
        Boolean(search.value.trim()) ||
        expanded.has(group.id) ||
        members.some((entry) => entry.id === selected);
      block.innerHTML = `<summary>${e(group.title)} <span>${members.length}${group.optional ? ' · Opcional' : ''}</span></summary>
        ${members.map((entry) => `<a href="${topicHref(entry.id, routeId)}" data-topic="${e(entry.id)}" ${entry.id === selected ? 'aria-current="page"' : ''}>${e(entry.title)}</a>`).join('')}`;
      nav.append(block);
    }
    if (!shown.length)
      nav.innerHTML = '<p>No hay coincidencias. Prueba otro término o borra la búsqueda.</p>';
  }

  function select(id) {
    for (const group of nav.querySelectorAll('details[open]')) {
      if (!search.value.trim()) expanded.add(group.dataset.topicGroup);
    }
    selected = id;
    ctx.topic = id;
    view.history.pushState(null, '', topicHref(id, routeId));
    drawIndex();
    return showTopic(true);
  }
  root.onclick = (event) => {
    const link = event.target.closest('[data-topic]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    select(link.dataset.topic);
  };
  search.oninput = drawIndex;
  search.onkeydown = (event) => {
    if (event.key !== 'Enter') return;
    const [first] = filterTopics(topics, search.value);
    if (search.value.trim() && first) {
      event.preventDefault();
      select(first.id);
    }
  };

  async function showTopic(scroll = false) {
    const version = ++revision;
    disposeContent();
    const topic = byId.get(selected);
    if (!topic) {
      article.innerHTML = `<h3>Tema no encontrado</h3><p>Elige uno del índice para continuar.</p>${topicLink(topics[0], 'Empezar desde cero')}`;
      return;
    }
    article.innerHTML = '<p role="status">Preparando explicación y ejemplos…</p>';
    try {
      const data = topic.guide
        ? (await loadGuides()).guides.find((entry) => entry.id === topic.id)
        : topic.body;
      if (!alive || version !== revision) return;
      const completed = new Set(ctx.state.completed);
      const next = nextLesson(route, completed);
      const unlocked = isUnlocked(route, topic.reference, completed);
      const prerequisites = topic.requires.map((id) => byId.get(id));
      const reference = route.lessons[route.pos[topic.reference]];
      const position = topics.indexOf(topic);
      const neighbors = [topics[position - 1], topics[position + 1]]
        .map(
          (neighbor, i) =>
            neighbor && topicLink(neighbor, (i ? 'Siguiente · ' : 'Anterior · ') + neighbor.title),
        )
        .filter(Boolean);
      const unavailable = data.capability && typeof Math[data.capability] !== 'function';
      const examples = [data.example, ...(data.examples ?? [])].map((example, i) => ({
        ...example,
        id: example.id ?? topic.id + '-example' + (i ? '-' + i : ''),
        language: example.language ?? 'javascript',
        ...(unavailable
          ? {
              environment: 'local',
              environmentNote: `Requiere Math.${data.capability}() en un navegador compatible.`,
            }
          : {}),
      }));
      article.innerHTML = `<p class="eyebrow">${e(topic.groupName)}</p>
        <h2 tabindex="-1">${e(topic.title)}</h2><p class="outcome">${e(data.outcome)}</p>
        ${prerequisites.length ? `<details class="topic-bases"><summary>Bases que puedes repasar</summary><ul>${prerequisites.map((entry) => `<li>${topicLink(entry)}</li>`).join('')}</ul></details>` : ''}
        <div id="lesson-audio" class="lesson-audio" aria-label="Lectura del tema"></div>
        ${unavailable ? `<p class="callout">Este navegador no ofrece Math.${e(data.capability)}(). Puedes leer la ficha y consultar el resultado de referencia.</p>` : ''}
        <section id="lesson" class="lesson-content topic-theory" aria-label="Explicación del tema">
          ${teachingMarkup(data.teaching)}
          ${data.sections.map((section) => `<h3>${e(section.title)}</h3><p>${e(section.text)}</p>`).join('')}
          ${topic.alternatives?.length ? `<section aria-label="Cuándo elegir otra opción"><h3>Cuándo elegir otra opción</h3><ul>${topic.alternatives.map(({ id, when }) => `<li>${topicLink(byId.get(id))} <span>${e(when)}</span></li>`).join('')}</ul></section>` : ''}
          ${examples
            .map(
              (example, i) => `<section><h3>${e(example.title ?? 'Predice y experimenta')}</h3>
            ${i && example.explanation ? `<p>${e(example.explanation)}</p>` : ''}
            <pre data-language="${e(example.language)}">${e(example.code)}</pre>
            <details class="example-expected"><summary>Comparar ${i ? 'con el resultado' : 'y entender el resultado'} de referencia</summary>
            ${!i && example.explanation ? `<p>${e(example.explanation)}</p>` : ''}
            <pre tabindex="0">${e(example.observation ?? (example.sample ? JSON.stringify(example.sample.expected) : example.stdout))}</pre></details></section>`,
            )
            .join('')}
          ${data.experiment ? `<h3>Tu turno</h3><p>${e(data.experiment)}</p>` : ''}
        </section>
        <div data-topic-trace></div><details class="topic-glossary"><summary>Consultar términos de programación</summary><dl>${glossary.map(([term, definition]) => `<dt>${e(term)}</dt><dd>${e(definition)}</dd>`).join('')}</dl></details>
        <section data-topic-practice aria-label="Práctica del tema"></section>
        ${routeId === 'fundamentos' ? earlierDrafts(topic, catalog.aliases, root.ownerDocument) : ''}
        <nav class="topic-neighbors" aria-label="Secuencia de conceptos">${neighbors.join('')}</nav>
        <footer class="topic-footer"><h3>Aplica el concepto en ${e(route.name)}</h3><p>${unlocked ? 'La lección de referencia está disponible en tu recorrido.' : 'Para entregar el proyecto, completa primero los pasos previos de la ruta.'}</p>
        <a class="btn small" href="#/leccion/${routeId}/${topic.reference}/aprender">Ver lección de referencia →</a><p>${e(reference.title)}</p>
        ${next ? `<a class="text-link" href="#/leccion/${routeId}/${next.id}/aprender">Mi siguiente paso en la ruta →</a>` : ''}</footer>
        <details class="topic-sources"><summary>Fuentes y documentación</summary>${data.sources.map((source) => `<p><a class="text-link" href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e(source.title)}</a></p>`).join('')}</details>`;
      cleanups.push(
        mountCodeExamples(
          article.querySelector('#lesson'),
          { examples },
          {
            context: draftScope + topic.id,
            ...exerciseOptions,
          },
        ),
        mountLessonAudio(article),
      );
      if (data.walkthrough)
        mountWalkthrough(
          article.querySelector('[data-topic-trace]'),
          data.example.code,
          data.walkthrough,
        );
      const practice = article.querySelector('[data-topic-practice]');
      if (data.teaching) {
        const reasoning = root.ownerDocument.createElement('div');
        practice.append(reasoning);
        const reasoningId = routeId === 'fundamentos' ? topic.id : routeId + '/' + topic.id;
        cleanups.push(mountTopicReasoning(reasoning, { id: reasoningId, teaching: data.teaching }));
      }
      if (!unavailable) {
        const activities = [
          ['guided', 'Implementa con apoyo'],
          ['bug', 'Reescribe, comprueba y corrige'],
          ['challenge', 'Integra en una situación nueva'],
        ]
          .filter(([key]) => data[key])
          .map(([key, title]) => ({
            ...data[key],
            id: topic.id + '-' + key,
            title,
          }));
        activities.push(...(data.practices ?? []));
        for (const activity of activities) {
          const body = root.ownerDocument.createElement('div');
          practice.append(body);
          cleanups.push(
            mountTopicExercise(
              body,
              { ...activity, type: 'javascript' },
              activity.title,
              draftScope + topic.id,
              exerciseOptions,
            ),
          );
        }
      }
      article.querySelector('h2').focus({ preventScroll: true });
      if (scroll) article.querySelector('h2').scrollIntoView?.({ block: 'start' });
    } catch {
      if (!alive || version !== revision) return;
      disposeContent();
      article.innerHTML =
        '<p role="alert">No pudimos cargar este tema. Tus borradores se conservan.</p><button class="btn small" data-topic-retry>Reintentar tema</button>';
      article.querySelector('button').onclick = () => showTopic();
    }
  }
  drawIndex();
  void showTopic();
  return () => {
    alive = false;
    revision++;
    disposeContent();
    root.onclick = null;
    search.oninput = search.onkeydown = null;
  };
}
