import { articleLink } from "./wikipedia.js";
import { element, external, overview, paragraph, statusLabel } from "./view.js";

export const prompt = mode => mode === "real" ? "本物はどれ？" : "偽物はどれ？";

function answerLine(entry) {
  const { options, answer } = entry.question;
  return [
    element("p", {}, "自分の回答：",
      element("strong", { class: entry.correct ? "good" : "bad" }, options[entry.selected]?.title ?? "スキップ")),
    element("p", {}, "正解の選択肢：", element("strong", { class: "good" }, options[answer].title))
  ];
}

function explainOption(option, index, summaries) {
  const { article, title, change } = option;
  return element("li", { class: "option-explanation" },
    element(summaries ? "h4" : "strong", {}, `${index + 1}. ${title}（${change ? "偽物" : "本物"}）`),
    ...(change ? [
      paragraph(`元の記事タイトル：${article.title}`),
      element("p", {}, `変更箇所（${change.position + 1}文字目）：`,
        element("strong", {}, change.from), " → ", element("strong", { class: "change" }, change.to))
    ] : []),
    ...(summaries ? overview(article, summaries) : [
      element("p", {}, external(`Wikipedia「${article.title}」 ↗`, articleLink(article)))
    ])
  );
}

export function fakeFeedback(entry, summaries) {
  return [...answerLine(entry),
    element("ol", { class: "explanations", "aria-label": "4つの選択肢の解説" },
      ...entry.question.options.map((option, index) => explainOption(option, index, summaries)))
  ];
}

export function fakeReview(entries) {
  return entries.map((entry, index) => element("details", {},
    element("summary", {}, `第${index + 1}問　`,
      element("span", { class: entry.correct ? "good" : "bad" }, statusLabel(entry))),
    ...answerLine(entry),
    element("ol", { class: "explanations", "aria-label": "4つの選択肢の振り返り" },
      ...entry.question.options.map((option, optionIndex) => explainOption(option, optionIndex)))
  ));
}
