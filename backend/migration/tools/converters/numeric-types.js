/**
 * Конвертер числовых типов Oracle → MySQL
 * На основе таблицы миграции числовых типов
 */

/**
 * Выбор MySQL типа для NUMBER(p) по точности
 */
function convertNumberPrecision(precision) {
	if (precision <= 2) return "TINYINT"; // -128...127 (покрывает NUMBER(1), NUMBER(2))
	if (precision <= 4) return "SMALLINT"; // -32768...32767 (NUMBER(3), NUMBER(4))
	if (precision <= 9) return "INT"; // до 2.1 млрд (NUMBER(5)...NUMBER(9))
	if (precision <= 18) return "BIGINT"; // до 9.2×10¹⁸ (NUMBER(10)...NUMBER(18))
	return `DECIMAL(${precision},0)`; // NUMBER(19)...NUMBER(38)
}

/**
 * Конвертация NUMBER(p,s) → MySQL тип
 */
function convertNumberType(precision, scale) {
	// Дробная часть → DECIMAL
	if (scale !== null && scale !== undefined && scale > 0) {
		return `DECIMAL(${precision},${scale})`;
	}

	// Отрицательный масштаб — MySQL не поддерживает
	if (scale !== null && scale !== undefined && scale < 0) {
		return `DECIMAL(${precision},0) /* ⚠️ Oracle NUMBER(${precision},${scale}) округлял до сотен — реализовать в приложении */`;
	}

	// Целые числа — по точности
	if (precision === null || precision === undefined) {
		return "DECIMAL(38,0) /* NUMBER без параметров */";
	}

	return convertNumberPrecision(precision);
}

/**
 * Конвертация FLOAT(n) — n это биты двоичной точности
 */
function convertFloatType(precision) {
	if (precision <= 24) return "FLOAT"; // ~7 десятичных знаков
	if (precision <= 53) return "DOUBLE"; // ~15 десятичных знаков
	return "DECIMAL(65,30)"; // выше IEEE-754 double
}

/**
 * Основные преобразования числовых типов
 */
function convertTypes(ddl) {
	let result = ddl;

	// 1. NUMBER(p,s) — ПЕРВЫМ
	result = result.replace(/NUMBER\s*\(\s*(\d+)\s*(?:,\s*(-?\d+))?\s*\)/gi, (match, precision, scale) => {
		const p = parseInt(precision, 10);
		const s = scale !== undefined ? parseInt(scale, 10) : 0;
		return convertNumberType(p, s);
	});

	// 2. FLOAT(n) и FLOAT без параметров — ОДНИМ regex!
	result = result.replace(/\bFLOAT\b(\s*\(\s*(\d+)\s*\))?/gi, (match, hasParams, n) => {
		if (hasParams) {
			// FLOAT(n) — биты двоичной точности
			return convertFloatType(parseInt(n, 10));
		}
		// FLOAT без параметров
		return "DECIMAL(38,10)";
	});

	// 3. NUMBER(p,s) и NUMBER без параметров — ОДНИМ regex!
	result = result.replace(/\bNUMBER\b(\s*\(\s*(\d+)\s*(?:,\s*(-?\d+))?\s*\))?/gi, (match, hasParams, precision, scale) => {
		if (hasParams) {
			const p = parseInt(precision, 10);
			const s = scale !== undefined ? parseInt(scale, 10) : 0;
			return convertNumberType(p, s);
		}
		// NUMBER без параметров → BIGINT (для FK на IDENTITY-колонки)
		return "BIGINT"; // ✅ ИЗМЕНЕНО
	});

	// 4. BINARY_FLOAT → FLOAT
	result = result.replace(/\bBINARY_FLOAT\b/gi, "FLOAT");

	// 5. BINARY_DOUBLE → DOUBLE
	result = result.replace(/\bBINARY_DOUBLE\b/gi, "DOUBLE");

	// 6. REAL → DOUBLE
	result = result.replace(/\bREAL\b/gi, "DOUBLE");

	// 7. DOUBLE PRECISION → DOUBLE
	result = result.replace(/\bDOUBLE\s+PRECISION\b/gi, "DOUBLE");

	// 8. SMALLINT (Oracle) → DECIMAL(38)
	result = result.replace(/\bSMALLINT\b/gi, "DECIMAL(38,0) /* ⚠️ Oracle SMALLINT = NUMBER(38), не 16-битное */");

	// 9. INTEGER → DECIMAL(38)
	result = result.replace(/\bINTEGER\b/gi, "DECIMAL(38,0) /* ⚠️ Oracle INTEGER = NUMBER(38), не 32-битное */");

	// 10. NUMERIC(p,s), DEC(p,s)
	result = result.replace(/NUMERIC\s*\(\s*(\d+)\s*(?:,\s*(\d+))?\s*\)/gi, (match, p, s) => `DECIMAL(${p},${s || 0})`);
	result = result.replace(/DEC\s*\(\s*(\d+)\s*(?:,\s*(\d+))?\s*\)/gi, (match, p, s) => `DECIMAL(${p},${s || 0})`);

	// 11. PLS_INTEGER / BINARY_INTEGER / SIMPLE_INTEGER → INT
	result = result.replace(/\bPLS_INTEGER\b/gi, "INT");
	result = result.replace(/\bBINARY_INTEGER\b/gi, "INT");
	result = result.replace(/\bSIMPLE_INTEGER\b/gi, "INT");

	return result;
}
/**
 * Конвертация IDENTITY и SEQUENCE → AUTO_INCREMENT
 */
function convertIdentity(ddl) {
	let result = ddl;

	// NUMBER GENERATED ALWAYS AS IDENTITY → BIGINT AUTO_INCREMENT
	result = result.replace(/DECIMAL\(38,0\)\s+GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY[^,]*/gi, "BIGINT NOT NULL AUTO_INCREMENT");

	// Если NUMBER(p) был конвертирован в INT/BIGINT/SMALLINT/TINYINT + IDENTITY
	result = result.replace(/((?:TINYINT|SMALLINT|INT|BIGINT|DECIMAL\([^)]+\))\s+GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY[^,]*)/gi, (match) => {
		if (match.match(/DECIMAL/)) {
			return "BIGINT NOT NULL AUTO_INCREMENT";
		}
		return match.replace(/GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY[^,]*/gi, "NOT NULL AUTO_INCREMENT");
	});

	// Параметры SEQUENCE уже удаляются в removeOraclePhysicalParams,
	// но на всякий случай (с \s* вместо \s+ для начала строки):
	result = result.replace(/\s*INCREMENT\s+BY\s+\d+/gi, "");
	result = result.replace(/\s*START\s+WITH\s+\d+/gi, "");
	result = result.replace(/\s*MINVALUE\s+\d+/gi, "");
	result = result.replace(/\s*MAXVALUE\s+\d+/gi, "");
	result = result.replace(/\s*NOCYCLE\s*/gi, "");
	result = result.replace(/\s*NOORDER\s*/gi, "");
	result = result.replace(/\s*CACHE\s+\d+/gi, "");
	result = result.replace(/\s*NOCACHE\s*/gi, "");

	return result;
}

/**
 * Конвертация ROWID / UROWID (псевдо-числовые идентификаторы)
 */
function convertRowid(ddl) {
	let result = ddl;
	result = result.replace(/\bROWID\b/gi, "CHAR(18) /* ⚠️ Не число! 10 байт → base64 = 18 символов. Не использовать как PK/FK */");
	result = result.replace(/\bUROWID\b/gi, "VARCHAR(4000) /* ⚠️ Не число! До 4000 байт. Не стабилен */");
	return result;
}

module.exports = {
	convertNumberType,
	convertNumberPrecision,
	convertFloatType,
	convertTypes,
	convertIdentity,
	convertRowid,
};
