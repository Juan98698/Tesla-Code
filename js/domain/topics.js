import { isPublished } from './curriculum.js';

export const topicCollections = {
  fundamentos: {
    segment: 'javascript',
    label: 'Fundamentos con JavaScript',
    title: 'JavaScript por conceptos',
    catalog: 'content/learning/javascript-concepts.json',
    hint: 'Ej. let, ?., .map(), SOLID',
  },
  algoritmia: {
    segment: 'algoritmia',
    label: 'Algoritmia con JavaScript',
    title: 'Algoritmia por conceptos',
    catalog: 'content/learning/algoritmia-concepts.json',
    hint: 'Ej. Big O, colas, BFS, mochila',
  },
};

export const topicRouteForSegment = (segment) =>
  Object.keys(topicCollections).find((id) => topicCollections[id].segment === segment);

export const topicHref = (id, route = 'fundamentos') =>
  `#/practica/${topicCollections[route].segment}/temas${id ? '/' + id : ''}`;
export const foldTopic = (text) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
// Consultation has its own sequence. References point back to published lessons.
export function topicIndex(catalog) {
  return catalog.groups.flatMap(({ id, title, optional, topics }) =>
    topics.map((topic) => ({ ...topic, group: id, groupName: title, optional: !!optional })),
  );
}

const normalizeTopic = (value) =>
  (foldTopic(value).match(/[\p{L}\p{N}_$]+/gu) ?? [])
    .filter(
      (word) =>
        !['metodo', 'metodos', 'method', 'javascript', 'de', 'del', 'el', 'la'].includes(word),
    )
    .join(' ');

export function filterTopics(topics, query) {
  const folded = foldTopic(query);
  if (!folded) return topics;
  const normalized = normalizeTopic(query);
  const words = normalized.split(' ').filter(Boolean);
  const terms = (topic) => [topic.title, ...topic.terms];
  const exact = topics.filter((topic) => terms(topic).some((term) => foldTopic(term) === folded));
  if (!words.length) return exact;
  // A qualified method name points directly to its API. An operator-only query
  // keeps its punctuation so ===, ?? and ?. remain distinguishable.
  if (/\.|\(/u.test(query)) {
    const api = topics.filter((topic) =>
      terms(topic).some((term) => /[.(]/u.test(term) && normalizeTopic(term) === normalized),
    );
    if (api.length) return api;
  }
  const exactIds = new Set(exact.map((topic) => topic.id));
  const matching = topics.filter((topic) => {
    const text = normalizeTopic([topic.groupName, ...terms(topic)].join(' '));
    return words.every((word) => text.includes(word));
  });
  return [...exact, ...matching.filter((topic) => !exactIds.has(topic.id))];
}

export function guideErrors(guides, route) {
  const errors = [];
  const known = new Set(route.lessons.filter(isPublished).map((lesson) => lesson.id));
  for (const guide of guides) {
    if (known.has(guide.id)) errors.push(`ID repetido: ${guide.id}`);
    if (!known.has(guide.after)) errors.push(`Orden inválido: ${guide.id}`);
    if (!guide.requires?.length || guide.requires.some((id) => !known.has(id)))
      errors.push(`Bases inválidas: ${guide.id}`);
    if (
      !guide.title ||
      !guide.outcome ||
      !Array.isArray(guide.sections) ||
      guide.sections.length < 3
    )
      errors.push(`Explicación incompleta: ${guide.id}`);
    if (!guide.example?.code || typeof guide.example.stdout !== 'string')
      errors.push(`Ejemplo ausente: ${guide.id}`);
    for (const field of ['guided', 'bug', 'challenge'])
      if (!guide[field]?.prompt || !guide[field]?.solution || !guide[field]?.cases?.length)
        errors.push(`Falta ${field}: ${guide.id}`);
    if (
      !guide.sources?.length ||
      !guide.sources.every((source) => source.url.startsWith('https://developer.mozilla.org/'))
    )
      errors.push(`Fuente inválida: ${guide.id}`);
    known.add(guide.id);
  }
  return errors;
}

export function javascriptErrorHelp(message) {
  if (/TypeError.*constant|Assignment to constant/isu.test(message))
    return 'Intentaste reasignar un nombre declarado con const. Si el problema exige cambiar su valor, revisa la declaración con let.';
  if (/ReferenceError/iu.test(message))
    return 'Hay un nombre que JavaScript no encuentra. Comprueba su declaración, las mayúsculas y el lugar donde está disponible.';
  if (/SyntaxError/iu.test(message))
    return 'JavaScript no puede interpretar una instrucción. Revisa comillas, paréntesis y llaves cerca de la línea indicada; el problema también puede estar en la anterior.';
  if (/TypeError/iu.test(message))
    return 'Una operación recibió un valor incompatible. Revisa qué dato llega, su tipo y si la propiedad o función existe.';
  return 'Compara lo esperado con lo observado y cambia una sola cosa para contrastar tu hipótesis. Consulta también el mensaje técnico.';
}
