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

/**
 * Главная функция конвертации Oracle DDL → MySQL DDL
 * Применяет все конвертеры в правильном порядке
 */
function convertOracleDDLToMySQL(oracleDDL, targetSchema = "target_db") {
	let mysqlDDL = oracleDDL;

	// ШАГ 1: Удаление Oracle-специфичных физических параметров
	mysqlDDL = removeOraclePhysicalParams(mysqlDDL);

	// ШАГ 2: Удаление префикса схемы и кавычек
	mysqlDDL = removeSchemaPrefix(mysqlDDL, "TESTUSER");

	// ШАГ 3: Конвертация специальных типов (JSON, XMLTYPE, OBJECT TYPE и т.д.)
	// Делаем это рано, чтобы не конфликтовало с базовыми типами
	mysqlDDL = specialConverter.convertTypes(mysqlDDL);
	mysqlDDL = specialConverter.convertFunctions(mysqlDDL);
	mysqlDDL = specialConverter.convertConstraints(mysqlDDL);

	// ШАГ 4: Конвертация числовых типов
	// NUMBER(p,s) → DECIMAL/TINYINT/SMALLINT/INT/BIGINT
	// FLOAT(n) → FLOAT/DOUBLE/DECIMAL
	// BINARY_FLOAT/BINARY_DOUBLE → FLOAT/DOUBLE
	mysqlDDL = numericConverter.convertTypes(mysqlDDL);
	mysqlDDL = numericConverter.convertIdentity(mysqlDDL);
	mysqlDDL = numericConverter.convertRowid(mysqlDDL);

	// ШАГ 5: Конвертация строковых типов
	// VARCHAR2 → VARCHAR, CHAR, CLOB → TEXT/MEDIUMTEXT/LONGTEXT
	// CHECK (col IN (...)) → ENUM
	mysqlDDL = stringConverter.convertTypes(mysqlDDL);
	mysqlDDL = stringConverter.convertCheckToEnum(mysqlDDL);
	mysqlDDL = stringConverter.convertDefaults(mysqlDDL);

	// ШАГ 6: Конвертация бинарных типов
	// RAW → BINARY/VARBINARY, BLOB → BLOB/MEDIUMBLOB/LONGBLOB
	// EMPTY_BLOB() → x''
	mysqlDDL = binaryConverter.convertTypes(mysqlDDL);
	mysqlDDL = binaryConverter.convertDefaults(mysqlDDL);

	// ШАГ 7: Конвертация типов даты/времени
	// DATE → DATETIME, TIMESTAMP → DATETIME(p)
	// INTERVAL → BIGINT/INT/VARCHAR
	// SYSDATE → CURRENT_TIMESTAMP/NOW()
	mysqlDDL = datetimeConverter.convertTypes(mysqlDDL);
	mysqlDDL = datetimeConverter.convertFunctions(mysqlDDL);

	// ШАГ 8: Удаление CREATE UNIQUE INDEX (MySQL создаёт автоматически для PK)
	mysqlDDL = mysqlDDL.replace(/CREATE\s+UNIQUE\s+INDEX[^;]+;/gi, "");

	// ШАГ 9: Приведение имён к lower_case (кроме SQL ключевых слов)
	mysqlDDL = toLowerCaseIdentifiers(mysqlDDL);

	// ШАГ 10: Конвертация ALTER TABLE ... ADD CONSTRAINT FOREIGN KEY
	mysqlDDL = mysqlDDL.replace(
		/ALTER\s+TABLE\s+(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)\s+FOREIGN\s+KEY\s*\((\w+)\)\s*REFERENCES\s+(\w+)\s*\((\w+)\)\s*;?/gi,
		"ALTER TABLE $1 ADD CONSTRAINT $2 FOREIGN KEY ($3) REFERENCES $4($5);",
	);

	// ШАГ 11: Исправление CREATE TABLE — добавление ENGINE и CHARSET
	mysqlDDL = mysqlDDL.replace(/(PRIMARY\s+KEY\s*\([^)]+\))[^;]*;/gi, "$1\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

	// 12. Убираем ENGINE/CHARSET/COLLATE из ALTER TABLE ADD CONSTRAINT
	// Работает с любыми пробельными символами между FOREIGN KEY и ENGINE
	mysqlDDL = mysqlDDL.replace(/(ALTER\s+TABLE\s+\w+\s+ADD\s+CONSTRAINT\s+\w+\s+FOREIGN\s+KEY\s*\(\w+\)\s*REFERENCES\s+\w+\s*\(\w+\))[\s\S]*?(ENGINE\s*=\s*InnoDB[^;]*)/gi, "$1;");

	// ШАГ 13: Приведение имён констрейнтов к lower_case
	mysqlDDL = mysqlDDL.replace(/ADD\s+CONSTRAINT\s+([A-Z_]+)/gi, (match, constraintName) => `ADD CONSTRAINT ${constraintName.toLowerCase()}`);

	// ШАГ 14: Удаление комментариев вида "-- TESTUSER.EMPLOYEES внешние включи"
	mysqlDDL = mysqlDDL.replace(/--\s*[^\n]+внешние[^\n]*/gi, "");

	// ШАГ 15: Добавление COLLATE для строковых типов
	mysqlDDL = stringConverter.addCollation(mysqlDDL);

	// ШАГ 16: Добавление предупреждений
	mysqlDDL = binaryConverter.addWarnings(mysqlDDL);
	mysqlDDL = datetimeConverter.addWarnings(mysqlDDL);

	// ШАГ 17: Удаляем все комментарии /* ... */ из финального DDL
	// Они могут ломать парсинг MySQL между типом и DEFAULT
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
	const targetSchema = process.argv[4] || "target_db";

	if (!inputFile || !outputFile) {
		console.log("Usage: node oracle-to-mysql-converter.js <input.sql> <output.sql> [target_schema]");
		process.exit(1);
	}

	const outputDir = path.dirname(outputFile);
	fs.mkdirSync(outputDir, { recursive: true });

	const oracleDDL = fs.readFileSync(inputFile, "utf8");
	const mysqlDDL = convertOracleDDLToMySQL(oracleDDL, targetSchema);

	fs.writeFileSync(outputFile, mysqlDDL, "utf8");
	console.log(`✅ Conversion complete: ${inputFile} → ${outputFile}`);
}

module.exports = { convertOracleDDLToMySQL };
