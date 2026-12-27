const CategoryGroup = require("../models/CategoryGroup");
const Question = require("../models/Question");

const FALLBACK_KEY = "pozostale";
const FALLBACK_NAME = "Pozostałe";
const MAX_GROUPS = 20;
const MAX_CATEGORIES = 2000;
const MAX_NAME_LENGTH = 80;
const KEY_PATTERN = /^[a-z0-9-]+$/;

const DEFAULT_GROUPS = [
  { key: "egzaminy", name: "Egzaminy", order: 0, isFallback: false },
  {
    key: FALLBACK_KEY,
    name: FALLBACK_NAME,
    order: 1,
    isFallback: true,
  },
  {
    key: "testy-prawnicze",
    name: "Testy prawnicze",
    order: 2,
    isFallback: false,
  },
];

function validationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function normalizeCategoryName(value) {
  return String(value || "").trim();
}

function validateGroups(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw validationError("Brak grup kategorii.");
  }
  if (input.length > MAX_GROUPS) {
    throw validationError(`Maksymalnie ${MAX_GROUPS} grup.`);
  }

  const seenKeys = new Set();
  const seenNames = new Set();
  const assignedCategories = new Set();
  let fallbackCount = 0;

  const groups = input.map((raw, index) => {
    const key = String(raw?.key || "").trim().toLowerCase();
    const name = String(raw?.name || "").trim();
    const isFallback = Boolean(raw?.isFallback) || key === FALLBACK_KEY;
    const order = Number.isFinite(Number(raw?.order)) ? Number(raw.order) : index;
    const finalKey = isFallback ? FALLBACK_KEY : key;
    const finalName = isFallback ? FALLBACK_NAME : name;

    if (!KEY_PATTERN.test(finalKey)) {
      throw validationError(`Nieprawidłowy klucz grupy: ${finalKey || "(brak)"}.`);
    }
    if (!finalName || finalName.length > MAX_NAME_LENGTH) {
      throw validationError(`Nieprawidłowa nazwa grupy: ${finalName || "(brak)"}.`);
    }
    if (seenKeys.has(finalKey)) {
      throw validationError(`Duplikat klucza grupy: ${finalKey}.`);
    }
    if (seenNames.has(finalName.toLocaleLowerCase("pl"))) {
      throw validationError(`Duplikat nazwy grupy: ${finalName}.`);
    }
    seenKeys.add(finalKey);
    seenNames.add(finalName.toLocaleLowerCase("pl"));

    const categories = [];
    if (!isFallback) {
      if (!Array.isArray(raw?.categories)) {
        throw validationError(`Brak listy kategorii w grupie ${finalName}.`);
      }
      if (raw.categories.length > MAX_CATEGORIES) {
        throw validationError(`Za dużo kategorii w grupie ${finalName}.`);
      }
      for (const value of raw.categories) {
        const category = normalizeCategoryName(value);
        if (!category) continue;
        if (assignedCategories.has(category)) {
          throw validationError(`Kategoria przypisana do wielu grup: ${category}.`);
        }
        assignedCategories.add(category);
        categories.push(category);
      }
    } else {
      fallbackCount += 1;
    }

    return {
      key: finalKey,
      name: finalName,
      order,
      isFallback,
      categories,
    };
  });

  if (fallbackCount > 1) {
    throw validationError("Może być tylko jedna grupa „Pozostałe”.");
  }
  if (fallbackCount === 0) {
    groups.push({
      key: FALLBACK_KEY,
      name: FALLBACK_NAME,
      order: groups.length,
      isFallback: true,
      categories: [],
    });
  }

  return groups
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((group, index) => ({ ...group, order: index }));
}

async function buildDefaultGroups() {
  let categories = [];
  try {
    categories = (await Question.distinct("category")).filter(Boolean);
  } catch (error) {
    categories = [];
  }

  const examCategories = categories.filter((category) =>
    String(category).toLowerCase().includes("egzamin")
  );
  const lawTestCategories = categories.filter((category) =>
    String(category).startsWith("TP:")
  );

  return DEFAULT_GROUPS.map((group) => ({
    ...group,
    categories:
      group.key === "egzaminy"
        ? examCategories
        : group.key === "testy-prawnicze"
          ? lawTestCategories
          : [],
  }));
}

/** Tworzy domyślne grupy przy pierwszym uruchomieniu, zachowując obecny wygląd Home. */
async function ensureCategoryGroups() {
  const count = await CategoryGroup.estimatedDocumentCount();
  if (count > 0) return;

  const groups = await buildDefaultGroups();
  try {
    await CategoryGroup.insertMany(groups, { ordered: false });
  } catch (error) {
    // Równoległe żądania mogły już utworzyć grupy — to nie jest błąd.
    if (error?.code !== 11000) throw error;
  }
}

async function getCategoryGroups() {
  await ensureCategoryGroups();
  return CategoryGroup.find({}).sort({ order: 1, name: 1 }).lean();
}

async function replaceCategoryGroups(input) {
  const groups = validateGroups(input);
  const keys = groups.map((group) => group.key);

  await CategoryGroup.deleteMany({ key: { $nin: keys } });
  for (const group of groups) {
    await CategoryGroup.updateOne(
      { key: group.key },
      {
        $set: {
          name: group.name,
          order: group.order,
          isFallback: group.isFallback,
          categories: group.isFallback ? [] : group.categories,
        },
      },
      { upsert: true }
    );
  }

  return getCategoryGroups();
}

async function removeCategory(categoryName) {
  const category = normalizeCategoryName(categoryName);
  if (!category) return;
  await CategoryGroup.updateMany(
    { categories: category },
    { $pull: { categories: category } }
  );
}

async function clearCategoryAssignments() {
  await CategoryGroup.updateMany({}, { $set: { categories: [] } });
}

async function renameCategory(oldName, newName) {
  const oldCategory = normalizeCategoryName(oldName);
  const newCategory = normalizeCategoryName(newName);
  if (!oldCategory || !newCategory || oldCategory === newCategory) return;

  const source = await CategoryGroup.findOne({ categories: oldCategory }).lean();
  if (!source) return;

  const oldCategoryStillUsed = await Question.exists({ category: oldCategory });
  if (!oldCategoryStillUsed) {
    await CategoryGroup.updateMany(
      { categories: oldCategory },
      { $pull: { categories: oldCategory } }
    );
  }

  const target = await CategoryGroup.findOne({ categories: newCategory }).lean();
  if (!target) {
    await CategoryGroup.updateOne(
      { key: source.key },
      { $addToSet: { categories: newCategory } }
    );
  }
}

/**
 * Usuwa z grup kategorie, których nie ma już w bazie pytań.
 * Z podaną nazwą kategorii (po usunięciu pytania) sprawdza tylko tę jedną
 * kategorię indeksem `{category, ID}` zamiast skanować wszystkie kategorie.
 */
async function pruneMissingCategories(categoryName) {
  if (categoryName !== undefined) {
    const category = normalizeCategoryName(categoryName);
    if (!category) return;
    const stillUsed = await Question.exists({ category });
    if (stillUsed) return;
    await CategoryGroup.updateMany(
      { categories: category },
      { $pull: { categories: category } }
    );
    return;
  }

  let categories = [];
  try {
    categories = (await Question.distinct("category")).filter(Boolean);
  } catch (error) {
    return;
  }
  const existing = new Set(categories);
  const groups = await CategoryGroup.find({ isFallback: false });
  for (const group of groups) {
    const filtered = (group.categories || []).filter((category) =>
      existing.has(category)
    );
    if (filtered.length !== (group.categories || []).length) {
      group.categories = filtered;
      await group.save();
    }
  }
}

module.exports = {
  DEFAULT_GROUPS,
  FALLBACK_KEY,
  FALLBACK_NAME,
  ensureCategoryGroups,
  getCategoryGroups,
  clearCategoryAssignments,
  pruneMissingCategories,
  removeCategory,
  renameCategory,
  replaceCategoryGroups,
  validateGroups,
};
