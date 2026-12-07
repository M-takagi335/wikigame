import { distractors, mask, shuffle } from "./game.js";

const endpoint = "https://ja.wikipedia.org/w/api.php";
export const articleLink = (article) => `https://ja.wikipedia.org/wiki/?curid=${article.id}`;
let nextRequest = Promise.resolve();
let retryAfter = 0;
let lastRequest = 0;

async function request(parameters, signal) {
  signal.throwIfAborted();
  if (Date.now() < retryAfter) throw new Error("Wikipediaの応答を待っています。少し時間をおいて再試行してください。");
  const wait = lastRequest + 450 - Date.now();
  if (wait > 0) {
    await new Promise(resolve => setTimeout(resolve, wait));
    signal.throwIfAborted();
  }
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", ...parameters });
  lastRequest = Date.now();
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    headers: { "Api-User-Agent": "Chiguroku/1.0 (https://github.com/M-takagi335/wikigame)" }
  });
  if (response.status === 429 || response.status === 503) {
    const delay = response.headers.get("Retry-After");
    retryAfter = delay && !Number.isNaN(Number(delay))
      ? Date.now() + Number(delay) * 1000
      : Date.parse(delay) || Date.now() + 10000;
  }
  if (!response.ok) throw new Error(`Wikipedia HTTP ${response.status}`);
  const result = await response.json();
  if (result.error || !result.query) throw new Error("Wikipediaから有効な応答を取得できませんでした。");
  return result.query;
}

function query(parameters, signal) {
  const response = nextRequest.then(() => request(parameters, signal));
  nextRequest = response.catch(() => {});
  return response;
}

export async function lookup(titles, signal) {
  const validTitles = [...new Set(titles.filter(title => !/[|\u0000-\u001f\u007f]/u.test(title)))];
  const found = new Map();
  // Keep GET URLs within practical limits even for relatively long article titles.
  const batches = [];
  let batch = [];
  let length = 0;
  for (const title of validTitles) {
    const size = new URLSearchParams({ t: title }).toString().length + 3;
    if (batch.length && (length + size > 5500 || batch.length === 30)) {
      batches.push(batch);
      batch = [];
      length = 0;
    }
    batch.push(title);
    length += size;
  }
  if (batch.length) batches.push(batch);

  for (const group of batches) {
    const result = await query({ titles: group.join("|"), redirects: "1" }, signal);
    const normalized = new Map(result.normalized?.map(({ from, to }) => [from, to]));
    const pages = new Map(result.pages?.map(page => [page.title, page]));
    const redirects = new Map(result.redirects?.map(({ from, to }) => [from, to]));
    for (const title of group) {
      let target = normalized.get(title) ?? title;
      const seen = new Set();
      while (redirects.has(target) && !seen.has(target)) {
        seen.add(target);
        target = redirects.get(target);
      }
      const page = pages.get(target);
      if (page?.ns === 0 && page.pageid > 0 && !page.missing && !page.invalid) {
        found.set(title, { id: page.pageid, title: page.title });
      }
    }
  }
  return found;
}

async function addChoices(questions, signal) {
  let remaining = questions.map(question => ({
    question, pool: distractors(question.answer), available: []
  }));
  for (let i = 0; remaining.length && i < 32; i += 4) {
    const checks = remaining.map(({ question, pool, available }) => ({
      question, available, candidates: pool.slice(i, i + 4).map(char => ({
        char, title: question.before + char + question.after
      }))
    }));
    const titles = checks.flatMap(check => check.candidates.map(candidate => candidate.title));
    if (!titles.length) break;
    const found = await lookup(titles, signal);
    for (const { question, candidates, available } of checks) {
      available.push(...candidates.filter(({ title }) => !found.has(title)).map(({ char }) => char));
      if (available.length >= 3) question.choices = shuffle([question.answer, ...available.slice(0, 3)]);
    }
    remaining = remaining.filter(({ question, pool }) => !question.choices && pool.length > i + 4);
  }
}

export async function prepare(round, progress) {
  const { questions, mode, controller } = round;
  const { signal } = controller;
  const seen = new Set(questions.map(question => question.article.id));
  for (let attempt = 0; attempt < 12 && questions.length < 10; attempt++) {
    const result = await query({
      list: "random", rnnamespace: "0", rnfilterredir: "nonredirects",
      rnlimit: String(10 - questions.length)
    }, signal);
    const candidates = [];
    for (const page of result.random) {
      if (seen.has(page.id)) continue;
      seen.add(page.id);
      const question = mask({ id: page.id, title: page.title });
      if (!question) continue;
      candidates.push(question);
    }
    if (mode === "choice") await addChoices(candidates, signal);
    questions.push(...candidates.filter(question => mode === "free" || question.choices));
    progress(questions.length);
  }
  if (questions.length < 10) throw new Error("10問分の記事を用意できませんでした。");
}

export async function extracts(articles, signal) {
  const result = await query({
    prop: "extracts", pageids: articles.map(article => article.id).join("|"),
    exlimit: String(articles.length), exintro: "1", explaintext: "1"
  }, signal);
  return new Map(result.pages?.map(page => [page.pageid, page.extract?.trim() || ""]));
}
