const fs = require("fs");
const path = require("path");

// Импорт утилит
const { removeOraclePhysicalParams, removeSchemaPrefix, toLowerCaseIdentifiers, cleanWhitespace } = require("../utils/regex-helpers");

// Импорт конвертеров
const numericConverter = require("./converters/numeric-types");
const stringConverter = require("./converters/string-types");
const binaryConverter = require("./converters/binary-types");
const datetimeConverter = require("./converters/datetime-types");
const specialConverter = require("./converters/special-types");
const partitionConverter = require("./converters/partition-types");
const functionsConverter = require("./converters/oracle-functions");

/**
 * Главная функция конвертации Oracle DDL → MySQL DDL
 * @param {string} oracleDDL - Исходный DDL
 * @param {string} sourceSchema - Имя схемы в Oracle, которое нужно удалить (по умолчанию "TESTUSER")
 * @param {string} targetSchema - Имя целевой схемы в MySQL (по умолчанию "target_db")
 */
function convertOracleDDLToMySQL(oracleDDL, sourceSchema = "TESTUSER", targetSchema = "target_db") {
	let mysqlDDL = oracleDDL;

	// ШАГ 1: Удаление Oracle-специфичных физических параметров
	mysqlDDL = removeOraclePhysicalParams(mysqlDDL);

	// ШАГ 2: Удаление префикса ИСХОДНОЙ схемы (например, "TESTUSER.")
	// Именно его нужно удалять, так как он присутствует в Oracle DDL
	mysqlDDL = removeSchemaPrefix(mysqlDDL, sourceSchema);

	// (Опционально) Если нужно явно указать схему в MySQL, можно раскомментировать:
	// mysqlDDL = `USE ${targetSchema};\n\n${mysqlDDL}`;

	// ШАГ 3: Конвертация специальных типов
	mysqlDDL = specialConverter.convertTypes(mysqlDDL);
	mysqlDDL = specialConverter.convertConstraints(mysqlDDL);

	// ШАГ 4: Конвертация числовых типов
	mysqlDDL = numericConverter.convertTypes(mysqlDDL);
	mysqlDDL = numericConverter.convertIdentity(mysqlDDL);
	mysqlDDL = numericConverter.convertRowid(mysqlDDL);

	// ШАГ 5: Конвертация строковых типов
	mysqlDDL = stringConverter.convertTypes(mysqlDDL);
	mysqlDDL = stringConverter.convertCheckToEnum(mysqlDDL);
	mysqlDDL = stringConverter.convertDefaults(mysqlDDL);

	// ШАГ 6: Конвертация бинарных типов
	mysqlDDL = binaryConverter.convertTypes(mysqlDDL);
	mysqlDDL = binaryConverter.convertDefaults(mysqlDDL);

	// ШАГ 7: Конвертация типов даты/времени
	mysqlDDL = datetimeConverter.convertTypes(mysqlDDL);

	// ШАГ 7.5: Конвертация PARTITION BY (ДО добавления ENGINE!)
	mysqlDDL = partitionConverter.convertPartitioning(mysqlDDL);

	// ШАГ 7.6: ВСЕ Oracle-функции в одном месте
	mysqlDDL = functionsConverter.convertAll(mysqlDDL);

	// ШАГ 8: Удаление CREATE UNIQUE INDEX
	mysqlDDL = mysqlDDL.replace(/CREATE\s+UNIQUE\s+INDEX[^;]+;/gi, "");

	// ШАГ 9: Приведение имён к lower_case
	mysqlDDL = toLowerCaseIdentifiers(mysqlDDL);

	// ШАГ 10: Конвертация ALTER TABLE ... ADD CONSTRAINT FOREIGN KEY
	mysqlDDL = mysqlDDL.replace(
		/ALTER\s+TABLE\s+(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)\s+FOREIGN\s+KEY\s*\((\w+)\)\s*REFERENCES\s+(\w+)\s*\((\w+)\)\s*;?/gi,
		"ALTER TABLE $1 ADD CONSTRAINT $2 FOREIGN KEY ($3) REFERENCES $4($5);",
	);

	// ШАГ 11: Исправление CREATE TABLE — добавление ENGINE и CHARSET
	// ⚠️ ИСПРАВЛЕНО: негативный lookahead, чтобы НЕ трогать партиционированные
	// таблицы (ENGINE для них уже вставлен на шаге 10.5)
	mysqlDDL = mysqlDDL.replace(/(PRIMARY\s+KEY\s*\([^)]+\))(?![^;]*\bPARTITION\b)[^;]*;/gi, "$1\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

	// ШАГ 12: Убираем ENGINE/CHARSET/COLLATE из ALTER TABLE ADD CONSTRAINT
	mysqlDDL = mysqlDDL.replace(/(ALTER\s+TABLE\s+\w+\s+ADD\s+CONSTRAINT\s+\w+\s+FOREIGN\s+KEY\s*\(\w+\)\s*REFERENCES\s+\w+\s*\(\w+\))[\s\S]*?(ENGINE\s*=\s*InnoDB[^;]*)/gi, "$1;");

	// ШАГ 13: Приведение имён констрейнтов к lower_case
	mysqlDDL = mysqlDDL.replace(/ADD\s+CONSTRAINT\s+([A-Z_]+)/gi, (match, constraintName) => `ADD CONSTRAINT ${constraintName.toLowerCase()}`);

	// ШАГ 14: Удаление специфичных комментариев
	mysqlDDL = mysqlDDL.replace(/--\s*[^\n]+внешние[^\n]*/gi, "");

	// ШАГ 15: Добавление COLLATE для строковых типов
	mysqlDDL = stringConverter.addCollation(mysqlDDL);

	// ШАГ 16: Добавление предупреждений
	mysqlDDL = binaryConverter.addWarnings(mysqlDDL);
	mysqlDDL = datetimeConverter.addWarnings(mysqlDDL);

	// ШАГ 17: Удаляем все комментарии /* ... */ из финального DDL
	mysqlDDL = mysqlDDL.replace(/\/\*[\s\S]*?\*\//g, "");

	// ШАГ 18: Удаляем однострочные комментарии -- ...
	mysqlDDL = mysqlDDL.replace(/--[^\n]*/g, "");

	// ШАГ 19: Очистка лишних пробелов
	mysqlDDL = cleanWhitespace(mysqlDDL);

	return mysqlDDL;
}

// Точка входа при запуске из CLI
if (require.main === module) {
	const inputFile = process.argv[2];
	const outputFile = process.argv[3];
	// Теперь мы явно разделяем source и target.
	// Если sourceSchema тоже должен быть аргументом, можно добавить process.argv[4]
	const sourceSchema = "TESTUSER";
	const targetSchema = process.argv[4] || "target_db";

	if (!inputFile || !outputFile) {
		console.log("Usage: node oracle-to-mysql-converter.js <input.sql> <output.sql> [target_schema]");
		process.exit(1);
	}

	const outputDir = path.dirname(outputFile);
	fs.mkdirSync(outputDir, { recursive: true });

	const oracleDDL = fs.readFileSync(inputFile, "utf8");
	const mysqlDDL = convertOracleDDLToMySQL(oracleDDL, sourceSchema, targetSchema);

	fs.writeFileSync(outputFile, mysqlDDL, "utf8");
	console.log(`✅ Conversion complete: ${inputFile} → ${outputFile}`);
}

module.exports = { convertOracleDDLToMySQL };
