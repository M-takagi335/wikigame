import { characters, collectCharacters, mask, normalize, positions, replacements, shuffle } from "./game.js";
import { missingTitles, randomArticles } from "./wikipedia.js";

const rounds = 10;
const titleKey = title => normalize(title.replace(/_/g, " ").replace(/ +/g, " ").trim());

async function fetchArticles(round, count) {
  const articles = await randomArticles(count, round.controller.signal);
  if (round.mode !== "free") collectCharacters(round.pool, articles);
  return shuffle(articles);
}

async function sourceArticles(round, count) {
  const sources = [];
  for (const article of await fetchArticles(round, count)) {
    if (round.sources.has(article.id)) continue;
    round.sources.add(article.id);
    sources.push(article);
  }
  return sources;
}

function fillCandidates(pool, question) {
  return replacements(pool, question.answer).slice(0, 24).map(char => ({
    char, title: question.before + char + question.after
  }));
}

function fakeCandidates(pool, article) {
  const original = characters(article.title);
  const edits = shuffle(positions(article)).map(edit => ({
    ...edit, candidates: replacements(pool, edit.answer, true)
  }));
  const candidates = [];
  const seen = new Set([titleKey(article.title)]);
  // Try different positions before trying additional replacements at each position.
  for (let index = 0; index < 8 && candidates.length < 16; index++) {
    for (const edit of edits) {
      const char = edit.candidates[index];
      if (!char) continue;
      const title = edit.before + char + edit.after;
      const key = titleKey(title);
      if (seen.has(key)) continue;
      const parts = characters(title);
      if (parts.length !== original.length || parts[edit.position] !== char ||
          parts.some((part, i) => i !== edit.position && part !== original[i])) continue;
      seen.add(key);
      candidates.push({ article, title, change: { position: edit.position, from: edit.answer, to: char } });
      if (candidates.length === 16) break;
    }
  }
  return candidates;
}

async function confirm(round, tasks) {
  // A task needs either one fake title or three distractors. Batch exact-title checks.
  for (let attempt = 0; attempt < 6; attempt++) {
    const checks = tasks.filter(task => task.accepted.length < task.count && task.candidates.length)
      .map(task => ({ task, batch: task.candidates.splice(0, task.count + 1) }));
    if (!checks.length) return;
    const titles = checks.flatMap(({ batch }) => batch.map(candidate => candidate.title));
    const missing = await missingTitles(titles, round.controller.signal);
    for (const { task, batch } of checks) {
      for (const candidate of batch) {
        if (!missing.has(candidate.title)) continue;
        const key = titleKey(candidate.title);
        if (task.used.has(key)) continue;
        task.used.add(key);
        task.accepted.push(candidate);
        if (task.accepted.length === task.count) break;
      }
    }
  }
}

async function supply(round, tasks) {
  for (const task of tasks) task.candidates = task.generate(round.pool);
  if (tasks.some(task => task.candidates.length < task.count)) {
    // Two bounded attempts to fill scarce scripts with more random titles.
    for (let attempt = 0; attempt < 2; attempt++) {
      await fetchArticles(round, 16);
      for (const task of tasks) task.candidates = task.generate(round.pool);
      if (tasks.every(task => task.candidates.length >= task.count)) break;
    }
  }
  await confirm(round, tasks);
}

const task = (count, generate, used = new Set()) => ({ count, generate, used, candidates: [], accepted: [] });

export async function prepareFill(round, progress) {
  for (let attempt = 0; attempt < 8 && round.questions.length < rounds; attempt++) {
    const articles = await sourceArticles(round, rounds - round.questions.length);
    const questions = articles.map(mask).filter(Boolean);
    if (round.mode === "choice") {
      const tasks = questions.map(question => task(3, pool => fillCandidates(pool, question)));
      await supply(round, tasks);
      for (const [index, question] of questions.entries()) {
        const { accepted, count } = tasks[index];
        if (accepted.length === count) {
          question.choices = shuffle([question.answer, ...accepted.map(candidate => candidate.char)]);
        }
      }
    }
    round.questions.push(...questions.filter(question => round.mode === "free" || question.choices));
    progress(round.questions.length);
  }
  if (round.questions.length < rounds) throw new Error("10問分の記事を用意できませんでした。");
}

export async function prepareFakeBatch(round, count) {
  const result = [];
  const realCount = round.mode === "real" ? 1 : 3;
  for (let attempt = 0; attempt < 6 && result.length < count; attempt++) {
    const needed = (count - result.length) * 4 - round.buffer.length;
    if (needed > 0) round.buffer.push(...await sourceArticles(round, needed));
    const groups = [];
    while (round.buffer.length >= 4 && groups.length < count - result.length) {
      const articles = shuffle(round.buffer.splice(0, 4));
      const real = articles.slice(0, realCount).map(article => ({ article, title: article.title, change: null }));
      const used = new Set(real.map(option => titleKey(option.title)));
      if (used.size !== real.length || articles.slice(realCount).some(article => !positions(article).length)) continue;
      const tasks = articles.slice(realCount).map(article => task(1, pool => fakeCandidates(pool, article), used));
      groups.push({ real, tasks });
    }
    if (!groups.length) continue;
    await supply(round, groups.flatMap(group => group.tasks));
    for (const { real, tasks } of groups) {
      if (tasks.some(task => task.accepted.length !== 1)) continue;
      const options = shuffle([...real, ...tasks.map(task => task.accepted[0])]);
      const answer = options.findIndex(option => round.mode === "real" ? !option.change : Boolean(option.change));
      result.push({ options, answer });
    }
    // Start playing as soon as this batch contains a usable question.
    if (result.length) return result;
  }
  throw new Error("問題を用意できませんでした。");
}
