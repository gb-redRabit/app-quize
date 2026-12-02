require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const connectDB = require("./src/config/database");
const {
  validateBackup,
  parseBackupText,
  describeBackup,
} = require("./src/services/backupFormat");
const {
  restoreBackupData,
} = require("./src/services/backupRestore");

function usage() {
  console.log(
    [
      "Użycie:",
      "  node restoreBackup.js <plik.json> --dry-run",
      "  node restoreBackup.js <plik.json> --yes",
      "",
      "  --dry-run  tylko sprawdza plik i pokazuje liczbę dokumentów",
      "  --yes      potwierdza nadpisanie danych w bazie (wymagane)",
    ].join("\n")
  );
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith("--"));
  const confirmed = args.includes("--yes");
  const dryRun = args.includes("--dry-run");

  if (!file) {
    usage();
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error("Brak MONGO_URI w backend/.env.");
    process.exit(1);
  }

  const absolutePath = path.resolve(file);
  let payload;
  try {
    payload = parseBackupText(fs.readFileSync(absolutePath, "utf8"));
  } catch (error) {
    console.error(`Nie można wczytać kopii: ${error.message}`);
    process.exit(1);
  }

  console.log(`Kopia: ${absolutePath}`);
  console.log(`Utworzona: ${payload.createdAt || "nieznana data"}`);
  console.log(`Zawartość: ${describeBackup(payload)}`);

  if (dryRun) {
    console.log("--dry-run: nic nie zmieniono.");
    return;
  }
  if (!confirmed) {
    console.error(
      "Przerwano: przywrócenie NADPISZE dane w bazie. Dodaj --yes, aby potwierdzić."
    );
    process.exit(1);
  }

  await connectDB();
  try {
    const result = await restoreBackupData(payload);
    console.log("Przywrócono:", result.restored);
    console.log("Nowa wersja pytań:", result.version);
    console.log("Przywracanie zakończone. Zaloguj się ponownie w aplikacji.");
  } finally {
    await mongoose.disconnect();
  }
}

module.exports = { validateBackup, parseBackupText, describeBackup };

if (require.main === module) {
  main().catch((error) => {
    console.error("Błąd przywracania kopii:", error);
    process.exit(1);
  });
}
