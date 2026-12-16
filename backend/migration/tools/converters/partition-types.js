/**
 * Конвертер PARTITION BY Oracle → MySQL
 */

/**
 * Извлекает имя колонки из выражения партиционирования.
 * Возвращает объект { original, upper } для сохранения регистра.
 */
function extractPartitionColumn(block) {
	const match = block.match(/PARTITION\s+BY\s+(?:RANGE|LIST|HASH|KEY)\s*(?:COLUMNS)?\s*\(\s*(?:[A-Z]+\s*\(\s*)?([A-Za-z_]\w*)/i);
	if (!match) return null;
	return {
		original: match[1], // оригинальный регистр из DDL
		upper: match[1].toUpperCase(), // для сравнения
	};
}

/**
 * Автоматически добавляет колонку партиционирования в PRIMARY KEY,
 * если её там нет. Сохраняет оригинальный регистр колонки.
 */
function ensurePartitionKeyInPK(ddl) {
	let result = ddl;

	// Находим все CREATE TABLE блоки
	const tableRegex = /CREATE\s+TABLE\s+\w+\s*\([^;]+?\)\s*(?:PARTITION\s+BY\b[^;]+)?;/gi;
	let tableMatch;

	while ((tableMatch = tableRegex.exec(ddl)) !== null) {
		const tableDDL = tableMatch[0];
		const partitionIdx = tableDDL.search(/\bPARTITION\s+BY\b/i);

		if (partitionIdx === -1) continue;

		const partitionBlock = tableDDL.slice(partitionIdx);
		const partCol = extractPartitionColumn(partitionBlock);

		if (!partCol) {
			console.warn(`⚠️ Не удалось определить колонку партиционирования в: ${tableDDL.slice(0, 100)}...`);
			continue;
		}

		// Ищем PRIMARY KEY
		const pkMatch = tableDDL.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);

		if (!pkMatch) {
			console.warn(`⚠️ PRIMARY KEY не найден в таблице с PARTITION BY (${partCol.original}). MySQL требует PK для партиционирования!`);
			continue;
		}

		const pkCols = pkMatch[1].split(",").map((c) => c.trim());
		const pkColsUpper = pkCols.map((c) => c.toUpperCase());

		// Если колонка уже есть в PK (регистронезависимое сравнение) — пропускаем
		if (pkColsUpper.includes(partCol.upper)) continue;

		// Добавляем колонку в оригинальном регистре
		const newPKCols = [...pkCols, partCol.original].join(", ");
		const newPK = `PRIMARY KEY (${newPKCols})`;

		const updatedTable = tableDDL.replace(/PRIMARY\s+KEY\s*\([^)]+\)/i, newPK);

		result = result.replace(tableDDL, updatedTable);
		console.log(`✅ Добавлена колонка ${partCol.original} в PRIMARY KEY: ${newPK}`);
	}

	return result;
}

/**
 * Основная конвертация партиционирования
 */
function convertPartitioning(ddl) {
	let result = ddl;

	// 1. TO_DATE / TO_TIMESTAMP → строковый литерал
	result = result.replace(/TO_DATE\s*\(\s*'([^']*)'\s*,\s*'YYYY-MM-DD(?:\s+HH24:MI:SS)?'\s*\)/gi, "'$1'");
	result = result.replace(/TO_(?:DATE|TIMESTAMP)\s*\(\s*'([^']*)'\s*,\s*'[^']*'\s*\)/gi, (m, d) => {
		console.warn(`⚠️ TO_DATE с нестандартным форматом: ${m} — проверьте дату "${d}"`);
		return `'${d}'`;
	});

	// 2. INTERVAL — удаляем
	result = result.replace(/\bINTERVAL\s*\(\s*(?:NUMTO[YD]MINTERVAL|NUMTODSINTERVAL)\s*\([^)]*\)\s*\)/gi, (m) => {
		console.warn("⚠️ Oracle INTERVAL-партиционирование удалено: в MySQL создавайте партиции вручную или через EVENT.");
		return "";
	});
	result = result.replace(/\bINTERVAL\s*\(\s*\d+\s+(?:MONTH|DAY|YEAR|TO\s+SECOND)\s*\)/gi, (m) => {
		console.warn(`⚠️ ${m} удалено — MySQL не поддерживает auto-partitioning.`);
		return "";
	});

	// 3. TABLESPACE + LOCAL/GLOBAL
	result = result.replace(/\s+TABLESPACE\s+\w+/gi, "");
	result = result.replace(/\s+(?:LOCAL|GLOBAL)(?:\s+INDEX)?\b/gi, "");

	// 4. RANGE (col) → RANGE COLUMNS (col) — ТОЛЬКО для чистых колонок, не функций!
	// Регулярка ищет RANGE (имя_колонки) без функций внутри скобок
	result = result.replace(/\bPARTITION\s+BY\s+RANGE\s*\(\s*([A-Za-z_]\w*)\s*\)/gi, "PARTITION BY RANGE COLUMNS ($1)");

	// 5. LIST (col) со строковыми VALUES → LIST COLUMNS (col)
	result = result.replace(/\bPARTITION\s+BY\s+LIST\s*\(\s*([A-Za-z_]\w*)\s*\)(?=[\s\S]{0,4000}?VALUES\s+IN\s*\(\s*')/gi, "PARTITION BY LIST COLUMNS ($1)");

	// 6. ⭐ Автоматически добавляем колонку партиционирования в PK
	result = ensurePartitionKeyInPK(result);

	// 7. Вставка ENGINE перед PARTITION BY
	result = result.replace(/\)\s*(PARTITION\s+BY\b)/gi, ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci\n$1");

	return result;
}

module.exports = { convertPartitioning };
