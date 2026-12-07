import { possiblePoints } from "./speed-clue.js";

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
const validSpeedAnswer = entry => Array.isArray(entry?.question?.options) &&
  entry.question.options.length === 4 && entry.question.options.every(validArticle) &&
  typeof entry.question.clue === "string" && typeof entry.question.original === "string" &&
  validIndex(entry.question.answer) && (entry.selected === null || validIndex(entry.selected)) &&
  entry.skipped === (entry.selected === null) && entry.correct === (entry.selected === entry.question.answer) &&
  Number.isInteger(entry.total) && entry.total > 0 && Number.isInteger(entry.shown) &&
  entry.shown >= 0 && entry.shown <= entry.total && entry.percent === 100 * entry.shown / entry.total &&
  entry.points === (entry.correct ? possiblePoints(entry.shown, entry.total) : 0);

function createStore(key, modes, validAnswer, points = entry => Number(entry.correct)) {
  let memory = [];
  const validPlay = play => modes.includes(play?.mode) && typeof play.id === "string" &&
    typeof play.date === "string" && Number.isFinite(Date.parse(play.date)) && Array.isArray(play.entries) &&
    play.entries.length === 10 && play.entries.every(validAnswer) &&
    Number.isInteger(play.score) && play.score === play.entries.reduce((sum, entry) => sum + points(entry), 0);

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
    return plays.filter(play => play.mode === mode).reduce((stats, play) => ({
      count: stats.count + 1,
      best: Math.max(stats.best, play.score),
      bestCorrect: Math.max(stats.bestCorrect, play.entries.filter(entry => entry.correct).length)
    }), { count: 0, best: 0, bestCorrect: 0 });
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
  fake: createStore("chiguroku.real-or-fake.v1", ["real", "fake"], validFakeAnswer),
  speed: createStore("chiguroku.speed-quiz.v1", ["speed"], validSpeedAnswer, entry => entry.points)
};
