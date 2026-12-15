/**
 * Конвертер специальных типов Oracle → MySQL
 * На основе таблицы миграции специальных типов
 */

/**
 * Основные преобразования специальных типов
 */
function convertTypes(ddl) {
	let result = ddl;

	// 1. JSON (21c+) → JSON (прямая пара)
	// JSON (12c-20c, CLOB + CHECK (IS JSON)) → JSON
	// JSON с дубликатами/lax → LONGTEXT (уже в string-types как CLOB)
	result = result.replace(/\bJSON\b/gi, "JSON /* ⚠️ Проверьте: SELECT col FROM t WHERE col IS JSON (STRICT) */");

	// 2. XMLTYPE без XMLSCHEMA → LONGTEXT
	result = result.replace(/\bXMLTYPE\b/gi, "LONGTEXT /* ⚠️ EXTRACT/XMLQUERY/XMLTABLE не переносятся — парсинг в приложении */");

	// 3. ROWID → CHAR(18) архивный, не ключ
	// ⚠️ Нестабилен: меняется при MOVE, EXPDP/IMPDP, partition exchange
	result = result.replace(/\bROWID\b/gi, "CHAR(18) /* ⚠️ Архивный столбец, не PK/FK. Нестабилен: MOVE, EXPDP/IMPDP */");

	// 4. UROWID → VARCHAR(4000) архивный
	result = result.replace(/\bUROWID\b/gi, "VARCHAR(4000) /* ⚠️ Архивный столбец, не стабилен, не индексировать как ключ */");

	// 5. OBJECT TYPE с фикс. атрибутами → таблица с FK (1:1)
	// Это сложное преобразование — обычно требует ручного вмешательства
	result = result.replace(/\bOBJECT\s+TYPE\b/gi, "/* ⚠️ OBJECT TYPE: атрибуты → столбцы, REF → FK на PK. Методы MAP/ORDER/MEMBER → Node.js классы */");

	// 6. VARRAY(n) → JSON + CHECK (JSON_LENGTH(col) <= n)
	result = result.replace(/VARRAY\s*\(\s*(\d+)\s*\)/gi, (match, n) => `JSON /* ⚠️ VARRAY(${n}): добавьте CHECK (JSON_LENGTH(col) <= ${n}) */`);

	// 7. NESTED TABLE → JSON массив скаляров или таблица с FK
	result = result.replace(/\bNESTED\s+TABLE\b/gi, "/* ⚠️ NESTED TABLE: скаляры → JSON массив, объекты → отдельная таблица с FK */");

	// 8. REF → VARCHAR(4000) + FK на PK
	// ⚠️ REF — по OID (16 байт → 24 символа base64), не по PK
	result = result.replace(/\bREF\b/gi, "VARCHAR(4000) /* ⚠️ REF по OID, не по PK. Сначала соответствие OID→PK, потом FK */");

	// 9. ANYDATA / ANYTYPE → JSON + столбец type VARCHAR(64)
	result = result.replace(/\bANYDATA\b/gi, "JSON /* ⚠️ + столбец type VARCHAR(64) для типа значения */");
	result = result.replace(/\bANYTYPE\b/gi, "VARCHAR(64) /* тип значения для ANYDATA */");

	// 10. SDO_GEOMETRY → GEOMETRY (MySQL 8.0+)
	// ⚠️ Функции разные: SDO_WITHIN_DISTANCE → ST_Distance, SDO_RELATE → ST_Intersects
	result = result.replace(/\bSDO_GEOMETRY\b/gi, "GEOMETRY /* ⚠️ MySQL 8.0+. Функции: SDO_WITHIN_DISTANCE → ST_Distance, SDO_RELATE → ST_Intersects */");

	// 11. BOOLEAN (Oracle 23c+) → TINYINT(1) + CHECK (col IN (0,1))
	result = result.replace(/\bBOOLEAN\b/gi, "TINYINT(1) /* ⚠️ В MySQL нет нативного BOOLEAN. BOOL/BOOLEAN — алиасы TINYINT(1) */");

	return result;
}

/**
 * Конвертация CHECK ограничений для специальных типов
 */
function convertConstraints(ddl) {
	let result = ddl;

	// VARRAY(n) → добавляем CHECK (JSON_LENGTH(col) <= n)
	// Это уже сделано в convertTypes через комментарий, но можно добавить реальный CHECK
	// если есть контекст столбца

	// BOOLEAN → CHECK (col IN (0,1))
	// Добавляем после TINYINT(1)
	result = result.replace(/(TINYINT\(1\)\s*(?:NOT\s+NULL\s*)?(?:DEFAULT\s+\d+)?)/gi, "$1 CHECK ($1 IN (0,1)) /* ⚠️ BOOLEAN эмуляция */");

	// Исправляем дублирование CHECK (если уже был)
	result = result.replace(/CHECK\s*\([^)]*IN\s*\(0,1\)\)\s*CHECK\s*\([^)]*IN\s*\(0,1\)\)/gi, "CHECK ($1 IN (0,1))");

	return result;
}

/**
 * Конвертация функций для специальных типов
 */
function convertFunctions(ddl) {
	let result = ddl;

	// JSON функции Oracle → MySQL
	// JSON_VALUE(col, '$.key') → col->>'$.key'
	result = result.replace(/JSON_VALUE\s*\(\s*(\w+)\s*,\s*'([^']+)'\s*\)/gi, "$1->>'$2'");

	// JSON_QUERY(col, '$.key') → col->'$.key'
	result = result.replace(/JSON_QUERY\s*\(\s*(\w+)\s*,\s*'([^']+)'\s*\)/gi, "$1->'$2'");

	// JSON_EXISTS(col, '$.key') → JSON_CONTAINS_PATH(col, 'one', '$.key')
	result = result.replace(/JSON_EXISTS\s*\(\s*(\w+)\s*,\s*'([^']+)'\s*\)/gi, "JSON_CONTAINS_PATH($1, 'one', '$2')");

	// XML функции — не переносятся, добавляем комментарий
	result = result.replace(/EXTRACT\s*\([^)]+\)/gi, "/* ⚠️ EXTRACT не переносится — парсинг в приложении */ NULL");
	result = result.replace(/XMLQUERY\s*\([^)]+\)/gi, "/* ⚠️ XMLQUERY не переносится — парсинг в приложении */ NULL");
	result = result.replace(/XMLTABLE\s*\([^)]+\)/gi, "/* ⚠️ XMLTABLE не переносится — парсинг в приложении */ NULL");

	// SDO функции → ST функции
	result = result.replace(/SDO_WITHIN_DISTANCE/gi, "ST_Distance");
	result = result.replace(/SDO_RELATE/gi, "ST_Intersects");
	result = result.replace(/SDO_GEOM\.SDO_AREA/gi, "ST_Area");
	result = result.replace(/SDO_GEOM\.SDO_LENGTH/gi, "ST_Length");

	return result;
}

module.exports = {
	convertTypes,
	convertConstraints,
	convertFunctions,
};
