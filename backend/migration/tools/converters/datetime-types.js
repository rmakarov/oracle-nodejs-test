/**
 * Конвертер типов даты/времени Oracle → MySQL
 * На основе таблицы миграции типов даты/времени
 */

/**
 * Основные преобразования типов даты/времени
 */
function convertTypes(ddl) {
	let result = ddl;

	// 1. DATE → DATETIME
	result = result.replace(/\bDATE\b/gi, "DATETIME /* ⚠️ Oracle DATE = дата+время, MySQL DATE = только дата */");

	// 2. TIMESTAMP(p) WITH TIME ZONE (специфичный — сначала!)
	result = result.replace(/TIMESTAMP\s*\(\s*(\d+)\s*\)\s+WITH\s+TIME\s+ZONE/gi, (match, pStr) => {
		const p = parseInt(pStr, 10);
		const precision = p > 6 ? 6 : p;
		return `DATETIME(${precision}) /* ⚠️ зона в отдельном столбце VARCHAR(6) */`;
	});

	// 3. TIMESTAMP WITH TIME ZONE (без параметров)
	result = result.replace(/\bTIMESTAMP\s+WITH\s+TIME\s+ZONE\b/gi, "DATETIME(6) /* ⚠️ зона в отдельном столбце VARCHAR(6), не MySQL TIMESTAMP (1970-2038) */");

	// 4. TIMESTAMP(p) WITH LOCAL TIME ZONE
	result = result.replace(/TIMESTAMP\s*\(\s*(\d+)\s*\)\s+WITH\s+LOCAL\s+TIME\s+ZONE/gi, (match, pStr) => {
		const p = parseInt(pStr, 10);
		const precision = p > 6 ? 6 : p;
		return `DATETIME(${precision}) /* ⚠️ зона не хранится, конвертация по сессии */`;
	});

	// 5. TIMESTAMP WITH LOCAL TIME ZONE (без параметров)
	result = result.replace(/\bTIMESTAMP\s+WITH\s+LOCAL\s+TIME\s+ZONE\b/gi, "DATETIME(6) /* ⚠️ зона не хранится, конвертация по сессии */");

	// 6. TIMESTAMP(p) — с параметром точности
	result = result.replace(/TIMESTAMP\s*\(\s*(\d+)\s*\)/gi, (match, pStr) => {
		const p = parseInt(pStr, 10);
		if (p > 6) {
			return `DATETIME(6) /* ⚠️ TIMESTAMP(${p}): 7-${p} знак отбрасывается. Если значим — DECIMAL(20,9) */`;
		}
		return `DATETIME(${p})`;
	});

	// 7. TIMESTAMP без параметров (самое общее — в конце!)
	result = result.replace(/\bTIMESTAMP\b/gi, "DATETIME(6) /* ⚠️ Oracle TIMESTAMP = TIMESTAMP(6) = микросекунды */");

	// 8. INTERVAL YEAR TO MONTH
	result = result.replace(/\bINTERVAL\s+YEAR\s+TO\s+MONTH\b/gi, "INT /* ⚠️ месяцы. Если нужна структура 'годы+месяцы' — VARCHAR(14) 'P2Y3M' */");

	// 9. INTERVAL DAY(p) TO SECOND(s)
	result = result.replace(/INTERVAL\s+DAY\s*\(\s*\d+\s*\)\s+TO\s+SECOND\s*\(\s*(\d+)\s*\)/gi, (match, sStr) => {
		const s = parseInt(sStr, 10);
		if (s > 6) {
			return "DECIMAL(30,9) /* ⚠️ наносекунды, s > 6 */";
		}
		return "BIGINT /* ⚠️ микросекунды. Не TIME (лимит ~35 дней) */";
	});

	// 10. INTERVAL DAY TO SECOND (без параметров)
	result = result.replace(/\bINTERVAL\s+DAY\s+TO\s+SECOND\b/gi, "BIGINT /* ⚠️ микросекунды. Не TIME (лимит ~35 дней, INTERVAL до 999999 дней) */");

	return result;
}

/**
 * Конвертация функций даты/времени
 */
function convertFunctions(ddl) {
	let result = ddl;

	// SYSDATE → CURRENT_TIMESTAMP (в DEFAULT) или NOW() (в WHERE)
	// В DEFAULT контексте
	result = result.replace(/DEFAULT\s+SYSDATE/gi, "DEFAULT CURRENT_TIMESTAMP");
	result = result.replace(/DEFAULT\s+SYSTIMESTAMP/gi, "DEFAULT CURRENT_TIMESTAMP(6)");

	// SYSDATE в выражениях (WHERE, SET) → NOW()
	// ⚠️ Разница: Oracle SYSDATE = время выполнения (нестабильно), MySQL NOW() = время начала запроса (стабильно)
	result = result.replace(/\bSYSDATE\b/gi, "NOW() /* ⚠️ Oracle SYSDATE нестабильна в запросе, MySQL NOW() стабильна */");
	result = result.replace(/\bSYSTIMESTAMP\b/gi, "NOW(6) /* ⚠️ + зона сессии */");

	// CURRENT_DATE → CURRENT_DATE (работает с DATE-колонкой)
	// CURDATE() возвращает DATE, не DATETIME — время теряется
	result = result.replace(/DEFAULT\s+CURRENT_DATE/gi, "DEFAULT CURRENT_DATE");
	result = result.replace(/\bCURRENT_DATE\b(?!\s*\()/gi, "CURRENT_DATE /* ⚠️ возвращает DATE, не DATETIME */");

	// CURRENT_TIMESTAMP → CURRENT_TIMESTAMP
	// В MySQL CURRENT_TIMESTAMP = NOW() без дробной части, CURRENT_TIMESTAMP(6) = NOW(6)
	result = result.replace(/CURRENT_TIMESTAMP\s*\(\s*(\d+)\s*\)/gi, "CURRENT_TIMESTAMP($1)");
	// CURRENT_TIMESTAMP без параметров → CURRENT_TIMESTAMP (оставляем)

	return result;
}

/**
 * Добавление предупреждений о time_zone
 */
function addWarnings(ddl) {
	let result = ddl;

	// Если есть DATETIME с упоминанием зоны — добавляем комментарий
	if (result.match(/зона|TIME\s+ZONE/i)) {
		result = result.replace(
			/(\)\s*ENGINE\s*=\s*InnoDB[^;]*;)/i,
			"\n-- ⚠️ Для TIMESTAMP WITH TIME ZONE установите time_zone = '+00:00' в MySQL\n-- SET GLOBAL time_zone = '+00:00';\n-- SET SESSION time_zone = '+00:00';\n$1",
		);
	}

	return result;
}

module.exports = {
	convertTypes,
	convertFunctions,
	addWarnings,
};
