const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
export const characters = (text) => Array.from(segmenter.segment(text), ({ segment }) => segment);

export function normalize(text) {
  return text.replace(/[Ａ-Ｚａ-ｚ０-９｡-ﾟ]/gu, char => char.normalize("NFKC"))
    // Keep CJK compatibility ideographs distinct from unified ideographs.
    .split(/([\uF900-\uFAFF\u{2F800}-\u{2FA1F}])/u)
    .map((part, index) => index % 2 ? part : part.normalize("NFC"))
    .join("")
    .replace(/[A-Z]/g, char => char.toLowerCase());
}

export function characterType(text) {
  const value = normalize(text);
  if (/^\p{Unified_Ideograph}[\p{M}]*$/u.test(value) ||
      /^[\uF900-\uFAFF\u{2F800}-\u{2FA1F}][\p{M}]*$/u.test(value)) return "han";
  if (/^\p{Script=Hiragana}\p{M}*$/u.test(value) && /^\p{L}/u.test(value)) return "hiragana";
  if (/^\p{Script=Katakana}\p{M}*$/u.test(value) && /^\p{L}/u.test(value)) return "katakana";
  if (/^[a-z]\p{M}*$/u.test(value)) return "latin";
  if (/^\p{Nd}\p{M}*$/u.test(value)) return "digit";
  return null;
}

export function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [result[i], result[swap]] = [result[swap], result[i]];
  }
  return result;
}

export function mask(article) {
  return shuffle(positions(article))[0] ?? null;
}

export function positions(article) {
  const parts = characters(article.title);
  return parts.flatMap((answer, position) => characterType(answer) ? [{
    article, position, answer, before: parts.slice(0, position).join(""),
    after: parts.slice(position + 1).join("")
  }] : []);
}

function style(char) {
  return [
    /[Ａ-Ｚａ-ｚ０-９]/u.test(char), /[ｦ-ﾟ]/u.test(char),
    /^[A-ZＡ-Ｚ]/u.test(char)
  ].join("/");
}

export function collectCharacters(pool, articles) {
  for (const { title } of articles) {
    for (const char of characters(title)) {
      const type = characterType(char);
      if (!type) continue;
      if (!pool.has(type)) pool.set(type, new Map());
      const group = pool.get(type);
      const key = normalize(char);
      if (!group.has(key)) group.set(key, new Set());
      group.get(key).add(char);
    }
  }
}

export function replacements(pool, answer, matchStyle = false) {
  const group = pool.get(characterType(answer));
  if (!group) return [];
  const key = normalize(answer);
  const format = style(answer);
  const preferred = [];
  const other = [];
  for (const [normalized, forms] of group) {
    if (normalized === key) continue;
    const matching = matchStyle ? [...forms].filter(char => style(char) === format) : [];
    if (matching.length) preferred.push(shuffle(matching)[0]);
    else other.push(shuffle(forms)[0]);
  }
  return [...shuffle(preferred), ...shuffle(other)];
}
