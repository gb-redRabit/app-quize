const mongoose = require("mongoose");

const answerHistorySchema = new mongoose.Schema({
  id: { type: Number, required: true }, // ID pytania
  correct: { type: Boolean, required: true },
  category: { type: String, required: true },
});

const mascotSettingsSchema = new mongoose.Schema(
  {
    visible: { type: Boolean, default: true },
    mobile: { type: Boolean, default: true },
    name: { type: String, default: "Mecenas" },
    seasonal: { type: Boolean, default: true },
    sound: { type: Boolean, default: false },
    accessories: {
      bowTie: { type: Boolean, default: false },
    },
    verbosity: {
      type: String,
      enum: ["chatty", "normal", "gestures", "silent"],
      default: "normal",
    },
    reactions: {
      peeks: { type: Boolean, default: true },
      hints: { type: Boolean, default: true },
      routeActions: { type: Boolean, default: true },
      idleSleep: { type: Boolean, default: true },
      greeting: { type: Boolean, default: true },
    },
    sleepAfter: { type: Number, enum: [1, 2, 5], default: 2 },
    appearance: {
      position: { type: String, enum: ["right", "left"], default: "right" },
      size: { type: String, enum: ["sm", "md", "lg"], default: "md" },
      quality: { type: String, enum: ["full", "eco", "static"], default: "full" },
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema({
  login: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  rola: { type: String, enum: ["user", "admin"], default: "user" },
  avatar: { type: Number, default: 0 },
  avatarColors: { type: String, default: "#f200f2" },
  option: { type: String, default: "light" },
  history: { type: Array, default: [] },
  // Wersja historii do taniego ETag/304 (rośnie przy zapisie/czyszczeniu).
  historyVersion: { type: Number, default: 0 },
  hquestion: { type: [answerHistorySchema], default: [] },
  hiddenCategory: { type: [String], default: [] },
  tokenVersion: { type: Number, default: 0 },
  // Sesje urządzeń (rotowany `sid` w JWT); nigdy nie trafiają do odpowiedzi API.
  authSessions: {
    type: [
      {
        sid: String,
        authTime: Number,
        previousSid: String,
        rotatedAt: Number,
      },
    ],
    default: [],
  },
  mascotOutfit: {
    type: String,
    enum: ["classic", "indigo", "cognac", "crimson", "supreme"],
    default: "cognac",
  },
  mascotSettings: { type: mascotSettingsSchema, default: () => ({}) },
  settings: {
    autoNext: { type: Boolean, default: true },
    showDescriptions: { type: Boolean, default: true },
    examLength: { type: Number, default: 150 },
    dailyGoal: { type: Number, default: 20 },
  },
});

module.exports = mongoose.model("User", userSchema);
