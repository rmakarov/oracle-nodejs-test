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
 * Конвертация DEFAULT значений для бинарных типов
 */
function convertDefaults(ddl) {
	let result = ddl;

	// DEFAULT EMPTY_BLOB() → DEFAULT (x'') — скобки обязательны в MySQL 8.0.13+
	result = result.replace(/DEFAULT\s+EMPTY_BLOB\s*\(\s*\)/gi, "DEFAULT (x'') /* ⚠️ Скобки обязательны, иначе ошибка 1101 */");

	// DEFAULT для BINARY(n) — нужно указывать полную длину нулей
	// Это сложно автоматизировать, добавляем комментарий
	result = result.replace(/(BINARY\(\d+\)\s+DEFAULT\s+)x'[^']*'/gi, "$1x'' /* ⚠️ Укажите полную длину нулей: x'0000...00' */");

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
