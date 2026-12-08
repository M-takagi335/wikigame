import { characters } from "./game.js";

const marker = "○○";
const kanjiVariants = { "髙": "高", "﨑": "崎", "邊": "辺", "邉": "辺", "齋": "斎", "澤": "沢", "濱": "浜", "廣": "広" };
const fold = text => text.normalize("NFKC").toLowerCase()
  .replace(/\p{Variation_Selector}|[\u200b\u2060]/gu, "")
  .replace(/[髙﨑邊邉齋澤濱廣]/gu, char => kanjiVariants[char])
  .replace(/[\s_]+/gu, " ");
const key = text => indexedText(text).folded.trim();
const base = title => title.replace(/\s*[(（][^()（）]+[)）]\s*$/u, "").trim();
const word = /[a-z0-9]/iu;

function clip(extract) {
  const parts = characters(extract.trim());
  if (parts.length <= 300) return parts.join("");
  // Favor a sentence boundary near the cap, without discarding a substantial paragraph.
  for (let index = 299; index >= 219; index--) {
    if (/[。！？!?]/u.test(parts[index])) return parts.slice(0, index + 1).join("");
  }
  return parts.slice(0, 300).join("");
}

function indexedText(text) {
  let folded = "";
  const offsets = [];
  let offset = 0;
  for (const part of characters(text)) {
    const end = offset + part.length;
    const converted = fold(part);
    if (converted === " " && folded.endsWith(" ")) {
      offsets[offsets.length - 1].end = end;
    } else {
      folded += converted;
      for (let index = 0; index < converted.length; index++) offsets.push({ start: offset, end });
    }
    offset = end;
  }
  // Japanese names can have a space or middle dot between their family and given names.
  // Preserve the original offsets so replacing the whole name also removes the separator.
  const compact = [];
  const mapped = [];
  let start = 0;
  for (const gap of folded.matchAll(/(?<=\p{Script=Han})[ ・·]+(?=\p{Script=Han})/gu)) {
    const end = gap.index + gap[0].length;
    if (/[\r\n]/u.test(text.slice(offsets[gap.index].start, offsets[end - 1].end))) continue;
    compact.push(folded.slice(start, gap.index));
    mapped.push(...offsets.slice(start, gap.index));
    start = end;
  }
  compact.push(folded.slice(start));
  mapped.push(...offsets.slice(start));
  return { folded: compact.join(""), offsets: mapped };
}

function matches({ folded, offsets }, name) {
  if (!name) return [];
  const hits = [];
  for (let from = 0; from < folded.length;) {
    const index = folded.indexOf(name, from);
    if (index === -1) break;
    const end = index + name.length;
    from = index + 1;
    if ((word.test(name[0]) && index && word.test(folded[index - 1])) ||
        (word.test(name.at(-1)) && end < folded.length && word.test(folded[end]))) continue;
    hits.push({ start: offsets[index].start, end: offsets[end - 1].end });
  }
  return hits;
}

function leadingBracket(text, index) {
  const start = index + (text.slice(index).match(/^\s*/u)?.[0].length ?? 0);
  if (!"（(".includes(text[start] ?? "\0")) return null;
  let depth = 0;
  for (let end = start; end < Math.min(text.length, start + 140); end++) {
    if (/[（(]/u.test(text[end])) depth++;
    else if (/[）)]/u.test(text[end]) && --depth === 0) {
      return { start: index, end: end + 1, inside: text.slice(start + 1, end) };
    }
  }
  return null;
}

function parentheticalNames(inside) {
  return inside.split(/[、,，／/；;]/u).map(part => {
    const source = part.trim()
      .replace(/^(?:読み(?:仮名)?|よみ|発音|別名|通称|略称|学名|原題|英名|現地名|ローマ字|[\p{L}]{1,12}語|[英独仏露中韓伊西葡拉蘭日]|[a-z]{2,4})\s*[:：]\s*/iu, "")
      .replace(/\s*[(（](?:発音|読み|別名|[\p{L}]{1,12}語)[)）]$/u, "")
      .replace(/^[「『“"‘']+|[」』”"’']+$/gu, "").trim();
    // Dates, references, explanatory clauses and pronunciation annotations are not names.
    if (!source || /^\p{N}{1,4}[年月日]|<|>|[。！？]|について|である|を参照|[（()）]/u.test(source) ||
        !/\p{L}/u.test(source) || characters(source).length > 48) return "";
    return source;
  });
}

function replaceRanges(text, ranges) {
  const merged = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const previous = merged.at(-1);
    if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push({ ...range });
  }
  let result = "";
  let start = 0;
  for (const range of merged) {
    result += text.slice(start, range.start) + (range.remove ? "" : marker);
    start = range.end;
  }
  return result + text.slice(start);
}

export function prepareClue(title, aliases, extract) {
  const original = clip(extract);
  if (characters(original).length < 36) return null;
  const names = new Set();
  const add = name => {
    if (typeof name !== "string") return;
    for (const value of [key(name), key(base(name))]) if (value) names.add(value);
  };
  [title, ...aliases].forEach(add);
  const indexed = indexedText(original);
  const firstHeading = [...names].flatMap(name => matches(indexed, name))
    .filter(range => range.start <= 24)
    .sort((a,b) => a.start - b.start || b.end - a.end)[0];
  let omit = null;
  if (firstHeading) {
    const fullName = original.slice(firstHeading.start, firstHeading.end).normalize("NFKC")
      .replace(/\p{Variation_Selector}/gu, "");
    const nameParts = fullName.match(/^(\p{Script=Han}{2,})[ ・·]+(\p{Script=Han}{2,})$/u);
    if (nameParts) nameParts.slice(1).forEach(add);
    const bracket = leadingBracket(original, firstHeading.end);
    if (bracket) {
      const candidates = parentheticalNames(bracket.inside);
      candidates.forEach(add);
      if (candidates.length && candidates.every(Boolean)) omit = {
        start: bracket.start, end: bracket.end, remove: true
      };
    }
  }
  for (const match of original.matchAll(/(?:本名|旧名|芸名|別名|通称|略称|旧称)(?:は|の|[:：])?\s*[「『]([^」』]+)[」』]/gu)) {
    add(match[1]);
  }
  for (const match of original.matchAll(/(?:本名|旧名|芸名|別名|通称)(?:は|[:：])\s*((?:\p{Script=Han}\p{Variation_Selector}?){2,8}(?:[ ・　]+(?:\p{Script=Han}\p{Variation_Selector}?){1,8})?)(?=\s*(?:[。、,（(]|である|だった|という|$))/gu)) {
    add(match[1]);
  }

  const hits = [...names].flatMap(name => matches(indexed, name));
  const visibleHits = omit ? hits.filter(hit => hit.end <= omit.start || hit.start >= omit.end) : hits;
  let clue = replaceRanges(original, omit ? [...visibleHits, omit] : visibleHits);
  // Removing a lead annotation can bring previously separated parts together.
  const after = indexedText(clue);
  const remainder = [...names].flatMap(name => matches(after, name));
  if (remainder.length) clue = replaceRanges(clue, remainder);
  const final = indexedText(clue);
  if ([...names].some(name => matches(final, name).length) ||
      (clue.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 24) return null;
  return { original, clue };
}

export function possiblePoints(shown, total) {
  return Math.round((100 * total - 90 * shown) / total);
}

export const displayPercent = value => `${Number(value.toFixed(1))}%`;
