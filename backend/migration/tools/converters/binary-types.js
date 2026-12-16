/**
 * Конвертер бинарных типов Oracle → MySQL
 * На основе таблицы миграции бинарных типов
 */

/**
 * Выбор BLOB-типа MySQL по размеру в байтах
 */
function getBlobTypeBySize(sizeBytes) {
	if (sizeBytes <= 65535) return "BLOB"; // 64 КБ
	if (sizeBytes <= 16777215) return "MEDIUMBLOB"; // 16 МБ
	return "LONGBLOB"; // 4 ГБ
}

/**
 * Основные преобразования бинарных типов
 */
function convertTypes(ddl) {
	let result = ddl;

	// 1. RAW(n) — бинарные данные фиксированной/переменной длины
	// RAW(n) где n ≤ 255 → BINARY(n) (фиксированная длина, дополняется нулями)
	// RAW(n) где n > 255 → VARBINARY(n) до 65535, свыше LONGBLOB
	result = result.replace(/RAW\s*\(\s*(\d+)\s*\)/gi, (match, nStr) => {
		const n = parseInt(nStr, 10);
		if (n <= 255) return `BINARY(${n}) /* ⚠️ Фикс. длина, дополняется нулями. Если хвостовые нули значимы — VARBINARY */`;
		if (n <= 65535) return `VARBINARY(${n})`;
		return `LONGBLOB /* ⚠️ RAW(${n}) > 65535 байт */`;
	});

	// 2. LONG RAW (устаревший) → LONGBLOB
	result = result.replace(/\bLONG\s+RAW\b/gi, "LONGBLOB /* ⚠️ Только перенос существующих данных */");

	// 3. BLOB — по фактическому размеру (дефолт → LONGBLOB с комментарием)
	result = result.replace(/\bBLOB\b/gi, "LONGBLOB /* ⚠️ Проверьте MAX(DBMS_LOB.GETLENGTH(col)): < 64КБ → BLOB, < 16МБ → MEDIUMBLOB */");

	// 4. EMPTY_BLOB() → x'' (пустой BLOB, не NULL!)
	result = result.replace(/\bEMPTY_BLOB\s*\(\s*\)/gi, "x''");

	// 5. BFILE → VARCHAR(512) + внешнее хранилище (уже в string-types, но на всякий случай)
	result = result.replace(/\bBFILE\b/gi, "VARCHAR(512) /* ⚠️ Путь + хеш SHA-256, файл во внешнем хранилище */");

	return result;
}

/**
 * Конвертация DEFAULT-значений и LOB-функций Oracle → MySQL
 *
 * ВАЖНО: вызывается ПОСЛЕ convertTypes, поэтому нужно искать
 * уже конвертированные типы (BLOB/MEDIUMBLOB/LONGBLOB, TEXT/MEDIUMTEXT/LONGTEXT)
 */
function convertDefaults(ddl) {
	let result = ddl;

	// ============================================================
	// 1. EMPTY_BLOB() / EMPTY_CLOB() в DEFAULT
	//    MySQL 8.0.13+ требует скобки для выражений в DEFAULT
	// ============================================================
	result = result.replace(/\bDEFAULT\s+EMPTY_BLOB\s*\(\s*\)/gi, "DEFAULT (x'') /* ⚠️ MySQL <8.0.13: BLOB DEFAULT не поддерживается */");
	result = result.replace(/\bDEFAULT\s+EMPTY_CLOB\s*\(\s*\)/gi, "DEFAULT ('') /* ⚠️ MySQL <8.0.13: TEXT DEFAULT не поддерживается */");

	// Вне DEFAULT — тоже заменяем (например, в INSERT)
	result = result.replace(/\bEMPTY_BLOB\s*\(\s*\)/gi, "x''");
	result = result.replace(/\bEMPTY_CLOB\s*\(\s*\)/gi, "''");

	// ============================================================
	// 2. TO_BLOB / TO_CLOB / TO_NCLOB
	// ============================================================
	result = result.replace(/\bTO_BLOB\s*\(\s*'([^']*)'\s*(?:,\s*'[^']*'\s*)?\)/gi, "UNHEX('$1')");
	result = result.replace(/\bTO_(?:NCLOB|CLOB)\s*\(\s*'([^']*)'\s*\)/gi, "'$1'");
	// TO_BLOB(col) без кавычки — конвертируем в CAST
	result = result.replace(/\bTO_BLOB\s*\(\s*(\w+)\s*\)/gi, "CAST($1 AS BINARY)");

	// ============================================================
	// 3. HEXTORAW / RAWTOHEX
	// ============================================================
	result = result.replace(/\bHEXTORAW\s*\(\s*'([^']*)'\s*\)/gi, "UNHEX('$1')");
	result = result.replace(/\bHEXTORAW\s*\(\s*(\w+)\s*\)/gi, "UNHEX($1)");
	result = result.replace(/\bRAWTOHEX\s*\(\s*(\w+)\s*\)/gi, "HEX($1)");

	// ============================================================
	// 4. BFILENAME — в MySQL нет аналога, ставим NULL
	// ============================================================
	result = result.replace(/\bBFILENAME\s*\(\s*'[^']*'\s*,\s*'[^']*'\s*\)/gi, "NULL /* ⚠️ BFILENAME не поддерживается в MySQL — перенесите логику в приложение */");

	// ============================================================
	// 5. DBMS_LOB.* функции
	// ============================================================
	// DBMS_LOB.SUBSTR(lob, amount, offset) → SUBSTRING(lob FROM offset FOR amount)
	result = result.replace(/\bDBMS_LOB\s*\.\s*SUBSTR\s*\(\s*([^,]+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/gi, "SUBSTRING($1 FROM $3 FOR $2)");
	// DBMS_LOB.SUBSTR(lob, amount) → LEFT(lob, amount)
	result = result.replace(/\bDBMS_LOB\s*\.\s*SUBSTR\s*\(\s*([^,]+)\s*,\s*(\d+)\s*\)/gi, "LEFT($1, $2)");
	// DBMS_LOB.GETLENGTH(lob) → LENGTH(lob)
	result = result.replace(/\bDBMS_LOB\s*\.\s*GETLENGTH\s*\(/gi, "LENGTH(");
	// DBMS_LOB.INSTR(lob, pattern) → LOCATE(pattern, lob)
	result = result.replace(/\bDBMS_LOB\s*\.\s*INSTR\s*\(\s*([^,]+)\s*,\s*([^,)]+)\s*\)/gi, "LOCATE($2, $1)");
	// DBMS_LOB.WRITE / APPEND / FREETEMPORARY — не конвертируются
	result = result.replace(/\bDBMS_LOB\s*\.\s*(WRITE|APPEND|FREETEMPORARY|CREATETEMPORARY)\b/gi, "$1 /* ⚠️ DBMS_LOB.$1 не имеет аналога в MySQL — перенесите в приложение */");

	// ============================================================
	// 6. UTL_RAW.* функции
	// ============================================================
	result = result.replace(/\bUTL_RAW\s*\.\s*CAST_TO_VARCHAR2\s*\(\s*([^)]+)\)/gi, "CONVERT($1 USING utf8mb4)");
	result = result.replace(/\bUTL_RAW\s*\.\s*CAST_TO_RAW\s*\(\s*([^)]+)\)/gi, "CONVERT($1 USING binary)");
	result = result.replace(/\bUTL_RAW\s*\.\s*CONCAT\s*\(\s*([^)]+)\)/gi, "CONCAT($1)");

	// ============================================================
	// 7. Защита: BLOB/TEXT колонки с DEFAULT в MySQL <8.0.13
	//    Добавляем предупреждение, если тип BLOB/TEXT и есть DEFAULT
	// ============================================================
	result = result.replace(/\b((?:TINYBLOB|BLOB|MEDIUMBLOB|LONGBLOB|TEXT|MEDIUMTEXT|LONGTEXT|JSON)\b[^,)]*?)\s+DEFAULT\s+(\([^)]*\)|x'[^']*'|'[^']*')/gi, (match, typePart, defaultPart) => {
		// Если DEFAULT уже в скобках — это синтаксис MySQL 8.0.13+, оставляем как есть
		if (defaultPart.startsWith("(")) {
			return `${typePart} DEFAULT ${defaultPart} /* ⚠️ требует MySQL 8.0.13+ */`;
		}
		// Иначе оборачиваем в скобки
		return `${typePart} DEFAULT (${defaultPart}) /* ⚠️ требует MySQL 8.0.13+ */`;
	});

	return result;
}

/**
 * Добавление предупреждений о max_allowed_packet
 */
function addWarnings(ddl) {
	let result = ddl;

	// Если есть LONGBLOB — добавляем комментарий про max_allowed_packet
	if (result.match(/\bLONGBLOB\b/i)) {
		result = result.replace(
			/(\)\s*ENGINE\s*=\s*InnoDB[^;]*;)/i,
			"\n-- ⚠️ Для LONGBLOB проверьте max_allowed_packet в MySQL (по умолчанию 4-64 МБ)\n-- SET GLOBAL max_allowed_packet = 1073741824;\n$1",
		);
	}

	return result;
}

module.exports = {
	getBlobTypeBySize,
	convertTypes,
	convertDefaults,
	addWarnings,
};
