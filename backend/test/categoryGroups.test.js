const test = require("node:test");
const assert = require("node:assert/strict");
const { validateGroups } = require("../src/services/categoryGroups");

function groups(overrides = []) {
  return [
    { key: "egzaminy", name: "Egzaminy", order: 0, categories: ["Egzamin 2020"] },
    { key: "testy-prawnicze", name: "Testy prawnicze", order: 1, categories: ["TP: Cywilne"] },
    ...overrides,
  ];
}

test("validateGroups dodaje Pozostałe i normalizuje kolejność", () => {
  const result = validateGroups(groups());
  assert.equal(result.length, 3);
  assert.equal(result.at(-1).key, "pozostale");
  assert.equal(result.at(-1).isFallback, true);
  assert.deepEqual(result.map((group) => group.order), [0, 1, 2]);
});

test("validateGroups odrzuca kategorię przypisaną do dwóch grup", () => {
  assert.throws(
    () =>
      validateGroups([
        ...groups(),
        {
          key: "trzecia",
          name: "Trzecia",
          order: 2,
          categories: ["Egzamin 2020"],
        },
      ]),
    /przypisana do wielu grup/
  );
});

test("validateGroups odrzuca duplikat klucza i nazwy", () => {
  assert.throws(
    () => validateGroups([...groups(), { key: "egzaminy", name: "Inna", categories: [] }]),
    /Duplikat klucza/
  );
  assert.throws(
    () => validateGroups([...groups(), { key: "inna", name: "Egzaminy", categories: [] }]),
    /Duplikat nazwy/
  );
});

test("validateGroups wymaga poprawnego klucza", () => {
  assert.throws(
    () => validateGroups([{ key: "Zły klucz!", name: "Zła", categories: [] }]),
    /Nieprawidłowy klucz/
  );
});

test("validateGroups ignoruje kategorie grupy Pozostałe", () => {
  const result = validateGroups([
    ...groups(),
    {
      key: "pozostale",
      name: "Pozostałe",
      order: 2,
      isFallback: true,
      categories: ["Nie powinno być"],
    },
  ]);
  assert.deepEqual(result.find((group) => group.isFallback).categories, []);
});
