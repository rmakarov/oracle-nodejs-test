const fs = require("fs");
const path = require("path");

function convertOracleDDLToMySQL(oracleDDL, targetSchema = "target_db") {
	let mysqlDDL = oracleDDL;

	// 1. Удаляем Oracle-специфичные физические параметры
	const oracleSpecificPatterns = [
		/\s*TABLESPACE\s+"[^"]+"\s*/gi,
		/\s*STORAGE\s*\([^)]*\)\s*/gi,
		/\s*PCTFREE\s+\d+\s*/gi,
		/\s*PCTUSED\s+\d+\s*/gi,
		/\s*INITRANS\s+\d+\s*/gi,
		/\s*MAXTRANS\s+\d+\s*/gi,
		/\s*NOCOMPRESS\s*/gi,
		/\s*LOGGING\s*/gi,
		/\s*SEGMENT\s+CREATION\s+\w+\s*/gi,
		/\s*BUFFER_POOL\s+\w+\s*/gi,
		/\s*FLASH_CACHE\s+\w+\s*/gi,
		/\s*CELL_FLASH_CACHE\s+\w+\s*/gi,
		/\s*FREELISTS\s+\d+\s*/gi,
		/\s*FREELIST\s+GROUPS\s+\d+\s*/gi,
		/\s*MINEXTENTS\s+\d+\s*/gi,
		/\s*MAXEXTENTS\s+\d+\s*/gi,
		/\s*PCTINCREASE\s+\d+\s*/gi,
		/\s*USING\s+INDEX[^;)]*/gi,
		/\s+ENABLE\s*/gi,
		/\s*NOORDER\s*/gi,
		/\s*NOCYCLE\s*/gi,
		/\s*NOKEEP\s*/gi,
		/\s*NOSCALE\s*/gi,
		/\s*CACHE\s+\d+\s*/gi,
		/\s*INCREMENT\s+BY\s+\d+\s*/gi,
		/\s*START\s+WITH\s+\d+\s*/gi,
		/\s*MINVALUE\s+\d+\s*/gi,
		/\s*MAXVALUE\s+\d+\s*/gi,
	];

	oracleSpecificPatterns.forEach((pattern) => {
		mysqlDDL = mysqlDDL.replace(pattern, " ");
	});

	// 2. Конвертируем типы данных
	mysqlDDL = mysqlDDL.replace(/NUMBER\s+GENERATED\s+BY\s+DEFAULT\s+AS\s+IDENTITY[^,]*/gi, "INT NOT NULL AUTO_INCREMENT");
	mysqlDDL = mysqlDDL.replace(/NUMBER\s*\((\d+),(\d+)\)/gi, "DECIMAL($1,$2)");
	mysqlDDL = mysqlDDL.replace(/\bNUMBER\b/gi, "INT");
	mysqlDDL = mysqlDDL.replace(/\bVARCHAR2\b/gi, "VARCHAR");
	mysqlDDL = mysqlDDL.replace(/\bDATE\b/gi, "DATETIME");
	mysqlDDL = mysqlDDL.replace(/\bSYSDATE\b/gi, "CURRENT_TIMESTAMP");

	// 3. Удаляем CREATE UNIQUE INDEX для PRIMARY KEY (MySQL создаёт автоматически)
	mysqlDDL = mysqlDDL.replace(/CREATE\s+UNIQUE\s+INDEX[^;]+;/gi, "");

	// 4. Убираем префикс схемы "TESTUSER." и кавычки
	mysqlDDL = mysqlDDL.replace(/"TESTUSER"\./gi, "");
	mysqlDDL = mysqlDDL.replace(/"([^"]+)"/g, "$1");

	// 5. Приводим имена таблиц и колонок к lower_case
	// Заменяем имена после CREATE TABLE, ALTER TABLE, REFERENCES
	mysqlDDL = mysqlDDL.replace(/\b(CREATE\s+TABLE|ALTER\s+TABLE|REFERENCES)\s+([A-Z_]+)/gi, (match, keyword, tableName) => `${keyword} ${tableName.toLowerCase()}`);

	// Заменяем имена колонок в определениях (упрощённо)
	mysqlDDL = mysqlDDL.replace(/\b(ID|NAME|ROLE|DEPARTMENT_ID|HIRE_DATE|AMOUNT|PAYOUT_DATE|STATUS|BASE_SALARY|CURRENCY|EFFECTIVE_DATE|LOCATION)\b/gi, (match) => match.toLowerCase());

	// 6. Конвертируем ALTER TABLE ... ADD CONSTRAINT FOREIGN KEY
	mysqlDDL = mysqlDDL.replace(
		/ALTER\s+TABLE\s+(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)\s+FOREIGN\s+KEY\s*\((\w+)\)\s*REFERENCES\s+(\w+)\s*\((\w+)\)\s*;?/gi,
		"ALTER TABLE $1 ADD CONSTRAINT $2 FOREIGN KEY ($3) REFERENCES $4($5);",
	);

	// 7. Исправляем CREATE TABLE — добавляем закрывающую скобку и ENGINE
	// Ищем паттерн: PRIMARY KEY (xxx) [возможно мусор] ;
	// И заменяем на: PRIMARY KEY (xxx)\n) ENGINE=InnoDB...;
	mysqlDDL = mysqlDDL.replace(/(PRIMARY\s+KEY\s*\(\s*\w+\s*\))\s*\)\s*;?/gi, "$1\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

	// 8. Убираем ENGINE=InnoDB из ALTER TABLE (если попал туда)
	mysqlDDL = mysqlDDL.replace(/(ALTER\s+TABLE\s+\w+\s+ADD\s+CONSTRAINT\s+\w+\s+FOREIGN\s+KEY\s*\(\w+\)\s*REFERENCES\s+\w+\s*\(\w+\))\s+ENGINE=InnoDB[^;]*/gi, "$1;");

	// 8.1. Приводим имена констрейнтов к lower_case
	mysqlDDL = mysqlDDL.replace(/ADD\s+CONSTRAINT\s+([A-Z_]+)/gi, (match, constraintName) => `ADD CONSTRAINT ${constraintName.toLowerCase()}`);

	// 9. Удаляем комментарии вида "-- TESTUSER.EMPLOYEES внешние включи"
	mysqlDDL = mysqlDDL.replace(/--\s*[^\n]+внешние[^\n]*/gi, "");

	// 10. Чистим множественные пробелы и пустые строки
	mysqlDDL = mysqlDDL.replace(/[ \t]+/g, " ");
	mysqlDDL = mysqlDDL.replace(/\n\s*\n/g, "\n");
	mysqlDDL = mysqlDDL.trim();

	// 11. Финальная очистка: убираем любые дублирующиеся ) и ; после ENGINE=InnoDB
	mysqlDDL = mysqlDDL.replace(/(ENGINE=InnoDB[^;]*;)\s*\)\s*;?/gi, "$1");

	// 12. Приводим ВСЕ имена колонок к lower_case (более общая регулярка)
	// Ищем слова в верхнем регистре после запятой или открывающей скобки
	mysqlDDL = mysqlDDL.replace(/(\s)([A-Z][A-Z_0-9]+)(\s)/g, (match, before, columnName, after) => {
		// Не трогаем SQL-ключевые слова
		const sqlKeywords = [
			"INT",
			"VARCHAR",
			"DECIMAL",
			"DATETIME",
			"NOT",
			"NULL",
			"DEFAULT",
			"PRIMARY",
			"KEY",
			"AUTO_INCREMENT",
			"CURRENT_TIMESTAMP",
			"ENGINE",
			"CHARSET",
			"COLLATE",
			"FOREIGN",
			"REFERENCES",
			"CONSTRAINT",
			"TABLE",
			"ALTER",
			"ADD",
		];
		if (sqlKeywords.includes(columnName)) {
			return match;
		}
		return `${before}${columnName.toLowerCase()}${after}`;
	});

	// 13. Убираем лишние пробелы перед запятыми и точками с запятой
	mysqlDDL = mysqlDDL.replace(/\s+,/g, ",");
	mysqlDDL = mysqlDDL.replace(/\s+;/g, ";");

	return mysqlDDL;
}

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
