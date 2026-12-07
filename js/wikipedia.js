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
  if (!result.error && !result.query && parameters.generator && result.batchcomplete === true) return {};
  if (result.error || !result.query) throw new Error("Wikipediaから有効な応答を取得できませんでした。");
  return result.query;
}

function query(parameters, signal) {
  const response = nextRequest.then(() => request(parameters, signal));
  nextRequest = response.catch(() => {});
  return response;
}

async function inspect(titles, signal, resolveRedirects) {
  const validTitles = [...new Set(titles.filter(title => !/[#|\u0000-\u001f\u007f]/u.test(title)))];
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
    const parameters = { titles: group.join("|") };
    if (resolveRedirects) parameters.redirects = "1";
    const result = await query(parameters, signal);
    if (!Array.isArray(result.pages)) throw new Error("Unexpected Wikipedia title response");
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
      if (page) found.set(title, page);
    }
  }
  return found;
}

export async function lookup(titles, signal) {
  const found = new Map();
  for (const [title, page] of await inspect(titles, signal, true)) {
    if (page.ns === 0 && page.pageid > 0 && !page.missing && !page.invalid) {
      found.set(title, { id: page.pageid, title: page.title });
    }
  }
  return found;
}

export async function missingTitles(titles, signal) {
  const missing = new Set();
  // Do not resolve redirects: a redirect page exists even if its target is gone.
  for (const [title, page] of await inspect(titles, signal, false)) {
    if (page.ns === 0 && page.missing === true && !page.pageid && !page.invalid && !page.interwiki) missing.add(title);
  }
  return missing;
}

export async function randomArticles(count, signal) {
  const result = await query({
    list: "random", rnnamespace: "0", rnfilterredir: "nonredirects", rnlimit: String(count)
  }, signal);
  if (!Array.isArray(result.random)) throw new Error("Unexpected Wikipedia random response");
  return result.random.filter(page => page.ns === 0 && Number.isSafeInteger(page.id) && page.id > 0 &&
    typeof page.title === "string" && page.title).map(({ id, title }) => ({ id, title }));
}

export async function quizMaterial(id, signal) {
  const result = await query({
    pageids: String(id), redirects: "1",
    prop: "extracts|categories|links|redirects|langlinks",
    exintro: "1", explaintext: "1", exchars: "400",
    clshow: "!hidden", cllimit: "16", plnamespace: "0", pllimit: "40",
    rdnamespace: "0", rdlimit: "50", lllang: "en"
  }, signal);
  if (!Array.isArray(result.pages)) throw new Error("Unexpected Wikipedia article response");
  const page = result.pages[0];
  if (page?.ns !== 0 || page.missing || page.invalid ||
      !Number.isSafeInteger(page.pageid) || page.pageid <= 0 || typeof page.title !== "string" ||
      typeof page.extract !== "string" || !page.extract.trim()) return null;
  return {
    id: page.pageid, title: page.title, extract: page.extract,
    aliases: [
      ...(page.redirects?.map(entry => entry.title) ?? []),
      ...(result.redirects?.map(entry => entry.from) ?? []),
      ...(page.langlinks?.map(entry => entry.title ?? entry["*"]) ?? [])
    ],
    categories: page.categories?.map(entry => entry.title) ?? [],
    links: page.links?.map(entry => entry.title) ?? []
  };
}

export async function categoryArticles(title, signal) {
  const result = await query({
    generator: "categorymembers", gcmtitle: title, gcmnamespace: "0", gcmtype: "page",
    gcmlimit: "16", redirects: "1", prop: "info"
  }, signal);
  return (result.pages ?? []).filter(page => page.ns === 0 && !page.missing && !page.invalid &&
    !page.redirect && Number.isSafeInteger(page.pageid) && page.pageid > 0 &&
    typeof page.title === "string").map(({ pageid: id, title }) => ({ id, title }));
}

export async function extracts(articles, signal) {
  const result = await query({
    prop: "extracts", pageids: articles.map(article => article.id).join("|"),
    exlimit: String(articles.length), exintro: "1", explaintext: "1"
  }, signal);
  return new Map(result.pages?.map(page => [page.pageid, page.extract?.trim() || ""]));
}
