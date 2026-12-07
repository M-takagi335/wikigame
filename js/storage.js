const validArticle = article => Number.isSafeInteger(article?.id) && article.id > 0 &&
  typeof article.title === "string";
const validQuestion = question => validArticle(question?.article) &&
  Number.isInteger(question.position) && question.position >= 0 &&
  ["before", "after", "answer"].every(field => typeof question[field] === "string");
const validFillAnswer = entry => validQuestion(entry?.question) &&
  (entry.typed === null || typeof entry.typed === "string") &&
  typeof entry.skipped === "boolean" && typeof entry.correct === "boolean" &&
  (entry.alternate === null || validArticle(entry.alternate));
const validOption = option => validArticle(option?.article) && typeof option.title === "string" &&
  (option.change === null || (option.change && Number.isInteger(option.change.position) &&
    option.change.position >= 0 && typeof option.change.from === "string" && typeof option.change.to === "string"));
const validIndex = index => Number.isInteger(index) && index >= 0 && index < 4;
const validFakeAnswer = entry => Array.isArray(entry?.question?.options) &&
  entry.question.options.length === 4 && entry.question.options.every(validOption) &&
  validIndex(entry.question.answer) && (entry.selected === null || validIndex(entry.selected)) &&
  entry.skipped === (entry.selected === null) && entry.correct === (entry.selected === entry.question.answer);

function createStore(key, modes, validAnswer) {
  let memory = [];
  const validPlay = play => modes.includes(play?.mode) && typeof play.id === "string" &&
    typeof play.date === "string" && Number.isFinite(Date.parse(play.date)) && Array.isArray(play.entries) &&
    play.entries.length === 10 && play.entries.every(validAnswer) &&
    Number.isInteger(play.score) && play.score === play.entries.filter(entry => entry.correct).length;

  function history() {
    let saved = [];
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(data)) saved = data.filter(validPlay);
    } catch {
      // Storage can be disabled, or an older value can be malformed.
    }
    return [...new Map([...saved, ...memory].map(play => [play.id, play])).values()]
      .sort((first, second) => second.date.localeCompare(first.date));
  }

  function statistics(mode, plays = history()) {
    const scores = plays.filter(play => play.mode === mode).map(play => play.score);
    return { count: scores.length, best: scores.reduce((best, score) => Math.max(best, score), 0) };
  }

  function save(play) {
    const table = [play, ...history().filter(previous => previous.id !== play.id)];
    try {
      localStorage.setItem(key, JSON.stringify(table));
      memory = [];
      return true;
    } catch {
      memory = [play, ...memory.filter(previous => previous.id !== play.id)];
      return false;
    }
  }

  function clearHistory() {
    try {
      localStorage.removeItem(key);
    } catch {
      return false;
    }
    memory = [];
    return true;
  }

  return { history, statistics, save, clearHistory };
}

export const stores = {
  fill: createStore("chiguroku.fill-one.v1", ["free", "choice"], validFillAnswer),
  fake: createStore("chiguroku.real-or-fake.v1", ["real", "fake"], validFakeAnswer)
};
