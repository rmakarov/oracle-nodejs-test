/**
 * Конвертер бинарных типов Oracle → MySQL
 */

function getBlobTypeBySize(sizeBytes) {
	if (sizeBytes <= 65535) return "BLOB";
	if (sizeBytes <= 16777215) return "MEDIUMBLOB";
	return "LONGBLOB";
}

function convertTypes(ddl) {
	let result = ddl;

	// 1. RAW(n) → BINARY/VARBINARY/LONGBLOB
	result = result.replace(/RAW\s*\(\s*(\d+)\s*\)/gi, (match, nStr) => {
		const n = parseInt(nStr, 10);
		if (n <= 255) return `BINARY(${n}) /* ⚠️ Фикс. длина, дополняется нулями */`;
		if (n <= 65535) return `VARBINARY(${n})`;
		return `LONGBLOB /* ⚠️ RAW(${n}) > 65535 байт */`;
	});

	// 2. LONG RAW → LONGBLOB
	result = result.replace(/\bLONG\s+RAW\b/gi, "LONGBLOB /* ⚠️ Только перенос существующих данных */");

	// 3. BLOB → LONGBLOB
	result = result.replace(/\bBLOB\b/gi, "LONGBLOB /* ⚠️ Проверьте MAX(DBMS_LOB.GETLENGTH(col)) */");

	// ❌ УДАЛЕНО: EMPTY_BLOB() → x'' (перенесено в convertDefaults)

	// 4. BFILE → VARCHAR(512)
	result = result.replace(/\bBFILE\b/gi, "VARCHAR(512) /* ⚠️ Путь + хеш SHA-256 */");

	return result;
}

function convertDefaults(ddl) {
	let result = ddl;
	// ✅ ТОЛЬКО DEFAULT-значения для бинарных типов

	// 1. EMPTY_BLOB() / EMPTY_CLOB() в DEFAULT
	result = result.replace(/\bDEFAULT\s+EMPTY_BLOB\s*\(\s*\)/gi, "DEFAULT (x'') /* ⚠️ MySQL <8.0.13 */");
	result = result.replace(/\bDEFAULT\s+EMPTY_CLOB\s*\(\s*\)/gi, "DEFAULT ('') /* ⚠️ MySQL <8.0.13 */");

	// 2. Защита: BLOB/TEXT колонки с DEFAULT в MySQL <8.0.13
	result = result.replace(/\b((?:TINYBLOB|BLOB|MEDIUMBLOB|LONGBLOB|TEXT|MEDIUMTEXT|LONGTEXT|JSON)\b[^,)]*?)\s+DEFAULT\s+(\([^)]*\)|x'[^']*'|'[^']*')/gi, (match, typePart, defaultPart) => {
		if (defaultPart.startsWith("(")) {
			return `${typePart} DEFAULT ${defaultPart} /* ⚠️ требует MySQL 8.0.13+ */`;
		}
		return `${typePart} DEFAULT (${defaultPart}) /* ⚠️ требует MySQL 8.0.13+ */`;
	});

	return result;
}

function addWarnings(ddl) {
	let result = ddl;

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
