import { characters, normalize } from "./game.js";
import { fakeFeedback, fakeReview, prompt } from "./fake-view.js";
import { prepareFakeBatch, prepareFill } from "./questions.js";
import { displayPercent } from "./speed-clue.js";
import { prepareSpeedQuestion } from "./speed-questions.js";
import { pointsGraph, speedQuestion, speedRecord, speedReview, speedTotals, storeSpeedEntries } from "./speed-view.js";
import { stores } from "./storage.js";
import { actions, button, element, external, heading, license, overview, paragraph, statusLabel } from "./view.js";
import { articleLink, extracts, lookup } from "./wikipedia.js";

const main = document.querySelector("main");
const nav = document.querySelector(".site-header nav");
const games = {
  fill: {
    title: "一文字穴埋め",
    description: "Wikipediaの記事タイトルに隠された一文字を当てます。",
    modes: {
      free: ["自由入力", "空欄に入る一文字を入力。Wikipediaにある別の記事も正解になります。"],
      choice: ["4択", "同じ文字種の4つの候補から、空欄に入る一文字を選びます。"]
    }
  },
  fake: {
    title: "本物と偽物",
    description: "Wikipediaの記事名と、一文字を書き換えた偽のタイトルを見分けます。",
    modes: {
      real: ["本物を探せ", "4つのタイトルから、Wikipediaにある本物の記事名を1つ選びます。"],
      fake: ["偽物を探せ", "4つのタイトルから、一文字を書き換えた偽物の記事名を1つ選びます。"]
    }
  },
  speed: {
    title: "早押しクイズ",
    description: "一文字ずつ現れる記事の説明を読み、分かったらストップして4択で答えます。"
  }
};
const dateFormat = new Intl.DateTimeFormat("ja", { dateStyle: "medium", timeStyle: "short" });
const labels = { history: "プレイ履歴", help: "遊び方", play: "プレイ中", result: "結果" };
let screen;
let round;
let game = "fill";

const section = (...children) => element("section", { class: "content" }, ...children);
const score = (current = round) => current.entries.filter(entry => entry.correct).length;
const routeFor = (name, selected = game) => selected === "fill" ? name : name === "top" ? selected : `${selected}-${name}`;
const topButton = () => button(game === "fill" ? "トップへ戻る" : `${games[game].title}のトップへ戻る`,
  () => setRoute(routeFor("top")));
const seriesLink = () => element("a", { href: "#series" }, "シリーズトップへ戻る");
const modeName = mode => games[game].modes[mode][0];
const masked = question => question.before + "□" + question.after;

function record(mode, stats = stores[game].statistics(mode)) {
  const { best, count } = stats;
  return element("dl", { class: "record" },
    element("div", {}, element("dt", {}, "最高記録"), element("dd", {}, count ? `${best} / 10` : "—")),
    element("div", {}, element("dt", {}, "累計プレイ"), element("dd", {}, `${count}回`))
  );
}

function render(name, content) {
  screen = name;
  document.title = name === "series" ? "知偶録" :
    `知偶録 — ${games[game].title}${labels[name] ? `｜${labels[name]}` : ""}`;
  nav.hidden = name === "series";
  nav.children[0].href = `#${routeFor("history")}`;
  nav.children[1].href = `#${routeFor("help")}`;
  document.querySelector("#credits").href = `#${name === "series" ? "help" : routeFor("help")}`;
  main.replaceChildren(content);
  document.querySelectorAll(".site-header a").forEach(anchor => {
    if (anchor.hash === location.hash) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  });
  main.querySelector("h1")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function renderSeries() {
  const cards = Object.entries(games).map(([id, { title, description }], index) =>
    element("section", { class: "panel mode" },
      paragraph(`GAME 0${index + 1}`, "game-number"), element("h2", {}, title), paragraph(description),
      element("a", { class: "game-link", href: `#${routeFor("top", id)}` }, title + "を遊ぶ")
    ));
  render("series", element("div", {},
    element("section", { class: "hero" }, heading("知偶録"), paragraph("遊ぶたび、知らない知識に出会う。")),
    element("div", { class: "mode-grid series-grid" }, ...cards)
  ));
}

function renderTop() {
  const { title, description, modes } = games[game];
  if (game === "speed") {
    render("top", section(
      element("section", { class: "hero" }, heading(title), paragraph(description)),
      element("div", { class: "panel help-section" },
        paragraph("1プレイ10問。早く止めて正解するほど高得点になります。"),
        speedRecord(stores.speed.statistics("speed")),
        actions(button("ゲームを始める", () => start("speed"), true), seriesLink())
      )
    ));
    return;
  }
  const cards = Object.entries(modes).map(([mode, [name, instructions]], index) => element("section", { class: "panel mode" },
    element("h2", {}, name + "モード"), paragraph(instructions),
    record(mode), button(name + "で始める", () => start(mode), index === 0)
  ));
  render("top", element("div", {},
    element("section", { class: "hero" }, heading(title),
      paragraph(game === "fill" ? "遊ぶたび、知らない知識に出会う。" : description)),
    element("div", { class: "mode-grid" }, ...cards), actions(seriesLink())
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
  const path = location.hash.slice(1);
  if (round && path === routeFor(screen, round.game) && (screen === "play" || screen === "result")) return;
  if (round && !round.finished && !window.confirm("プレイを終了して移動しますか？")) {
    replaceRoute(routeFor("play"));
    return;
  }
  round?.controller.abort();
  round = null;
  if (!path || path === "series") {
    renderSeries();
    return;
  }
  game = Object.keys(games).find(id => id !== "fill" && (path === id || path.startsWith(id + "-"))) ?? "fill";
  const name = game === "fill" ? path : path === game ? "top" : path.slice(game.length + 1);
  if (name === "history") renderHistory();
  else if (name === "help") renderHelp();
  else {
    if (name !== "top") replaceRoute(routeFor("top"));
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
    game, mode, questions: [], entries: [], controller: new AbortController(),
    pending: false, finished: false, pool: new Map(), sources: new Set()
  };
  replaceRoute(routeFor("play"));
  if (game !== "fill") {
    round.buffer = [];
    round.previews = new WeakMap();
    showNextQuestion(round);
  } else void prepareRound(round);
}

async function prepareRound(current) {
  const progress = paragraph(`問題を取得中… ${current.questions.length} / 10`);
  progress.setAttribute("role", "status");
  render("play", section(heading(modeName(current.mode) + "モード"), progress, topButton()));
  try {
    await prepareFill(current, count => { progress.textContent = `問題を取得中… ${count} / 10`; });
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
    element("div", { class: "game-head" }, heading(modeName(current.mode) + "モード"), topButton()),
    counter, progress, element("div", { class: "panel" }, display, form, notice, response)
  ));
}

function reveal(current, entry, response) {
  const article = entry.alternate ?? entry.question.article;
  const outcome = element("h3", { class: entry.correct ? "good" : "bad", tabindex: "-1" }, statusLabel(entry));
  const summaries = entry.alternate ? extracts([article], current.controller.signal) : current.summaries;
  response.append(outcome,
    element("p", {}, "自分の回答：",
      element("strong", { class: entry.correct ? "good" : "bad" }, entry.typed ?? "スキップ"),
      "　元の正解：", element("strong", { class: "good" }, entry.question.answer)),
    element("h3", {}, article.title),
    entry.alternate ? paragraph(`完成したタイトル：${entry.question.before}${entry.typed}${entry.question.after}`) : "",
    ...overview(article, summaries),
    entry.alternate ? external(`元の出題記事「${entry.question.article.title}」`, articleLink(entry.question.article)) : "",
    actions(button(current.entries.length === 10 ? "結果を見る" : "次の問題へ", () => {
      if (round !== current) return;
      if (current.entries.length === 10) finish(current);
      else if (response.isConnected) renderQuestion();
    }, true))
  );
  outcome.focus();
}

async function prefetchQuestions(current) {
  if (current.preparing || current.questions.length === 10) return;
  current.preparing = true;
  try {
    const size = current.questions.length ? 4 : 2;
    const batch = current.game === "speed" ? [await prepareSpeedQuestion(current)] :
      await prepareFakeBatch(current, Math.min(size, 10 - current.questions.length));
    if (round !== current) return;
    if (current.game === "fake") {
      const articles = batch.flatMap(question => question.options.map(option => option.article));
      const summaries = extracts(articles, current.controller.signal).catch(() => null);
      for (const question of batch) current.previews.set(question, summaries);
    }
    current.questions.push(...batch);
  } catch {
    current.loadFailed = true;
  } finally {
    current.preparing = false;
    if (round === current && current.waiting) showNextQuestion(current);
  }
}

function showNextQuestion(current) {
  const index = current.entries.length;
  const question = current.questions[index];
  if (question) {
    current.waiting = false;
    if (current.game === "speed") {
      speedQuestion(current, question, topButton(), content => render("play", content), () => {
        if (round !== current) return;
        if (index === 9) finishSpeed(current);
        else showNextQuestion(current);
      });
    } else renderFakeQuestion(current, question, index);
    if (!current.loadFailed && current.questions.length - index <= 1) void prefetchQuestions(current);
    return;
  }
  current.waiting = true;
  const message = current.loadFailed ? "問題を用意できませんでした。通信状況を確認して再試行してください。" :
    `第${index + 1}問の準備中…`;
  const progress = paragraph(message, current.loadFailed ? "error" : "");
  progress.setAttribute("role", "status");
  render("play", section(heading(current.game === "speed" ? games.speed.title : modeName(current.mode) + "モード"), progress,
    actions(current.loadFailed ? button("再試行", () => {
      current.loadFailed = false;
      showNextQuestion(current);
    }, true) : "", topButton())
  ));
  if (!current.loadFailed) void prefetchQuestions(current);
}

function renderFakeQuestion(current, question, index) {
  const counter = paragraph(`第${index + 1}問 / 10　正解 ${score()}問`);
  const progress = element("progress", { value: index, max: 10, "aria-label": "回答済みの問題数" });
  const response = element("div", { class: "feedback" });
  const options = element("div", { class: "options title-options" },
    ...question.options.map((option, selected) => button(option.title, () => answer(selected))));
  const controls = element("div", {}, options, actions(button("スキップ", () => answer(null))));

  function answer(selected) {
    if (round !== current || current.entries.length !== index) return;
    const entry = { question, selected, skipped: selected === null, correct: question.answer === selected };
    current.entries.push(entry);
    controls.hidden = true;
    progress.value = current.entries.length;
    counter.textContent = `第${index + 1}問 / 10　正解 ${score()}問`;
    const outcome = element("h3", { class: entry.correct ? "good" : "bad", tabindex: "-1" }, statusLabel(entry));
    response.append(outcome, ...fakeFeedback(entry, current.previews.get(question)),
      actions(button(index === 9 ? "結果を見る" : "次の問題へ", () => {
        if (round !== current || !response.isConnected) return;
        if (index === 9) finish(current);
        else showNextQuestion(current);
      }, true)));
    outcome.focus();
  }

  render("play", element("section", { class: "game" },
    element("div", { class: "game-head" }, heading(modeName(current.mode) + "モード"), topButton()),
    counter, progress, element("div", { class: "panel" },
      element("h2", { class: "question fake-prompt" }, prompt(current.mode)), controls, response)
  ));
}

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
  const store = stores[current.game];
  const stats = store.statistics(current.mode);
  const entries = current.game === "fake" ? current.entries.map(({ question, ...entry }) => ({
    ...entry, question: { ...question, options: question.options.map(option => ({
      ...option, article: { ...option.article, url: articleLink(option.article) }
    })) }
  })) : current.entries.map(({ question, alternate, ...entry }) => ({
    ...entry,
    question: { ...question, article: { ...question.article, url: articleLink(question.article) } },
    alternate: alternate && { ...alternate, url: articleLink(alternate) }
  }));
  const play = {
    id: crypto.randomUUID(), date: new Date().toISOString(), game: current.game, mode: current.mode,
    score: total, rate: total * 10, best: Math.max(stats.best, total), count: stats.count + 1, entries
  };
  const stored = store.save(play);
  replaceRoute(routeFor("result"));
  render("result", section(heading("プレイ結果"), element("div", { class: "panel" },
    paragraph(modeName(current.mode) + "モード", "muted"),
    paragraph(`${play.score} / 10`, "score"), paragraph(`正答率 ${play.rate}%`),
    record(current.mode, play),
    stored ? "" : paragraph("ブラウザに履歴を保存できませんでした。このページを閉じると今回の記録は消えます。", "error"),
    element("ol", { class: "score-list", "aria-label": "全10問の正誤" }, ...entries.map((entry, index) =>
      element("li", { class: entry.correct ? "good" : "bad", "aria-label": `第${index + 1}問 ${statusLabel(entry)}` },
        `${index + 1} ${entry.correct ? "○" : "×"}`))),
    actions(button("もう一度プレイする", () => start(current.mode), true), topButton(), seriesLink())
  ), element("section", { class: "help-section" }, element("h2", {}, "10問の振り返り"),
    ...(game === "fake" ? fakeReview(entries) : review(entries)))));
}

function finishSpeed(current) {
  if (current.finished) return;
  current.finished = true;
  const entries = storeSpeedEntries(current.entries);
  const { score: total, correct, average } = speedTotals(entries);
  const stats = stores.speed.statistics("speed");
  const play = {
    id: crypto.randomUUID(), date: new Date().toISOString(), game: "speed", mode: "speed",
    score: total, correct, rate: correct * 10, average, best: Math.max(stats.best, total),
    bestCorrect: Math.max(stats.bestCorrect, correct), count: stats.count + 1, entries
  };
  const stored = stores.speed.save(play);
  replaceRoute(routeFor("result"));
  render("result", section(heading("プレイ結果"), element("div", { class: "panel" },
    paragraph(games.speed.title, "muted"),
    paragraph(`${play.score} / 1,000点`, "score speed-score"),
    paragraph(`正解 ${correct} / 10問　正答率 ${play.rate}%`),
    paragraph(`正解時の平均表示割合 ${average === null ? "—" : displayPercent(average)}`),
    speedRecord(play),
    stored ? "" : paragraph("ブラウザに履歴を保存できませんでした。このページを閉じると今回の記録は消えます。", "error"),
    actions(button("もう一度プレイする", () => start("speed"), true), topButton(), seriesLink())
  ), element("section", { class: "help-section" }, element("h2", {}, "問題ごとの獲得得点"), pointsGraph(entries)),
  element("section", { class: "help-section" }, element("h2", {}, "10問の振り返り"), ...speedReview(entries))));
}

function renderHistory() {
  const store = stores[game];
  const plays = store.history();
  const notice = paragraph("", "error");
  notice.setAttribute("role", "status");
  const isSpeed = game === "speed";
  const groups = (isSpeed ? ["speed"] : Object.keys(games[game].modes)).map(mode => {
    const rows = plays.filter(play => play.mode === mode).map(play => element("details", {},
      element("summary", {}, `${dateFormat.format(new Date(play.date))}　`,
        isSpeed ? `${play.score}点　正解 ${score(play)} / 10問` : `${play.score} / 10（${play.score * 10}%）`),
      ...(isSpeed ? speedReview(play.entries) : game === "fake" ? fakeReview(play.entries) : review(play.entries))
    ));
    const stats = store.statistics(mode, plays);
    return element("section", { class: "panel help-section" },
      element("h2", {}, isSpeed ? "早押しクイズの記録" : modeName(mode) + "モード"),
      isSpeed ? speedRecord(stats) : record(mode, stats),
      ...(rows.length ? rows : [paragraph("プレイ履歴はありません。", "muted")]));
  });
  const remove = button("履歴と記録を削除", () => {
    if (!window.confirm(`「${games[game].title}」の${isSpeed ? "" : "両モードの"}プレイ履歴と記録を削除しますか？`)) return;
    if (store.clearHistory()) renderHistory();
    else notice.textContent = "履歴を削除できませんでした。";
  });
  render("history", section(heading("プレイ履歴"), ...groups,
    actions(topButton(), plays.length ? remove : "", seriesLink()), notice));
}

function renderHelp() {
  const topic = (title, ...body) => element("section", { class: "help-section" }, element("h2", {}, title), ...body);
  const rules = game === "speed" ? [
    topic("1プレイ10問",
      paragraph("日本語版Wikipediaの記事の冒頭を、一文字100ミリ秒で表示します。答えが分かったら「ストップ」を押して4択から選びます。最後まで表示されたときも回答できます。停止後の文章は固定され、回答の制限時間はありません。")),
    topic("早く止めると高得点",
      paragraph("正解時は「100 − 表示割合（%）× 0.9」を四捨五入した点数を獲得します。全文を表示すると正解で10点、10問で最大1,000点です。不正解・スキップは0点です。スキップは表示中でも停止後でも選べます。")),
    topic("伏せ字と選択肢",
      paragraph("ランダムに取得した記事の説明から、タイトルやリダイレクト名、冒頭で検出できた読みや外国語名などを「○○」に置き換えます。選択肢は同じカテゴリの記事を優先し、内部リンクやランダム記事で補います。回答後は伏せ字にする前の冒頭を読めます。"))
  ] : game === "fake" ? [
    topic("1プレイ10問", paragraph("4つの記事タイトルから指定された方を選びます。制限時間はありません。各問の回答は1回で、スキップは不正解になります。回答後に4記事の解説を読めます。")),
    topic("本物を探せ・偽物を探せ",
      paragraph("本物を探せでは、本物1つと偽物3つから本物を選びます。偽物を探せでは、本物3つと偽物1つから偽物を選びます。")),
    topic("本物と偽物の判定",
      paragraph("本物は日本語版Wikipediaの記事の正式タイトルです。偽物は記事名の一文字を、別のランダム記事などから集めた同じ文字種の文字に置き換えた、ゲーム用の改変タイトルです。記事名にもリダイレクト名にも存在しないことを確かめてから出題します。Wikipediaに記事がないことは、現実世界に存在しないことを意味しません。"))
  ] : [
    topic("1プレイ10問", paragraph("日本語版Wikipediaからランダムに選ばれた記事のタイトルを見て、空欄の一文字を当ててください。制限時間はありません。各問の回答は1回で、スキップは不正解になります。回答後は記事の冒頭を読んでから次へ進めます。")),
    topic("自由入力と4択",
      paragraph("自由入力では一文字を入力し、「回答する」を押します。英字の大文字・小文字、全角・半角の違いは区別しません。別の文字でも、完成したタイトルが日本語版Wikipediaの記事に一致すれば正解です。通常の記事へのリダイレクトも含みます。"),
      paragraph("4択では同じ文字種の候補から一つを選びます。候補はランダムに取得した記事のタイトルから集め、別の記事が存在する候補は出題前に除きます。"))
  ];
  render("help", section(heading("遊び方"), ...rules,
    topic("プレイ記録", paragraph("最高記録、累計プレイ数、回答の振り返りはゲームとモードごとにこのブラウザに保存されます。プレイ履歴画面から削除できます。")),
    topic("Wikipediaとライセンス",
      paragraph("問題作成、別解の確認、記事概要の表示のために日本語版Wikipedia（ja.wikipedia.org）に通信します。記事概要は日本語版Wikipediaの執筆者による記事の冒頭をプレーンテキストで抜粋したもので、各記事のリンクから出典と編集履歴を確認できます。"),
      element("p", {}, "記事テキストのライセンス：", external("CC BY-SA 4.0", license), "。 ",
        external("Wikimedia利用規約", "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use/ja"), "。"),
      paragraph("知偶録はWikipediaおよびWikimedia Foundationの公式サービスではありません。")),
    actions(topButton(), seriesLink())
  ));
}

navigate();
