/**
 * Конвертер строковых типов Oracle → MySQL
 * На основе таблицы миграции строковых типов
 */

/**
 * Выбор TEXT-типа MySQL по размеру в байтах
 */
function getTextTypeBySize(sizeBytes) {
	if (sizeBytes <= 65535) return "TEXT"; // 64 КБ
	if (sizeBytes <= 16777215) return "MEDIUMTEXT"; // 16 МБ
	return "LONGTEXT"; // 4 ГБ
}

/**
 * Основные преобразования строковых типов
 */
function convertTypes(ddl) {
	let result = ddl;

	// 0. NVARCHAR2(n) → VARCHAR(n) с utf8mb4 (ПЕРВЫМ, до VARCHAR2!)
	result = result.replace(/NVARCHAR2\s*\(\s*(\d+)\s*\)/gi, (match, n) => `VARCHAR(${n}) /* utf8mb4 */`);

	// 1. VARCHAR2(n) — основной тип
	// Обрабатываем в порядке убывания размера, чтобы большие не попали в маленькие
	// VARCHAR2(n) где n > 32767 → LONGTEXT
	result = result.replace(/VARCHAR2\s*\(\s*(\d+)\s*\)/gi, (match, nStr) => {
		const n = parseInt(nStr, 10);
		if (n > 32767) return "LONGTEXT";
		if (n > 16383) return "MEDIUMTEXT /* ⚠️ Oracle VARCHAR2 > 16383 — проверьте MAX_STRING_SIZE=EXTENDED */";
		return `VARCHAR(${n})`;
	});

	// 2. NVARCHAR2(n) → VARCHAR(n) с utf8mb4
	result = result.replace(/NVARCHAR2\s*\(\s*(\d+)\s*\)/gi, (match, n) => {
		console.log("Matched NVARCHAR2:", match); // отладка
		return `VARCHAR(${n}) /* utf8mb4 */`;
	});
	// 3. CHAR(n) — фиксированная длина
	result = result.replace(/CHAR\s*\(\s*(\d+)\s*\)/gi, (match, nStr) => {
		const n = parseInt(nStr, 10);
		if (n > 255) return `VARCHAR(${n}) /* ⚠️ MySQL CHAR максимум 255 символов */`;
		return `CHAR(${n})`;
	});

	// 4. NCHAR(n) → VARCHAR(n) с utf8mb4 (не умножать на 2!)
	result = result.replace(/NCHAR\s*\(\s*(\d+)\s*\)/gi, (match, n) => `VARCHAR(${n}) /* utf8mb4, не умножать на 2 */`);

	// 5. CLOB — по фактическому размеру (дефолт → LONGTEXT, но лучше проверить)
	// Без контекста размера — ставим LONGTEXT с комментарием
	result = result.replace(/\bCLOB\b/gi, "LONGTEXT /* ⚠️ Проверьте MAX(DBMS_LOB.GETLENGTH(col)): < 64КБ → TEXT, < 16МБ → MEDIUMTEXT */");

	// 6. NCLOB → LONGTEXT с utf8mb4
	result = result.replace(/\bNCLOB\b/gi, "LONGTEXT /* utf8mb4, проверка по байтам */");

	// 7. LONG (устаревший в Oracle) → LONGTEXT
	result = result.replace(/\bLONG\b/gi, "LONGTEXT /* ⚠️ Только перенос существующих данных */");

	// 8. BFILE → VARCHAR(512) + внешнее хранилище
	result = result.replace(/\bBFILE\b/gi, "VARCHAR(512) /* ⚠️ Путь + хеш SHA-256, файл во внешнем хранилище */");

	// 9. URIType / HTTPURITYPE → VARCHAR(2000)
	result = result.replace(/\bURIType\b/gi, "VARCHAR(2000)");
	result = result.replace(/\bHTTPURITYPE\b/gi, "VARCHAR(2000)");

	// 10. ORDSYS / ORDImage / ORDAudio → VARCHAR(512) + внешнее хранилище
	result = result.replace(/\bORDSYS\b/gi, "VARCHAR(512) /* путь + хеш */");
	result = result.replace(/\bORDImage\b/gi, "VARCHAR(512) /* путь + хеш */");
	result = result.replace(/\bORDAudio\b/gi, "VARCHAR(512) /* путь + хеш */");

	return result;
}

/**
 * Парсит список значений из CHECK IN (...) с учётом кавычек и экранирования.
 * Возвращает массив строк БЕЗ кавычек.
 */
function parseCheckValues(raw) {
	const values = [];
	let current = "";
	let inQuote = null; // null | "'" | '"'

	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i];

		if (inQuote) {
			if (ch === inQuote) {
				// Oracle: '' внутри строки = один символ '
				if (raw[i + 1] === inQuote) {
					current += ch;
					i++; // пропускаем вторую кавычку
				} else {
					inQuote = null;
				}
			} else {
				current += ch;
			}
		} else {
			if (ch === "'" || ch === '"') {
				inQuote = ch;
			} else if (ch === ",") {
				values.push(current.trim());
				current = "";
			} else {
				current += ch;
			}
		}
	}
	if (current.trim() !== "") {
		values.push(current.trim());
	}
	return values;
}

/**
 * Проверяет, является ли значение числовым литералом
 */
function isNumericLiteral(v) {
	return /^-?\d+(\.\d+)?$/.test(v);
}

/**
 * Конвертация CHECK (col IN (...)) → ENUM
 *
 * Обрабатывает два случая:
 * 1. Inline CHECK после типа:  status VARCHAR2(10) CHECK (status IN ('A','B'))
 * 2. Отдельный CONSTRAINT:     CONSTRAINT chk CHECK (status IN ('A','B'))
 *
 * Правила:
 * - Работает только с текстовыми значениями (числовые CHECK пропускаем)
 * - Игнорирует NOT IN, AND, OR, NULL
 * - Конвертирует двойные кавычки в одинарные
 * - Проверяет лимиты MySQL ENUM (≤65535 значений, ≤65535 символов суммарно)
 * - Удаляет сам CHECK после замены типа на ENUM
 */
function convertCheckToEnum(ddl) {
	let result = ddl;

	// ============================================================
	// ШАГ 1: Inline CHECK после типа колонки
	// status VARCHAR2(10) [CONSTRAINT chk] CHECK (status IN ('A','B','C'))
	// ============================================================
	const inlinePattern = /((?:NVARCHAR2|VARCHAR2|VARCHAR|NCHAR|CHAR|CLOB|NCLOB)\s*(?:\(\s*\d+\s*(?:\s+CHAR|\s+BYTE)?\s*\))?)(?:\s+CONSTRAINT\s+\w+)?\s+CHECK\s*\(\s*(\w+)\s+IN\s*\(([^()]*)\)\s*\)/gi;

	result = result.replace(inlinePattern, (match, type, colName, rawValues) => {
		// Защита от составных CHECK
		if (/\b(AND|OR|NOT)\b/i.test(rawValues)) return match;

		const values = parseCheckValues(rawValues).filter((v) => v.toUpperCase() !== "NULL");

		if (values.length === 0) return match;
		if (values.some(isNumericLiteral)) return match; // числовой CHECK — не ENUM
		if (values.length > 65535) return match;

		// Считаем суммарную длину ENUM-определения
		const totalLen = values.reduce((s, v) => s + v.length + 3, 0); // +3 на кавычки и запятую
		if (totalLen > 65535) return match;

		// Собираем ENUM('a','b','c') — конвертируем кавычки в одинарные
		const enumValues = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");

		return `ENUM(${enumValues})`;
	});

	// ============================================================
	// ШАГ 2: Отдельный CONSTRAINT CHECK
	// CONSTRAINT chk_status CHECK (status IN ('A','B','C'))
	// Нужно: 1) найти тип колонки status, 2) заменить на ENUM, 3) удалить CONSTRAINT
	// ============================================================

	// Сначала собираем карту: colName → enumValues
	const enumMap = new Map();
	const constraintPattern = /CONSTRAINT\s+\w+\s+CHECK\s*\(\s*(\w+)\s+IN\s*\(([^()]*)\)\s*\)/gi;

	let m;
	while ((m = constraintPattern.exec(result)) !== null) {
		const [, colName, rawValues] = m;

		if (/\b(AND|OR|NOT)\b/i.test(rawValues)) continue;

		const values = parseCheckValues(rawValues).filter((v) => v.toUpperCase() !== "NULL");

		if (values.length === 0) continue;
		if (values.some(isNumericLiteral)) continue;
		if (values.length > 65535) continue;

		const totalLen = values.reduce((s, v) => s + v.length + 3, 0);
		if (totalLen > 65535) continue;

		const enumValues = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");

		enumMap.set(colName.toUpperCase(), enumValues);
	}

	// Теперь применяем замены для каждой колонки
	for (const [colName, enumValues] of enumMap) {
		// 2a. Заменяем тип колонки на ENUM
		// Ищем: colName <строковый тип>(...)
		const typePattern = new RegExp(`\\b(${colName})\\s+((?:NVARCHAR2|VARCHAR2|VARCHAR|NCHAR|CHAR|CLOB|NCLOB)\\s*(?:\\(\\s*\\d+\\s*(?:\\s+CHAR|\\s+BYTE)?\\s*\\))?)`, "gi");
		result = result.replace(typePattern, `$1 ENUM(${enumValues})`);

		// 2b. Удаляем CONSTRAINT CHECK (с возможной запятой перед ним)
		const constraintRemove = new RegExp(`\\s*,?\\s*CONSTRAINT\\s+\\w+\\s+CHECK\\s*\\(\\s*${colName}\\s+IN\\s*\\([^()]*\\)\\s*\\)`, "gi");
		result = result.replace(constraintRemove, "");
	}

	// ============================================================
	// ШАГ 3: Чистим висячие запятые после удалённых CONSTRAINT
	// ============================================================
	result = result.replace(/,\s*\)/g, ")"); // ,) → )
	result = result.replace(/\(\s*,/g, "("); // (, → (
	result = result.replace(/,\s*,/g, ","); // ,, → ,

	return result;
}

/**
 * Конвертация DEFAULT значений для строковых типов
 */
function convertDefaults(ddl) {
	let result = ddl;

	// EMPTY_BLOB() → x'' (для BLOB, но здесь на всякий случай)
	result = result.replace(/\bEMPTY_BLOB\s*\(\s*\)/gi, "x''");

	// SYSDATE → CURRENT_TIMESTAMP (для DEFAULT)
	result = result.replace(/DEFAULT\s+SYSDATE/gi, "DEFAULT CURRENT_TIMESTAMP");
	result = result.replace(/DEFAULT\s+SYSTIMESTAMP/gi, "DEFAULT CURRENT_TIMESTAMP(6)");

	return result;
}

/**
 * Добавление COLLATE для строковых типов
 */
function addCollation(ddl) {
	// Добавляем DEFAULT CHARSET и COLLATE в конец CREATE TABLE
	let result = ddl.replace(/(\)\s*(?:ENGINE\s*=\s*\w+)?\s*(?:DEFAULT\s+CHARSET\s*=\s*\w+)?\s*(?:COLLATE\s*=\s*\w+)?\s*;)/gi, ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;");

	// Если ENGINE/CHARSET не были указаны — добавляем
	if (!result.match(/ENGINE\s*=/i)) {
		result = result.replace(/\);/g, ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;");
	}

	return result;
}

module.exports = {
	getTextTypeBySize,
	convertTypes,
	convertCheckToEnum,
	convertDefaults,
	addCollation,
};
