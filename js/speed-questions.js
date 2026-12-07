import { shuffle } from "./game.js";
import { prepareClue } from "./speed-clue.js";
import { categoryArticles, lookup, quizMaterial, randomArticles } from "./wikipedia.js";

async function buildOptions(article, material, signal) {
  const articles = new Map([[article.id, article]]);
  const titles = new Set([article.title]);
  const include = candidates => {
    for (const candidate of shuffle(candidates)) {
      if (articles.size === 4) break;
      if (articles.has(candidate.id) || titles.has(candidate.title)) continue;
      articles.set(candidate.id, candidate);
      titles.add(candidate.title);
    }
  };
  // Categories are normally enough. Links provide related options when categories are small.
  for (const title of shuffle(material.categories).slice(0, 2)) {
    include(await categoryArticles(title, signal));
    if (articles.size === 4) break;
  }
  if (articles.size < 4 && material.links.length) {
    const links = shuffle(material.links).slice(0, 20);
    include([...(await lookup(links, signal)).values()]);
  }
  for (let attempt = 0; attempt < 2 && articles.size < 4; attempt++) {
    include(await randomArticles(8, signal));
  }
  return articles.size === 4 ? shuffle([...articles.values()]) : null;
}

export async function prepareSpeedQuestion(round) {
  const { signal } = round.controller;
  for (let attempt = 0; attempt < 10; attempt++) {
    if (!round.buffer.length) round.buffer.push(...shuffle(await randomArticles(5, signal)));
    const article = round.buffer.shift();
    if (!article || round.sources.has(article.id)) continue;
    const material = await quizMaterial(article.id, signal);
    if (!material) {
      round.sources.add(article.id);
      continue;
    }
    const { id, title } = material;
    const canonical = { id, title };
    if (!round.sources.has(id)) {
      const passage = prepareClue(title, material.aliases, material.extract);
      if (passage) {
        const options = await buildOptions(canonical, material, signal);
        if (options) {
          round.sources.add(article.id);
          round.sources.add(id);
          return { ...passage, options, answer: options.findIndex(option => option.id === id) };
        }
      }
    }
    round.sources.add(article.id);
  }
  throw new Error("早押しクイズの問題を用意できませんでした。");
}
