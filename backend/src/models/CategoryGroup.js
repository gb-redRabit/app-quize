const mongoose = require("mongoose");

/**
 * Grupa kategorii widoczna na stronie głównej. „Wszystkie kategorie” jest
 * wirtualna, a grupa z `isFallback: true` („Pozostałe”) zbiera kategorie
 * nieprzypisane do żadnej innej grupy.
 */
const categoryGroupSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
    isFallback: { type: Boolean, default: false },
    categories: { type: [String], default: [] },
  },
  { timestamps: true }
);

categoryGroupSchema.index({ order: 1, name: 1 });

module.exports = mongoose.model("CategoryGroup", categoryGroupSchema);
