// Shared content checks for the region quiz files, used by the
// <region>.content.test.js files. Each returns a list of offending lines so a
// test can expect it to equal [] and print what failed.
import { problems } from '../factRules.js';

// Only these factRules labels fail a quiz line; prices, hours and the rest
// stay fair game for trivia.
const BLOCKED = ['opinion', 'ranking'];

// Prompts, choices and explanations that break an opinion or ranking rule.
export function factRuleHits(quizzes) {
  const bad = [];
  for (const [id, qs] of quizzes) {
    qs.forEach((q, i) => {
      const lines = [['prompt', q.prompt], ['explanation', q.explanation], ...q.choices.map((c, j) => [`choice ${j + 1}`, c])];
      for (const [kind, text] of lines) {
        const hit = problems(text).filter((p) => BLOCKED.includes(p));
        if (hit.length) bad.push(`${id} #${i + 1} ${kind} [${hit.join(', ')}]: ${text}`);
      }
    });
  }
  return bad;
}

// Any mention of an award must name a 2025 or 2026 year.
export function awardsWithoutYear(quizzes) {
  const bad = [];
  for (const [id, qs] of quizzes) {
    qs.forEach((q, i) => {
      for (const text of [q.prompt, q.explanation, ...q.choices]) {
        if (/\bawards?\b/i.test(text) && !/\b202[56]\b/.test(text)) bad.push(`${id} #${i + 1}: ${text}`);
      }
    });
  }
  return bad;
}

// Sources must be outside sites, never our own app or site.
export function ownSiteSources(quizzes) {
  const bad = [];
  for (const [id, qs] of quizzes) {
    qs.forEach((q, i) => {
      if (String(q.source).toLowerCase().includes('landmarkhunters')) bad.push(`${id} #${i + 1}: ${q.source}`);
    });
  }
  return bad;
}
