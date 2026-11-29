import { parse } from 'acorn';
import { topicIndex } from '../js/domain/topics.js';
import { isPublished } from '../js/domain/curriculum.js';

export function conceptCatalogErrors(catalog, route, guides) {
  const errors = [];
  const published = new Map(route.lessons.filter(isPublished).map((lesson) => [lesson.id, lesson]));
  const topics = topicIndex(catalog);
  const visited = new Set();
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const remainingGuides = new Map(guides.map((guide) => [guide.id, guide]));
  const groups = new Set();
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  const slug = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
  for (const group of catalog.groups) {
    if (!slug(group.id) || groups.has(group.id) || !text(group.title) || !group.topics.length)
      errors.push('Grupo inválido: ' + group.id);
    groups.add(group.id);
  }
  for (const topic of topics) {
    const { id, reference, terms, requires, body } = topic;
    const related = published.get(reference);
    if (
      !related ||
      !slug(id) ||
      visited.has(id) ||
      !text(topic.title) ||
      topic.title === related.title
    )
      errors.push('Tema, título o lección de referencia inválidos: ' + id);
    if (!Array.isArray(terms) || !terms.length || terms.some((term) => !text(term)))
      errors.push('Términos de búsqueda inválidos: ' + id);
    if (!Array.isArray(requires) || requires.some((base) => !visited.has(base)))
      errors.push('Bases fuera de secuencia: ' + id);
    const alternatives = topic.alternatives;
    if (
      alternatives !== undefined &&
      (!Array.isArray(alternatives) ||
        !alternatives.length ||
        alternatives.some(
          (entry) => !byId.has(entry?.id) || entry.id === id || !text(entry.when),
        ) ||
        new Set(alternatives.map((entry) => entry.id)).size !== alternatives.length)
    )
      errors.push('Comparación sin destino válido o repetida: ' + id);
    visited.add(id);
    if (topic.guide) {
      const guide = remainingGuides.get(id);
      if (!guide || body) errors.push('Ficha de consulta inválida: ' + id);
      for (const requirement of guide?.requires ?? []) {
        const base = catalog.aliases[requirement] ?? requirement;
        if (base === id || !visited.has(base))
          errors.push('Base de ficha especializada fuera de secuencia: ' + id + ' → ' + base);
      }
      remainingGuides.delete(id);
      continue;
    }
    if (
      !text(body?.outcome) ||
      !text(body?.experiment) ||
      body?.sections?.length < 3 ||
      !body?.sections?.every((section) => text(section.title) && text(section.text)) ||
      !text(body.example?.code) ||
      !text(body.example?.explanation) ||
      (!text(body.example?.stdout) && !body.example?.sample) ||
      (body.example?.environment === 'local' && !text(body.example?.environmentNote)) ||
      !body.sources?.length ||
      !body.sources.every((item) => item.url?.startsWith('https://') && text(item.title))
    )
      errors.push('Ficha sin teoría, práctica, ejemplo completo o fuente: ' + id);
    if (body?.walkthrough !== undefined) {
      const lines = text(body.example?.code) ? body.example.code.split('\n').length : 0;
      if (
        !Array.isArray(body.walkthrough) ||
        !body.walkthrough.length ||
        body.walkthrough.some(
          (step) =>
            !Number.isInteger(step?.line) ||
            step.line < 1 ||
            step.line > lines ||
            !text(step.state) ||
            !text(step.explanation),
        )
      )
        errors.push('Traza fuera del ejemplo o incompleta: ' + id);
    }
    const exampleIds = new Set([body?.example?.id ?? id + '-example']);
    for (const example of body?.examples ?? []) {
      if (
        !slug(example.id) ||
        exampleIds.has(example.id) ||
        !text(example.title) ||
        !text(example.code) ||
        !text(example.explanation) ||
        (typeof example.stdout !== 'string' && !example.sample) ||
        (example.environment === 'local' && !text(example.environmentNote))
      )
        errors.push('Ejemplo complementario inválido o repetido: ' + id + '/' + example.id);
      exampleIds.add(example.id);
    }
  }
  if (remainingGuides.size)
    errors.push(
      'Fichas de consulta anteriores ausentes: ' + [...remainingGuides.keys()].join(', '),
    );
  for (const [alias, target] of Object.entries(catalog.aliases))
    if (!published.has(alias) || byId.get(target)?.reference !== alias)
      errors.push('Redirección inválida: ' + alias);
  for (const reference of published.keys())
    if (!Object.hasOwn(catalog.aliases, reference))
      errors.push('Lección sin concepto de referencia: ' + reference);
  return errors;
}

// Reviewed Math reference: method inventory is independent of the lesson data.
export const MATH_METHODS = [
  'abs',
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atanh',
  'atan2',
  'cbrt',
  'ceil',
  'clz32',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'f16round',
  'floor',
  'fround',
  'hypot',
  'imul',
  'log',
  'log1p',
  'log2',
  'log10',
  'max',
  'min',
  'pow',
  'random',
  'round',
  'sign',
  'sin',
  'sinh',
  'sqrt',
  'sumPrecise',
  'tan',
  'tanh',
  'trunc',
];
export const MATH_CONSTANTS = ['E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'PI', 'SQRT1_2', 'SQRT2'];

export function mathReferences(code) {
  const references = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (
      node.type === 'MemberExpression' &&
      node.object.type === 'Identifier' &&
      node.object.name === 'Math'
    ) {
      const name = node.computed ? node.property.value : node.property.name;
      if (typeof name === 'string') references.add(name);
    }
    for (const value of Object.values(node))
      if (value && typeof value === 'object')
        Array.isArray(value) ? value.forEach(visit) : visit(value);
  }
  visit(parse(code, { ecmaVersion: 2024, sourceType: 'script' }));
  return references;
}

export function mathCoverageErrors(catalog) {
  const errors = [];
  const guides = new Map(catalog.guides.map((guide) => [guide.id, guide]));
  for (const [kind, names] of [
    ['methods', MATH_METHODS],
    ['constants', MATH_CONSTANTS],
  ]) {
    const coverage = catalog.mathCoverage?.[kind] ?? {};
    for (const name of Object.keys(coverage))
      if (!names.includes(name)) errors.push(`Math.${name}: referencia sin revisar`);
    for (const name of names) {
      const entry = coverage[name];
      const guide = guides.get(entry?.topic);
      const section = guide?.sections.find((section) => section.title === entry.section);
      if (!section || !new RegExp('\\b' + name + '\\b').test(section.text)) {
        errors.push(`Math.${name}: falta localizar su explicación`);
        continue;
      }
      if (
        ![guide.example, ...(guide.examples ?? [])].some((example) =>
          mathReferences(example.code).has(name),
        )
      )
        errors.push(`Math.${name}: falta un ejemplo ejecutable`);
      if (kind === 'methods') {
        const activities = [
          ...['guided', 'bug', 'challenge'].map((id) => ({ id, ...guide[id] })),
          ...(guide.practices ?? []),
        ];
        const activity = activities.find((activity) => activity.id === entry.practice);
        if (!activity?.cases?.length || !mathReferences(activity.solution).has(name))
          errors.push(`Math.${name}: falta una práctica comprobable`);
      }
    }
  }
  for (const guide of catalog.guides) {
    const exampleIds = new Set();
    for (const [index, example] of [guide.example, ...(guide.examples ?? [])].entries()) {
      const id = example.id ?? guide.id + '-example' + (index ? '-' + index : '');
      if (!/^[a-z0-9-]+$/.test(id) || exampleIds.has(id))
        errors.push(`${guide.id}: identificador de ejemplo inválido o repetido`);
      exampleIds.add(id);
    }
    const ids = new Set(['guided', 'bug', 'challenge'].map((key) => guide.id + '-' + key));
    for (const activity of guide.practices ?? []) {
      if (!/^[a-z0-9-]+$/.test(activity.id ?? '') || ids.has(activity.id) || !activity.title)
        errors.push(`${guide.id}: práctica adicional inválida`);
      ids.add(activity.id);
    }
    for (const example of guide.examples ?? [])
      if (
        !example.title ||
        !example.explanation ||
        !example.code ||
        typeof example.stdout !== 'string'
      )
        errors.push(`${guide.id}: ejemplo adicional incompleto`);
    for (const example of [guide.example, ...(guide.examples ?? [])])
      if (
        example.verification &&
        (example.verification.kind !== 'numeric-range' ||
          !Number.isFinite(example.verification.min) ||
          !Number.isFinite(example.verification.maxExclusive) ||
          example.verification.min >= example.verification.maxExclusive ||
          !example.observation)
      )
        errors.push(`${guide.id}: observación variable sin contrato`);
    if (guide.capability && !MATH_METHODS.includes(guide.capability))
      errors.push(`${guide.id}: compatibilidad desconocida`);
  }
  return errors;
}

export function codeEvidence(code) {
  const evidence = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type) evidence.add('node:' + node.type);
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      if (callee.type === 'Identifier') evidence.add('call:' + callee.name);
      if (callee.type === 'MemberExpression') {
        const name = callee.computed ? callee.property.value : callee.property.name;
        if (typeof name === 'string') evidence.add('method:' + name);
      }
    }
    for (const value of Object.values(node))
      if (value && typeof value === 'object')
        Array.isArray(value) ? value.forEach(visit) : visit(value);
  }
  visit(parse(code, { ecmaVersion: 2024, sourceType: 'script' }));
  return evidence;
}

export function editorialCoverageErrors(catalog) {
  const errors = [];
  const records = catalog.editorialCoverage ?? {};
  for (const id of Object.keys(records))
    if (!catalog.guides.some((guide) => guide.id === id))
      errors.push(`${id}: revisión de una ficha inexistente`);
  for (const guide of catalog.guides) {
    const teaching = guide.teaching;
    if (
      !teaching ||
      ['problem', 'input', 'output', 'effect', 'choice', 'question', 'criteria'].some(
        (key) => typeof teaching[key] !== 'string' || !teaching[key].trim(),
      ) ||
      !Array.isArray(teaching.uses) ||
      !teaching.uses.length ||
      teaching.uses.some((use) => typeof use !== 'string' || !use.trim())
    )
      errors.push(`${guide.id}: faltan propósito, contrato, usos o criterios de decisión`);
    if (!guide.example.explanation)
      errors.push(`${guide.id}: el primer ejemplo no tiene razonamiento`);
    const record = records[guide.id];
    if (!Array.isArray(record?.skills) || !record.skills.length || !record.scope) {
      errors.push(`${guide.id}: falta revisión de habilidades y alcance`);
      continue;
    }
    const examples = [guide.example, ...(guide.examples ?? [])];
    const activities = [
      ...['guided', 'bug', 'challenge'].map((id) => ({ id, ...guide[id] })),
      ...(guide.practices ?? []),
    ];
    const application = activities.find((activity) => activity.id === record.application);
    if (
      activities.some((activity) => activity.entrypoint) &&
      !guide.requires.includes('js-funciones-y-retorno')
    )
      errors.push(`${guide.id}: las aplicaciones requieren explicar funciones y retorno antes`);
    if (!application || application.starter !== '' || application.syntax)
      errors.push(`${guide.id}: falta aplicación de escritura libre sin método impuesto`);
    for (const skill of record.skills) {
      const section = guide.sections.find((section) => section.title === skill.section);
      const example = examples[skill.example];
      const activity = activities.find((activity) => activity.id === skill.practice);
      if (!skill.name || !section || !example || !activity) {
        errors.push(`${guide.id}/${skill.name}: correspondencia incompleta`);
        continue;
      }
      if (
        skill.evidence &&
        (!codeEvidence(example.code).has(skill.evidence) ||
          !codeEvidence(activity.solution).has(skill.evidence))
      )
        errors.push(
          `${guide.id}/${skill.name}: la operación anunciada no se usa en el ejemplo y la práctica`,
        );
    }
  }
  return errors;
}
