/**
 * Общие утилиты для regex-замен в DDL
 */

/**
 * Регистронезависимая замена с учётом границ слов
 */
function replaceWordBoundary(text, pattern, replacement, flags = "gi") {
	return text.replace(new RegExp(`\\b${pattern}\\b`, flags), replacement);
}

/**
 * Замена с сохранением регистра первого символа
 */
function replacePreservingCase(text, pattern, replacement) {
	return text.replace(new RegExp(pattern, "gi"), (match) => {
		if (match[0] === match[0].toUpperCase()) {
			return replacement.charAt(0).toUpperCase() + replacement.slice(1);
		}
		return replacement;
	});
}

/**
 * Удаление Oracle-специфичных физических параметров
 */
function removeOraclePhysicalParams(text) {
	const patterns = [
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

	patterns.forEach((pattern) => {
		text = text.replace(pattern, " ");
	});

	return text;
}

/**
 * Удаление префикса схемы и кавычек
 */
function removeSchemaPrefix(text, schemaName = "TESTUSER") {
	text = text.replace(new RegExp(`"${schemaName}"\\.`, "gi"), "");
	text = text.replace(/"([^"]+)"/g, "$1");
	return text;
}

/**
 * Приведение имён к lower_case (кроме SQL ключевых слов)
 */
function toLowerCaseIdentifiers(text) {
	const sqlKeywords = new Set([
		// DDL
		"CREATE",
		"TABLE",
		"ALTER",
		"ADD",
		"DROP",
		"INDEX",
		"UNIQUE",
		"PRIMARY",
		"KEY",
		"FOREIGN",
		"REFERENCES",
		"CONSTRAINT",
		"NOT",
		"NULL",
		"DEFAULT",
		"AUTO_INCREMENT",
		"ENGINE",
		"CHARSET",
		"COLLATE",
		"ON",
		"DELETE",
		"UPDATE",
		"CASCADE",
		"SET",
		"IF",
		"EXISTS",
		"GRANT",
		"ALL",
		"PRIVILEGES",
		"TO",
		"FLUSH",
		"DATABASE",
		// Типы данных
		"INT",
		"BIGINT",
		"SMALLINT",
		"TINYINT",
		"VARCHAR",
		"DECIMAL",
		"DATETIME",
		"DATE",
		"TEXT",
		"LONGTEXT",
		"LONGBLOB",
		"BLOB",
		"MEDIUMBLOB",
		"MEDIUMTEXT",
		"CHAR",
		"NUMERIC",
		"FLOAT",
		"DOUBLE",
		"BOOLEAN",
		"CLOB",
		"BFILE",
		"RAW",
		"VARBINARY",
		"NCHAR",
		"NVARCHAR",
		"BINARY",
		"TIME",
		"TIMESTAMP",
		"JSON",
		"GEOMETRY",
		"ENUM",
		"NVARCHAR2",
		"VARCHAR2",
		// Значения
		"CURRENT_TIMESTAMP",
		"CURRENT_DATE",
		"SYSDATE",
		"NOW",
		"CURDATE",
		// ENGINE
		"InnoDB",
		"MyISAM",
		// CHARSET
		"utf8mb4",
		"utf8",
		"latin1",
		// COLLATE
		"unicode_ci",
		"general_ci",
		"bin",
		"0900_ai_ci",
		// SQL
		"TRUE",
		"FALSE",
		"AND",
		"OR",
		"IN",
		"IS",
		"LIKE",
		"BETWEEN",
		"JOIN",
		"LEFT",
		"RIGHT",
		"INNER",
		"OUTER",
		"CROSS",
		"WHERE",
		"SELECT",
		"FROM",
		"INSERT",
		"INTO",
		"VALUES",
		"CHECK",
		"LENGTH",
		"IDENTITY",
		"GENERATED",
		"ALWAYS",
		"BY",
	]);

	// Матчим слова верхнего регистра (включая составные с underscore)
	// Negative lookahead/lookahead для букв — underscore не буква
	return text.replace(/(?<![A-Za-z])([A-Z][A-Z0-9]*(?:_[A-Z][A-Z0-9]*)*)(?![A-Za-z])/g, (match) => {
		return sqlKeywords.has(match) ? match : match.toLowerCase();
	});
}

/**
 * Очистка лишних пробелов
 */
function cleanWhitespace(text) {
	text = text.replace(/\s+,/g, ",");
	text = text.replace(/\s+;/g, ";");
	text = text.replace(/[ \t]+/g, " ");
	text = text.replace(/\n\s*\n/g, "\n");
	return text.trim();
}

/**
 * Oracle конкатенация: a || b || 'c' → CONCAT(CONCAT(a, b), 'c')
 * Простые выражения; вложенные скобки внутри операндов не поддерживаются.
 */
function convertConcatOperator(text) {
	const operand = String.raw`(?:'[^']*'|\w+\s*\([^)]*\)|[\w$.]+)`;
	const re = new RegExp(`(${operand})\\s*\\|\\|\\s*(${operand})`, "gi");
	let prev;
	while (prev !== text) {
		prev = text;
		text = text.replace(re, "CONCAT($1, $2)");
	}
	return text;
}

module.exports = {
	replaceWordBoundary,
	replacePreservingCase,
	removeOraclePhysicalParams,
	removeSchemaPrefix,
	toLowerCaseIdentifiers,
	convertConcatOperator,
	cleanWhitespace,
};
