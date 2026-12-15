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
	console.log("Before NVARCHAR2:", result); // отладка
	result = result.replace(/NVARCHAR2\s*\(\s*(\d+)\s*\)/gi, (match, n) => {
		console.log("Matched NVARCHAR2:", match); // отладка
		return `VARCHAR(${n}) /* utf8mb4 */`;
	});
	console.log("After NVARCHAR2:", result); // отладка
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
 * Конвертация CHECK (col IN (...)) → ENUM
 */
function convertCheckToEnum(ddl) {
	let result = ddl;

	// Находим VARCHAR2/CHAR + CHECK (col IN ('A','B','C'))
	// Это сложный паттерн — обычно CHECK идёт отдельным CONSTRAINT
	// Обрабатываем inline CHECK после типа
	result = result.replace(/(VARCHAR\(\d+\)|CHAR\(\d+\)|VARCHAR2\(\d+\))\s+CHECK\s*\(\s*\w+\s+IN\s*\(([^)]+)\)\s*\)/gi, (match, type, values) => {
		// Проверяем количество значений
		const valueList = values.split(",").map((v) => v.trim());
		if (valueList.length > 255) {
			return `${type} CHECK (${match.match(/\w+\s+IN/)[0].split(/\s+/)[0]} IN (${values})) /* > 255 значений — ENUM неудобен */`;
		}
		return `ENUM(${values})`;
	});

	// Отдельные CONSTRAINT CHECK → оставляем как CHECK (MySQL поддерживает)
	// Но можно добавить комментарий
	result = result.replace(/(CONSTRAINT\s+\w+\s+CHECK\s*\([^)]+IN\s*\([^)]+\)[^)]*\))/gi, "$1 /* рассмотрите ENUM если значений ≤ 255 */");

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
