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

const hanPool = "一二三四五六七八九十上下左右天地人日月火水木金土本山川田中村町島海道京東西南北音楽新聞学校大学先生文字世界歴史文化自然科学生物文学社会経済政治情報通信交通電車空港作品映画野球料理地図青赤白黒花草森林雪雨星光風石鳥魚馬牛犬猫龍竜対相理論国語家族公園道路橋船鉄城都市原野高長大大小明早春夏秋冬朝昼夜古今真正平和勝負銀銅王皇神社寺友愛心手足目耳口力気円数英仏独米韓台湖池洋湾県郡区駅線室工業商会画館図書雑誌曲歌詩芸術江戸時代元年話記録博物館庭橋浦藤佐鈴木渡辺山田小林井上高橋";
const kana = (first, last) => Array.from(
  { length: last - first + 1 }, (_, index) => String.fromCodePoint(first + index)
);
const pools = {
  han: characters(hanPool), hiragana: kana(0x3041, 0x3096),
  katakana: kana(0x30a1, 0x30fa), latin: characters("abcdefghijklmnopqrstuvwxyz"),
  digit: characters("0123456789")
};

export function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [result[i], result[swap]] = [result[swap], result[i]];
  }
  return result;
}

export function mask(article) {
  const parts = characters(article.title);
  const positions = parts.flatMap((char, index) => characterType(char) ? [index] : []);
  if (!positions.length) return null;
  const position = positions[Math.floor(Math.random() * positions.length)];
  const before = parts.slice(0, position).join("");
  const after = parts.slice(position + 1).join("");
  return { article, position, before, after, answer: parts[position] };
}

export function distractors(answer) {
  const type = characterType(answer);
  const seen = new Set([normalize(answer)]);
  return shuffle(pools[type]).filter(char => {
    const key = normalize(char);
    if (seen.has(key) || characterType(char) !== type) return false;
    seen.add(key);
    return true;
  });
}
