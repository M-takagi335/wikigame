import { characters, normalize } from "./game.js";
import { articleLink, extracts, lookup, prepare } from "./wikipedia.js";
import { clearHistory, history, save, statistics } from "./storage.js";

const main = document.querySelector("main");
const names = { free: "自由入力", choice: "4択" };
const license = "https://creativecommons.org/licenses/by-sa/4.0/deed.ja";
const dateFormat = new Intl.DateTimeFormat("ja", { dateStyle: "medium", timeStyle: "short" });
const labels = { top: "一文字穴埋め", history: "プレイ履歴", help: "遊び方", play: "プレイ中", result: "結果" };
let screen;
let round;

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function button(text, action, primary = false) {
  const node = element("button", { type: "button", class: primary ? "primary" : "" }, text);
  node.addEventListener("click", action);
  return node;
}

const section = (...children) => element("section", { class: "content" }, ...children);
const actions = (...children) => element("div", { class: "actions" }, ...children);
const heading = (text) => element("h1", { tabindex: "-1" }, text);
const paragraph = (text, className = "") => element("p", { class: className }, text);
const link = (text, href) => element("a", { href }, text);
const external = (text, href) => element("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
const score = (current = round) => current.entries.filter(entry => entry.correct).length;
const topButton = () => button("トップへ戻る", () => setRoute("top"));
const masked = question => question.before + "□" + question.after;
const statusLabel = entry => entry.skipped ? "不正解（スキップ）" :
  entry.correct ? entry.alternate ? "正解（別解）" : "正解" : "不正解";

function record(mode, stats = statistics(mode)) {
  const { best, count } = stats;
  return element("dl", { class: "record" },
    element("div", {}, element("dt", {}, "最高記録"), element("dd", {}, count ? `${best} / 10` : "—")),
    element("div", {}, element("dt", {}, "累計プレイ"), element("dd", {}, `${count}回`))
  );
}

function render(name, content) {
  screen = name;
  document.title = `知偶録 — ${labels[name]}`;
  main.replaceChildren(content);
  document.querySelectorAll(".site-header a").forEach(anchor => {
    if (anchor.hash === `#${name}`) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  });
  main.querySelector("h1")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function renderTop() {
  const descriptions = {
    free: "空欄に入る一文字を入力。Wikipediaにある別の記事も正解になります。",
    choice: "同じ文字種の4つの候補から、空欄に入る一文字を選びます。"
  };
  const cards = Object.keys(names).map(mode => element("section", { class: "panel mode" },
    element("h2", {}, names[mode] + "モード"), paragraph(descriptions[mode]),
    record(mode), button(names[mode] + "で始める", () => start(mode), mode === "free")
  ));
  render("top", element("div", {},
    element("section", { class: "hero" }, heading("一文字穴埋め"), paragraph("遊ぶたび、知らない知識に出会う。")),
    element("div", { class: "mode-grid" }, ...cards)
  ));
}

function replaceRoute(name) {
  window.history.replaceState(null, "", `#${name}`);
}

function setRoute(name) {
  if (location.hash === `#${name}`) navigate();
  else location.hash = name;
}

function navigate() {
  const name = location.hash.slice(1);
  if (name === "play" && round && screen === "play") return;
  if (name === "result" && round?.finished && screen === "result") return;
  if (round && !round.finished && !window.confirm("プレイを終了して移動しますか？")) {
    replaceRoute("play");
    return;
  }
  round?.controller.abort();
  round = null;
  if (name === "history") renderHistory();
  else if (name === "help") renderHelp();
  else {
    if (name !== "top") replaceRoute("top");
    renderTop();
  }
}

window.addEventListener("hashchange", navigate);
document.querySelector(".jump").addEventListener("click", event => {
  event.preventDefault();
  main.focus();
});
window.addEventListener("beforeunload", event => {
  if (round && !round.finished) {
    event.preventDefault();
    event.returnValue = "";
  }
});

function start(mode) {
  round?.controller.abort();
  round = {
    mode, questions: [], entries: [], controller: new AbortController(),
    pending: false, finished: false
  };
  replaceRoute("play");
  void prepareRound(round);
}

async function prepareRound(current) {
  const progress = paragraph(`問題を取得中… ${current.questions.length} / 10`);
  progress.setAttribute("role", "status");
  render("play", section(heading(names[current.mode] + "モード"), progress, topButton()));
  try {
    await prepare(current, count => { progress.textContent = `問題を取得中… ${count} / 10`; });
    if (round === current) {
      current.summaries = extracts(current.questions.map(question => question.article),
        current.controller.signal).catch(() => null);
      renderQuestion();
    }
  } catch {
    if (round !== current) return;
    progress.className = "error";
    progress.textContent = "問題を用意できませんでした。通信状況を確認して再試行してください。";
    progress.after(actions(button("再試行", () => prepareRound(current), true)));
  }
}

function renderQuestion() {
  const current = round;
  const index = current.entries.length;
  const question = current.questions[index];
  const counter = paragraph(`第${index + 1}問 / 10　正解 ${score()}問`);
  const progress = element("progress", { value: index, max: 10, "aria-label": "回答済みの問題数" });
  const display = element("h2", { class: "question", "aria-label": question.before + " 空欄 " + question.after },
    question.before, element("span", { class: "blank", "aria-hidden": "true" }, "□"), question.after);
  const form = element("form", { "aria-label": "回答" });
  const notice = paragraph("", "error");
  notice.setAttribute("role", "status");
  const response = element("div", { class: "feedback" });
  const skip = button("スキップ", () => void answer(null));
  let input;

  async function answer(raw) {
    if (round !== current || current.pending || current.entries.length !== index) return;
    const typed = raw === null ? null : raw.trim();
    if (typed !== null && characters(typed).length !== 1) {
      notice.textContent = "一文字を入力してください。";
      input?.focus();
      return;
    }
    current.pending = true;
    const controls = [...form.querySelectorAll("button, input")];
    controls.forEach(control => { control.disabled = true; });
    let correct = typed !== null && normalize(typed) === normalize(question.answer);
    let alternate = null;
    try {
      if (!correct && typed !== null && current.mode === "free") {
        notice.textContent = "Wikipediaで回答を確認中…";
        const title = question.before + typed + question.after;
        alternate = (await lookup([title], current.controller.signal)).get(title) ?? null;
        correct = Boolean(alternate);
      }
    } catch {
      if (round !== current) return;
      notice.textContent = "回答を確認できませんでした。「回答する」を押すと再試行できます。";
      controls.forEach(control => { control.disabled = false; });
      form.querySelector('[data-submit]')?.focus();
      return;
    } finally {
      current.pending = false;
    }
    if (round !== current) return;
    const entry = { question, typed, correct, alternate, skipped: typed === null };
    current.entries.push(entry);
    progress.value = current.entries.length;
    counter.textContent = `第${index + 1}問 / 10　正解 ${score()}問`;
    form.hidden = true;
    notice.textContent = "";
    reveal(current, entry, response);
  }

  if (current.mode === "free") {
    input = element("input", {
      id: "answer", name: "answer", autocomplete: "off", autocapitalize: "none",
      spellcheck: "false", "aria-describedby": "answer-status"
    });
    notice.id = "answer-status";
    let composing = false;
    input.addEventListener("compositionstart", () => { composing = true; });
    input.addEventListener("compositionend", () => { composing = false; });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing && !composing && event.keyCode !== 229) {
        event.preventDefault();
      }
    });
    const submit = button("回答する", () => { if (!composing) void answer(input.value); }, true);
    submit.dataset.submit = "";
    form.append(element("label", { for: "answer" }, "空欄の一文字"), actions(input, submit), skip);
  } else {
    const options = question.choices.map(char => button(char, () => void answer(char)));
    form.append(element("div", { class: "options" }, ...options), actions(skip));
  }
  form.addEventListener("submit", event => event.preventDefault());
  render("play", element("section", { class: "game" },
    element("div", { class: "game-head" }, heading(names[current.mode] + "モード"), topButton()),
    counter, progress, element("div", { class: "panel" }, display, form, notice, response)
  ));
}

function reveal(current, entry, response) {
  const article = entry.alternate ?? entry.question.article;
  const outcome = element("h3", { class: entry.correct ? "good" : "bad", tabindex: "-1" }, statusLabel(entry));
  const summary = paragraph("記事概要を取得中…", "article-copy");
  summary.setAttribute("role", "status");
  const attribution = paragraph("", "muted");
  attribution.hidden = true;
  attribution.append("出典：日本語版Wikipediaの執筆者（", external("記事と編集履歴", articleLink(article)),
    "）。冒頭部分をプレーンテキストで抜粋。", external("CC BY-SA 4.0", license), "。");
  response.append(outcome,
    element("p", {}, "自分の回答：",
      element("strong", { class: entry.correct ? "good" : "bad" }, entry.typed ?? "スキップ"),
      "　元の正解：", element("strong", { class: "good" }, entry.question.answer)),
    element("h3", {}, article.title),
    entry.alternate ? paragraph(`完成したタイトル：${entry.question.before}${entry.typed}${entry.question.after}`) : "",
    summary, attribution, paragraphLink(article),
    entry.alternate ? external(`元の出題記事「${entry.question.article.title}」`, articleLink(entry.question.article)) : "",
    actions(button(current.entries.length === 10 ? "結果を見る" : "次の問題へ", () => {
      if (round !== current) return;
      if (current.entries.length === 10) finish(current);
      else if (response.isConnected) renderQuestion();
    }, true))
  );
  outcome.focus();
  const summaries = entry.alternate ? extracts([article], current.controller.signal) : current.summaries;
  void summaries.then(result => {
    if (!result) throw new Error("Article summaries unavailable");
    const text = result.get(article.id);
    summary.textContent = text || "記事概要がありません。リンクから記事を確認できます。";
    attribution.hidden = !text;
  }).catch(() => { summary.textContent = "記事概要を取得できませんでした。リンクから記事を確認できます。"; });
}

const paragraphLink = article => element("p", {}, external("Wikipediaで記事を読む ↗", articleLink(article)));

function review(entries) {
  return entries.map((entry, index) => {
    const { question, alternate } = entry;
    return element("details", {},
      element("summary", {}, `${index + 1}. ${masked(question)}　`,
        element("span", { class: entry.correct ? "good" : "bad" }, statusLabel(entry))),
      paragraph(`自分の回答：${entry.typed ?? "スキップ"}　元の正解：${question.answer}`),
      element("p", {}, "元の記事：", external(question.article.title, articleLink(question.article))),
      alternate ? element("p", {}, "別解の記事：", external(alternate.title, articleLink(alternate))) : paragraph("別解：なし")
    );
  });
}

function finish(current) {
  if (current.finished) return;
  current.finished = true;
  const total = score(current);
  const stats = statistics(current.mode);
  const entries = current.entries.map(({ question, alternate, ...entry }) => ({
    ...entry,
    question: { ...question, article: { ...question.article, url: articleLink(question.article) } },
    alternate: alternate && { ...alternate, url: articleLink(alternate) }
  }));
  const play = {
    id: crypto.randomUUID(), date: new Date().toISOString(), mode: current.mode,
    score: total, rate: total * 10, best: Math.max(stats.best, total), count: stats.count + 1, entries
  };
  const stored = save(play);
  replaceRoute("result");
  render("result", section(heading("プレイ結果"), element("div", { class: "panel" },
    paragraph(names[current.mode] + "モード", "muted"),
    paragraph(`${play.score} / 10`, "score"), paragraph(`正答率 ${play.rate}%`),
    record(current.mode, play),
    stored ? "" : paragraph("ブラウザに履歴を保存できませんでした。このページを閉じると今回の記録は消えます。", "error"),
    element("ol", { class: "score-list", "aria-label": "全10問の正誤" }, ...entries.map((entry, index) =>
      element("li", { class: entry.correct ? "good" : "bad", "aria-label": `第${index + 1}問 ${statusLabel(entry)}` },
        `${index + 1} ${entry.correct ? "○" : "×"}`))),
    actions(button("もう一度プレイする", () => start(current.mode), true), topButton())
  ), element("section", { class: "help-section" }, element("h2", {}, "10問の振り返り"), ...review(entries))));
}

function renderHistory() {
  const plays = history();
  const notice = paragraph("", "error");
  notice.setAttribute("role", "status");
  const groups = Object.keys(names).map(mode => {
    const rows = plays.filter(play => play.mode === mode).map(play => element("details", {},
      element("summary", {}, `${dateFormat.format(new Date(play.date))}　${play.score} / 10（${play.score * 10}%）`),
      ...review(play.entries)
    ));
    return element("section", { class: "panel help-section" }, element("h2", {}, names[mode] + "モード"),
      record(mode, statistics(mode, plays)), ...(rows.length ? rows : [paragraph("プレイ履歴はありません。", "muted")]));
  });
  const remove = button("履歴と記録を削除", () => {
    if (!window.confirm("両モードのプレイ履歴と記録をすべて削除しますか？")) return;
    if (clearHistory()) renderHistory();
    else notice.textContent = "履歴を削除できませんでした。";
  });
  render("history", section(heading("プレイ履歴"), ...groups,
    actions(topButton(), plays.length ? remove : ""), notice));
}

function renderHelp() {
  const topic = (title, ...body) => element("section", { class: "help-section" }, element("h2", {}, title), ...body);
  render("help", section(heading("遊び方"),
    topic("1プレイ10問", paragraph("日本語版Wikipediaからランダムに選ばれた記事のタイトルを見て、空欄の一文字を当ててください。制限時間はありません。各問の回答は1回で、スキップは不正解になります。回答後は記事の冒頭を読んでから次へ進めます。")),
    topic("自由入力と4択",
      paragraph("自由入力では一文字を入力し、「回答する」を押します。英字の大文字・小文字、全角・半角の違いは区別しません。別の文字でも、完成したタイトルが日本語版Wikipediaの記事に一致すれば正解です。通常の記事へのリダイレクトも含みます。"),
      paragraph("4択では同じ文字種の候補から一つを選びます。別の記事が存在する候補は出題前に除きます。")),
    topic("プレイ記録", paragraph("最高記録、累計プレイ数、回答の振り返りはモード別にこのブラウザに保存されます。プレイ履歴画面から削除できます。")),
    topic("Wikipediaとライセンス",
      paragraph("問題作成、別解の確認、記事概要の表示のために日本語版Wikipedia（ja.wikipedia.org）に通信します。記事概要は日本語版Wikipediaの執筆者による記事の冒頭をプレーンテキストで抜粋したもので、各記事のリンクから出典と編集履歴を確認できます。"),
      element("p", {}, "記事テキストのライセンス：", external("CC BY-SA 4.0", license), "。 ",
        external("Wikimedia利用規約", "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use/ja"), "。"),
      paragraph("知偶録はWikipediaおよびWikimedia Foundationの公式サービスではありません。")),
    topButton()
  ));
}

navigate();
