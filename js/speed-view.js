import { characters } from "./game.js";
import { displayPercent, possiblePoints } from "./speed-clue.js";
import { actions, button, element, heading, overview, paragraph, statusLabel } from "./view.js";
import { articleLink } from "./wikipedia.js";

const speed = 100;

export function speedTotals(entries) {
  const correct = entries.filter(entry => entry.correct);
  return {
    score: entries.reduce((sum, entry) => sum + entry.points, 0),
    correct: correct.length,
    average: correct.length ? correct.reduce((sum, entry) => sum + entry.percent, 0) / correct.length : null
  };
}

export function speedRecord({ best, bestCorrect, count }) {
  const stat = (label, value) => element("div", {}, element("dt", {}, label), element("dd", {}, value));
  return element("dl", { class: "record" },
    stat("最高スコア", count ? `${best}点` : "—"),
    stat("最高正解数", count ? `${bestCorrect} / 10問` : "—"),
    stat("累計プレイ", `${count}回`)
  );
}

export function speedQuestion(round, question, top, mount, advance) {
  const index = round.entries.length;
  const { signal } = round.controller;
  const parts = characters(question.clue);
  const total = parts.length;
  let shown = 0;
  let phase = "revealing";
  let timer;
  const caption = paragraph("");
  const showScore = () => {
    const { score, correct } = speedTotals(round.entries);
    caption.textContent = `第${index + 1}問 / 10　合計 ${score}点　正解 ${correct}問`;
  };
  const progress = element("progress", { value: index, max: 10, "aria-label": "回答済みの問題数" });
  const meter = element("progress", { value: 0, max: total, "aria-label": "解説文の表示割合" });
  const preview = paragraph("表示割合 0%　獲得可能得点 100点", "speed-preview");
  const passage = element("div", { class: "speed-passage", tabindex: "0", role: "region", "aria-label": "出題文" });
  const shownText = document.createTextNode("");
  passage.append(shownText);
  const status = element("p", { role: "status", class: "speed-status" }, "ストップすると回答できます。");
  const stop = button("■ ストップ", () => freeze(false), true);
  stop.classList.add("stop-button");
  const skip = button("スキップ", () => answer(null));
  const options = question.options.map((article, selected) => {
    const choice = button(article.title, () => answer(selected));
    choice.disabled = true;
    return choice;
  });
  const controls = actions(stop, skip);
  const choices = element("div", { class: "options title-options speed-options" }, ...options);
  const feedback = element("div", { class: "feedback" });

  function cancelTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    cancelTimer();
    if (phase === "revealing" && !document.hidden && !signal.aborted) timer = setTimeout(tick, speed);
  }

  function tick() {
    if (phase !== "revealing" || document.hidden || signal.aborted) return;
    const follow = passage.scrollHeight - passage.clientHeight - passage.scrollTop < 5;
    shownText.appendData(parts[shown++]);
    if (follow) passage.scrollTop = passage.scrollHeight;
    meter.value = shown;
    preview.textContent = `表示割合 ${displayPercent(100 * shown / total)}　獲得可能得点 ${possiblePoints(shown, total)}点`;
    if (shown === total) freeze(true);
    else schedule();
  }

  function freeze(automatic) {
    if (phase !== "revealing" || signal.aborted) return;
    phase = "stopped";
    cancelTimer();
    document.removeEventListener("visibilitychange", schedule);
    stop.disabled = true;
    stop.textContent = automatic ? "全文を表示済み" : "停止済み";
    status.textContent = automatic ? "全文を表示しました。選択肢から回答できます。" : "表示を停止しました。選択肢から回答できます。";
    for (const choice of options) choice.disabled = false;
    if (!automatic) options[0].focus({ preventScroll: true });
  }

  function answer(selected) {
    if (phase === "answered" || signal.aborted || (selected !== null && phase !== "stopped")) return;
    phase = "answered";
    cancelTimer();
    document.removeEventListener("visibilitychange", schedule);
    signal.removeEventListener("abort", cancelTimer);
    const correct = selected === question.answer;
    const entry = {
      question, selected, correct, skipped: selected === null, shown, total,
      percent: 100 * shown / total, points: correct ? possiblePoints(shown, total) : 0
    };
    round.entries.push(entry);
    showScore();
    progress.value = round.entries.length;
    controls.hidden = true;
    choices.hidden = true;
    status.textContent = "";
    const outcome = element("h3", { class: correct ? "good" : "bad", tabindex: "-1" }, statusLabel(entry));
    const article = question.options[question.answer];
    feedback.append(outcome,
      ...answerInfo(entry),
      element("h4", {}, "Wikipediaの記事概要"),
      ...overview(article, Promise.resolve(new Map([[article.id, question.original]]))),
      actions(button(index === 9 ? "結果を見る" : "次の問題へ", () => {
        if (feedback.isConnected && !signal.aborted) advance();
      }, true))
    );
    outcome.focus();
  }

  showScore();
  mount(element("section", { class: "game" },
    element("div", { class: "game-head" }, heading("早押しクイズ"), top),
    caption, progress, element("div", { class: "panel speed-panel" },
      element("h2", {}, "何についての説明？"), passage, meter, preview, controls, status, choices, feedback)
  ));
  document.addEventListener("visibilitychange", schedule, { signal });
  signal.addEventListener("abort", cancelTimer, { once: true });
  schedule();
}

function answerInfo(entry) {
  const { question, selected } = entry;
  return [
    paragraph(`自分の回答：${question.options[selected]?.title ?? "スキップ"}`),
    element("p", {}, "正解：", element("strong", { class: "good" }, question.options[question.answer].title)),
    paragraph(`停止時の表示割合 ${displayPercent(entry.percent)}　獲得得点 ${entry.points}点`)
  ];
}

export function speedReview(entries) {
  return entries.map((entry, index) => {
    const { question } = entry;
    const article = question.options[question.answer];
    return element("details", {},
      element("summary", {}, `第${index + 1}問　`,
        element("span", { class: entry.correct ? "good" : "bad" }, statusLabel(entry)),
        `　${entry.points}点`),
      paragraph(question.clue, "article-copy"),
      element("ol", {}, ...question.options.map(option => element("li", {}, option.title))),
      ...answerInfo(entry),
      ...overview(article, Promise.resolve(new Map([[article.id, question.original]])))
    );
  });
}

export function pointsGraph(entries) {
  return element("ol", { class: "points-graph", "aria-label": "問題ごとの獲得得点" },
    ...entries.map((entry, index) => element("li", {},
      element("span", {}, `第${index + 1}問`),
      element("meter", { value: entry.points, max: 100, "aria-label": `第${index + 1}問の得点` }),
      element("span", {}, `${entry.points}点`))));
}

export function storeSpeedEntries(entries) {
  return entries.map(({ question, ...entry }) => ({
    ...entry, question: { ...question, options: question.options.map(article => ({
      ...article, url: articleLink(article)
    })) }
  }));
}
