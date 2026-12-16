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

	// Отрицательный масштаб — MySQL не поддерживает (Oracle округляет до десятков/сотен)
	if (scale !== null && scale !== undefined && scale < 0) {
		return `DECIMAL(${precision},0) /* ⚠️ Oracle NUMBER(${precision},${scale}) округлял до разрядов. Требуется проверка логики в приложении */`;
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

	// 1. NUMBER, NUMBER(p), NUMBER(p,s) — ОДНИМ универсальным regex!
	// \bNUMBER\b - граница слова
	// \s* - возможные пробелы перед скобкой
	// (?:\(\s*(\d+)\s*(?:,\s*(-?\d+))?\s*\))? - опциональная группа с параметрами (точность и масштаб)
	result = result.replace(/\bNUMBER\b\s*(?:\(\s*(\d+)\s*(?:,\s*(-?\d+))?\s*\))?/gi, (match, precision, scale) => {
		if (precision === undefined) {
			// NUMBER без параметров.
			// Примечание: Oracle NUMBER без параметров хранит до 38 цифр.
			// BIGINT хранит до 19. Если у вас там ID, BIGINT ок. Если деньги/большие числа, лучше DECIMAL(38,0).
			return "BIGINT /* ⚠️ Oracle NUMBER без параметров может хранить до 38 цифр. Убедитесь, что BIGINT (до 19 цифр) достаточно */";
		}
		const p = parseInt(precision, 10);
		const s = scale !== undefined ? parseInt(scale, 10) : 0;
		return convertNumberType(p, s);
	});

	// 2. FLOAT(n) и FLOAT без параметров
	result = result.replace(/\bFLOAT\b\s*(?:\(\s*(\d+)\s*\))?/gi, (match, n) => {
		if (n !== undefined) {
			// FLOAT(n) — биты двоичной точности
			return convertFloatType(parseInt(n, 10));
		}
		// FLOAT без параметров в Oracle эквивалентен FLOAT(126), что в MySQL является DOUBLE
		return "DOUBLE";
	});

	// 3. BINARY_FLOAT → FLOAT
	result = result.replace(/\bBINARY_FLOAT\b/gi, "FLOAT");

	// 4. BINARY_DOUBLE → DOUBLE
	result = result.replace(/\bBINARY_DOUBLE\b/gi, "DOUBLE");

	// 5. REAL → DOUBLE
	result = result.replace(/\bREAL\b/gi, "DOUBLE");

	// 6. DOUBLE PRECISION → DOUBLE
	result = result.replace(/\bDOUBLE\s+PRECISION\b/gi, "DOUBLE");

	// 7. SMALLINT / INTEGER в Oracle — это на самом деле NUMBER(38)
	// Оставляем предупреждение, так как в MySQL это 16 и 32 бита соответственно
	result = result.replace(/\bSMALLINT\b/gi, "DECIMAL(38,0) /* ⚠️ Oracle SMALLINT = NUMBER(38), а не 16-битное */");
	result = result.replace(/\bINTEGER\b/gi, "DECIMAL(38,0) /* ⚠️ Oracle INTEGER = NUMBER(38), а не 32-битное */");

	// 8. NUMERIC(p,s), DEC(p,s) и их варианты без параметров
	result = result.replace(/\b(?:NUMERIC|DEC)\b\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+))?\s*\))?/gi, (match, p, s) => {
		if (p !== undefined) {
			return `DECIMAL(${p},${s !== undefined ? s : 0})`;
		}
		return "DECIMAL(38,0) /* NUMERIC/DEC без параметров */";
	});

	// 9. PLS_INTEGER / BINARY_INTEGER / SIMPLE_INTEGER → INT
	result = result.replace(/\b(?:PLS_INTEGER|BINARY_INTEGER|SIMPLE_INTEGER)\b/gi, "INT");

	return result;
}

/**
 * Конвертация IDENTITY и SEQUENCE → AUTO_INCREMENT
 */
function convertIdentity(ddl) {
	let result = ddl;

	// Учитываем возможный комментарий /* ... */ между типом данных и GENERATED
	// \s*(?:\/\*[\s\S]*?\*\/)?\s* позволяет иметь пробелы, комментарий и снова пробелы
	result = result.replace(/((?:DECIMAL\([^)]+\)|TINYINT|SMALLINT|INT|BIGINT)\s*(?:\/\*[\s\S]*?\*\/)?\s*)GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY/gi, (match, typePart) => {
		// Если тип был заменён на DECIMAL (из-за большой точности), для AUTO_INCREMENT нужен BIGINT
		if (typePart.includes("DECIMAL")) {
			return "BIGINT NOT NULL AUTO_INCREMENT";
		}
		// Очищаем имя типа от комментариев для аккуратного результата
		const cleanType = typePart.replace(/\/\*[\s\S]*?\*\//g, "").trim();
		return `${cleanType} NOT NULL AUTO_INCREMENT`;
	});

	// Очистка параметров SEQUENCE (если они вдруг остались)
	result = result.replace(/\s+(?:INCREMENT\s+BY|START\s+WITH|MINVALUE|MAXVALUE|CACHE|NOCACHE)\s+\d*/gi, "");
	result = result.replace(/\s+(?:NOCYCLE|NOORDER)\s*/gi, "");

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
