import { readFileSync } from 'node:fs';
import { indexRoute } from '../js/domain/curriculum.js';
import { guideErrors, topicIndex } from '../js/domain/topics.js';
import { javascriptExerciseErrors } from '../js/domain/javascript-exercise.js';
import {
  mathCoverageErrors,
  editorialCoverageErrors,
  conceptCatalogErrors,
} from './learning-content-audit.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const route = indexRoute(read('content/curriculum/fundamentos.json'));
const catalog = read('content/learning/javascript-guides.json');
const conceptCatalog = read('content/learning/javascript-concepts.json');
const { guides, workshops, walkthroughs } = catalog;
const errors = guideErrors(guides, route);
errors.push(...mathCoverageErrors(catalog));
errors.push(...editorialCoverageErrors(catalog));
errors.push(...conceptCatalogErrors(conceptCatalog, route, guides));
const topics = topicIndex(conceptCatalog);
for (const [id, item] of [
  ...topics.filter((topic) => topic.body).map((topic) => [topic.id, topic.body]),
  ...guides.map((guide) => [guide.id, guide]),
  ...Object.entries(workshops),
]) {
  for (const key of ['guided', 'bug', 'challenge']) {
    if (!item[key]) continue;
    errors.push(...javascriptExerciseErrors(item[key]).map((error) => `${id}/${key}: ${error}`));
  }
  for (const activity of item.practices ?? [])
    errors.push(
      ...javascriptExerciseErrors(activity).map((error) => `${id}/${activity.id}: ${error}`),
    );
}
for (const [id, steps] of Object.entries(walkthroughs)) {
  const lesson = read(`content/lessons/fundamentos/${id}.json`);
  const lines = lesson.examples[0].code.split('\n').length;
  if (
    steps.some(
      (step) =>
        !Number.isInteger(step.line) ||
        step.line < 1 ||
        step.line > lines ||
        !step.state ||
        !step.explanation,
    )
  )
    errors.push(`Traza inválida: ${id}`);
}
if (errors.length) throw Error(errors.join('\n'));
console.log(
  `✓ ${topics.length} fichas por concepto, ${conceptCatalog.groups.length} bloques y ${Object.keys(conceptCatalog.aliases).length} lecciones de referencia.`,
);
