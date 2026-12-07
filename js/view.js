import { articleLink } from "./wikipedia.js";

export const license = "https://creativecommons.org/licenses/by-sa/4.0/deed.ja";

export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export function button(text, action, primary = false) {
  const node = element("button", { type: "button", class: primary ? "primary" : "" }, text);
  node.addEventListener("click", action);
  return node;
}

export const actions = (...children) => element("div", { class: "actions" }, ...children);
export const heading = text => element("h1", { tabindex: "-1" }, text);
export const paragraph = (text, className = "") => element("p", { class: className }, text);
export const external = (text, href) =>
  element("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
export const paragraphLink = article => element("p", {}, external("Wikipediaで記事を読む ↗", articleLink(article)));

export function overview(article, summaries) {
  const summary = paragraph("記事概要を取得中…", "article-copy");
  summary.setAttribute("role", "status");
  const attribution = paragraph("", "muted");
  attribution.hidden = true;
  attribution.append("出典：日本語版Wikipediaの執筆者（", external("記事と編集履歴", articleLink(article)),
    "）。冒頭部分をプレーンテキストで抜粋。", external("CC BY-SA 4.0", license), "。");
  void summaries.then(result => {
    if (!result) throw new Error("Article summaries unavailable");
    const text = result.get(article.id);
    summary.textContent = text || "記事概要がありません。リンクから記事を確認できます。";
    attribution.hidden = !text;
  }).catch(() => { summary.textContent = "記事概要を取得できませんでした。リンクから記事を確認できます。"; });
  return [summary, attribution, paragraphLink(article)];
}

export const statusLabel = entry => entry.skipped ? "不正解（スキップ）" :
  entry.correct ? entry.alternate ? "正解（別解）" : "正解" : "不正解";
