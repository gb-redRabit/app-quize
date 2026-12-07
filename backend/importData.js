require("dotenv").config();
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const Question = require("./src/models/Question");
const User = require("./src/models/User");
const AnswerEvent = require("./src/models/AnswerEvent");
const QuizSession = require("./src/models/QuizSession");
const QuestionChange = require("./src/models/QuestionChange");
const { refreshStats } = require("./src/controllers/questionsController");
const { bumpQuestionsVersion } = require("./src/utils/questionsVersion");
const { logQuestionBulkChange } = require("./src/utils/questionChanges");

const MONGO_URI = process.env.MONGO_URI;

async function importQuestions() {
  const dataPath = path.join(__dirname, "data", "data.json");
  const raw = fs.readFileSync(dataPath, "utf8");
  let questions = JSON.parse(raw);
  questions = questions.filter(
    (q) =>
      q.question &&
      q.answer_a &&
      q.answer_a.answer &&
      q.answer_a.answer.trim() !== "" &&
      q.answer_b &&
      q.answer_b.answer &&
      q.answer_b.answer.trim() !== "" &&
      q.answer_c &&
      q.answer_c.answer &&
      q.answer_c.answer.trim() !== ""
  );
  await Question.deleteMany({});
  await Question.insertMany(questions);
}

async function importUsers() {
  const usersPath = path.join(__dirname, "data", "users.json");
  const raw = fs.readFileSync(usersPath, "utf8");
  let users = JSON.parse(raw);
  const adminPassword = process.env.ADMIN_PASSWORD;
  users = users
    .map((user) => {
      if (user.login !== "admin") return user;
      if (!adminPassword) return null;
      return { ...user, password: bcrypt.hashSync(adminPassword, 10) };
    })
    .filter(Boolean);

  if (users.length === 0) {
    console.warn(
      "Pominięto konto admina: ustaw ADMIN_PASSWORD, aby utworzyć je podczas importu."
    );
    return;
  }

  await User.deleteMany({});
  await User.insertMany(users);
}

async function main() {
  await mongoose.connect(MONGO_URI);
  await importQuestions();
  await importUsers();

  // Stare odpowiedzi i sesje wskazywałyby na usuniętych użytkowników/pytania.
  await Promise.all([AnswerEvent.deleteMany({}), QuizSession.deleteMany({})]);

  // Statystyki są pochodne; klienci PWA muszą pobrać pełny snapshot.
  await refreshStats();
  await QuestionChange.deleteMany({});
  const { version } = await bumpQuestionsVersion();
  await logQuestionBulkChange(version, "import");

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
