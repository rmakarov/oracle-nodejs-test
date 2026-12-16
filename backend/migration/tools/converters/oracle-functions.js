/**
 * Единый конвертер Oracle-функций → MySQL
 *
 * Структура: каждая категория — отдельная функция, вызывается из convertAll().
 * Каждая функция идемпотентна (можно вызывать несколько раз).
 */

// ============================================================
// Утилита: находит индекс закрывающей скобки, балансируя вложенность
// ============================================================
function findClosingParen(str, openIdx) {
	let depth = 0;
	for (let i = openIdx; i < str.length; i++) {
		if (str[i] === "(") depth++;
		else if (str[i] === ")") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

// ============================================================
// Утилита: разбивка аргументов функции с учётом вложенных скобок и кавычек
// ============================================================
function splitArgs(argsStr) {
	const parts = [];
	let current = "";
	let depth = 0;
	let inQuote = null;

	for (let i = 0; i < argsStr.length; i++) {
		const ch = argsStr[i];

		if (inQuote) {
			current += ch;
			if (ch === inQuote && argsStr[i - 1] !== "\\") {
				if (argsStr[i + 1] === inQuote) {
					current += argsStr[++i];
				} else {
					inQuote = null;
				}
			}
			continue;
		}

		if (ch === "'" || ch === '"') {
			inQuote = ch;
			current += ch;
		} else if (ch === "(") {
			depth++;
			current += ch;
		} else if (ch === ")") {
			depth--;
			current += ch;
		} else if (ch === "," && depth === 0) {
			parts.push(current);
			current = "";
		} else {
			current += ch;
		}
	}
	if (current.trim() !== "") parts.push(current);
	return parts;
}

// ============================================================
// 1. NULL-обработка: NVL, NVL2, DECODE
// ============================================================
function convertNullHandling(ddl) {
	let result = ddl;

	// NVL(a, b) → COALESCE(a, b)
	result = result.replace(/\bNVL\s*\(/gi, "COALESCE(");

	// NVL2(expr, not_null_val, null_val) → IF(expr IS NOT NULL, not_null_val, null_val)
	result = result.replace(/\bNVL2\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi, "IF($1 IS NOT NULL, $2, $3)");

	// DECODE(expr, search1, result1, search2, result2, ..., default)
	// → CASE expr WHEN search1 THEN result1 WHEN search2 THEN result2 ELSE default END
	// Используем findClosingParen для корректной работы с вложенными скобками
	result = result.replace(/\bDECODE\s*\(/gi, (match, offset, str) => {
		const openParen = offset + match.length - 1;
		const closeParen = findClosingParen(str, openParen);
		if (closeParen === -1) return match;

		const argsStr = str.slice(openParen + 1, closeParen);
		const parts = splitArgs(argsStr);
		if (parts.length < 3) return match;

		const expr = parts[0].trim();
		let caseStr = `CASE ${expr}`;
		let i = 1;

		while (i < parts.length) {
			if (i + 1 < parts.length) {
				caseStr += ` WHEN ${parts[i].trim()} THEN ${parts[i + 1].trim()}`;
				i += 2;
			} else {
				caseStr += ` ELSE ${parts[i].trim()}`;
				break;
			}
		}
		caseStr += " END";

		return caseStr;
	});

	return result;
}

// ============================================================
// 2. Строковые функции
// ============================================================
function convertStringFunctions(ddl) {
	let result = ddl;

	// SUBSTR(str, pos, len) → SUBSTRING(str, pos, len)
	result = result.replace(/\bSUBSTR\s*\(/gi, "SUBSTRING(");

	// INSTR(str, pattern [, start [, nth]]) → LOCATE(pattern, str [, start])
	result = result.replace(/\bINSTR\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*(?:,\s*([^,]+?)\s*(?:,\s*([^,]+?))?)?\)/gi, (match, str, pattern, start, nth) => {
		if (nth) {
			return `LOCATE(${pattern}, ${str}${start ? ", " + start : ""}) /* ⚠️ nth=${nth} не поддерживается */`;
		}
		return `LOCATE(${pattern}, ${str}${start ? ", " + start : ""})`;
	});

	// LENGTH(str) → CHAR_LENGTH(str)
	result = result.replace(/\bLENGTH\s*\(\s*([^)]+?)\s*\)/gi, "CHAR_LENGTH($1)");

	// DUMP(str) → HEX(str)
	result = result.replace(/\bDUMP\s*\(\s*([^)]+?)\s*(?:,\s*\d+\s*(?:,\s*\d+\s*(?:,\s*\d+)?)?)?\)/gi, "HEX($1) /* ⚠️ DUMP → HEX (не эквивалентно) */");

	// TRANSLATE → предупреждение
	result = result.replace(/\bTRANSLATE\s*\(/gi, "TRANSLATE /* ⚠️ нет в MySQL, используйте цепочку REPLACE() */(");

	// INITCAP → предупреждение
	result = result.replace(/\bINITCAP\s*\(/gi, "INITCAP /* ⚠️ нет в MySQL, реализовать через UDF или приложение */(");

	return result;
}

// ============================================================
// 3. Числовые функции
// ============================================================
function convertNumericFunctions(ddl) {
	let result = ddl;

	// TRUNC(date_or_number, fmt)
	result = result.replace(/\bTRUNC\s*\(\s*([^,)]+?)\s*(?:,\s*(\d+)\s*)?\)/gi, (match, expr, digits) => {
		if (/date|timestamp|sysdate/i.test(expr)) {
			return `DATE(${expr}) /* ⚠️ TRUNC по дате → DATE(), для других форматов нужна логика */`;
		}
		if (digits) {
			return `ROUND(${expr} - SIGN(${expr}) * (0.5 * POWER(10, -${digits})), ${digits}) /* TRUNC */`;
		}
		return `CAST(${expr} AS SIGNED) /* TRUNC к целому */`;
	});

	return result;
}

// ============================================================
// 4. Дата/время функции
// ============================================================
function convertDateFunctions(ddl) {
	let result = ddl;

	// Сначала обрабатываем DEFAULT SYSDATE/SYSTIMESTAMP → CURRENT_TIMESTAMP
	result = result.replace(/\bDEFAULT\s+SYSDATE\b/gi, "DEFAULT CURRENT_TIMESTAMP");
	result = result.replace(/\bDEFAULT\s+SYSTIMESTAMP\b/gi, "DEFAULT CURRENT_TIMESTAMP(6)");

	result = result.replace(/\bSYSDATE\b/gi, "NOW()");
	result = result.replace(/\bSYSTIMESTAMP\b/gi, "NOW(6)");
	result = result.replace(/\bCURRENT_DATE\b/gi, "CURDATE()");
	result = result.replace(/\bADD_MONTHS\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi, "DATE_ADD($1, INTERVAL $2 MONTH)");
	result = result.replace(/\bMONTHS_BETWEEN\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi, "TIMESTAMPDIFF(MONTH, $2, $1) /* ⚠️ MySQL возвращает целое, Oracle — дробное */");
	result = result.replace(/\bNEXT_DAY\s*\(/gi, "NEXT_DAY /* ⚠️ нет в MySQL, реализовать через CASE + DAYOFWEEK */(");

	result = result.replace(/\bEXTRACT\s*\(\s*YEAR\s+FROM\s+([^)]+?)\s*\)/gi, "YEAR($1)");
	result = result.replace(/\bEXTRACT\s*\(\s*MONTH\s+FROM\s+([^)]+?)\s*\)/gi, "MONTH($1)");
	result = result.replace(/\bEXTRACT\s*\(\s*DAY\s+FROM\s+([^)]+?)\s*\)/gi, "DAY($1)");
	result = result.replace(/\bEXTRACT\s*\(\s*HOUR\s+FROM\s+([^)]+?)\s*\)/gi, "HOUR($1)");
	result = result.replace(/\bEXTRACT\s*\(\s*MINUTE\s+FROM\s+([^)]+?)\s*\)/gi, "MINUTE($1)");
	result = result.replace(/\bEXTRACT\s*\(\s*SECOND\s+FROM\s+([^)]+?)\s*\)/gi, "SECOND($1)");

	result = result.replace(/\bTO_CHAR\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, (match, expr, fmt) => {
		const mysqlFmt = convertDateFormat(fmt);
		return `DATE_FORMAT(${expr}, '${mysqlFmt}')`;
	});

	result = result.replace(/\bTO_DATE\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, (match, expr, fmt) => {
		const mysqlFmt = convertDateFormat(fmt);
		return `STR_TO_DATE(${expr}, '${mysqlFmt}')`;
	});

	result = result.replace(/\bTZ_OFFSET\s*\(\s*'([^']+)'\s*\)/gi, "CONVERT_TZ(NOW(), 'UTC', '$1')");

	return result;
}

/**
 * Конвертация формата даты Oracle → MySQL
 */
function convertDateFormat(oracleFmt) {
	const map = {
		YYYY: "%Y",
		YY: "%y",
		MM: "%m",
		MON: "%b",
		MONTH: "%M",
		DD: "%d",
		DY: "%a",
		DAY: "%W",
		HH24: "%H",
		HH12: "%h",
		HH: "%h",
		MI: "%i",
		SS: "%s",
		AM: "%p",
		PM: "%p",
		MS: "%f",
	};

	let result = oracleFmt;
	const keys = Object.keys(map).sort((a, b) => b.length - a.length);
	for (const key of keys) {
		result = result.replace(new RegExp(key, "g"), map[key]);
	}
	return result;
}

// ============================================================
// 5. Агрегатные функции
// ============================================================
function convertAggregateFunctions(ddl) {
	let result = ddl;

	result = result.replace(/\bLISTAGG\s*\(\s*([^,]+?)\s*,\s*'([^']*)'\s*\)\s*WITHIN\s+GROUP\s*\(\s*ORDER\s+BY\s+([^)]+?)\s*\)/gi, "GROUP_CONCAT($1 ORDER BY $3 SEPARATOR '$2')");
	result = result.replace(/\bLISTAGG\s*\(\s*([^,]+?)\s*,\s*'([^']*)'\s*\)/gi, "GROUP_CONCAT($1 SEPARATOR '$2')");
	result = result.replace(/\bMEDIAN\s*\(/gi, "MEDIAN /* ⚠️ нет в MySQL, использовать PERCENTILE_CONT(0.5) через оконную функцию */(");
	result = result.replace(/\bCORR\s*\(/gi, "CORR /* ⚠️ нет в MySQL, реализовать вручную */(");
	result = result.replace(/\bPERCENTILE_CONT\s*\(\s*([^)]+?)\s*\)\s*WITHIN\s+GROUP\s*\(\s*ORDER\s+BY\s+([^)]+?)\s*\)/gi, "PERCENTILE_CONT($1) /* ⚠️ нет в MySQL, использовать PERCENT_RANK() */");

	return result;
}

// ============================================================
// 6. Аналитические (оконные) функции
// ============================================================
function convertAnalyticFunctions(ddl) {
	let result = ddl;

	result = result.replace(/\bIGNORE\s+NULLS\b/gi, "/* ⚠️ IGNORE NULLS нет в MySQL, фильтруйте через WHERE */");

	return result;
}

// ============================================================
// 7. Специальные функции
// ============================================================
function convertSpecialFunctions(ddl) {
	let result = ddl;

	// UID → CONNECTION_ID()
	result = result.replace(/\bUID\b/gi, "CONNECTION_ID() /* ⚠️ не эквивалентно UID */");

	// ❌ УДАЛЕНО: USER → CURRENT_USER() (ломает имена таблиц)

	// SYS_CONTEXT('USERENV', 'X')
	result = result.replace(/\bSYS_CONTEXT\s*\(\s*'USERENV'\s*,\s*'([^']+)'\s*\)/gi, "SYS_CONTEXT_$1 /* ⚠️ нет в MySQL */");

	// ORA_HASH(col, n) → MOD(CRC32(col), n)
	result = result.replace(/\bORA_HASH\s*\(\s*([^,]+?)\s*(?:,\s*(\d+))?\s*(?:,\s*\d+)?\s*\)/gi, (match, expr, buckets) => {
		if (buckets) {
			return `MOD(CRC32(${expr}), ${buckets})`;
		}
		return `CRC32(${expr})`;
	});

	// STANDARD_HASH(col, 'SHA256') → SHA2(col, 256)
	result = result.replace(/\bSTANDARD_HASH\s*\(\s*([^,]+?)\s*,\s*'SHA(\d+)'\s*\)/gi, "SHA2($1, $2)");

	// ROWIDTOCHAR(rowid)
	result = result.replace(/\bROWIDTOCHAR\s*\(/gi, "CAST /* ROWIDTOCHAR */(");

	// CHARTOROWID(char)
	result = result.replace(/\bCHARTOROWID\s*\(/gi, "CHARTOROWID /* ⚠️ нет в MySQL */(");

	// REGEXP_LIKE → REGEXP
	result = result.replace(/\bREGEXP_LIKE\s*\(\s*([^,]+?)\s*,\s*([^,)]+?)\s*(?:,\s*'[^']*')?\)/gi, "$1 REGEXP $2");

	// REGEXP_SUBSTR
	result = result.replace(/\bREGEXP_SUBSTR\s*\(/gi, "REGEXP_SUBSTR /* ⚠️ нет в MySQL, реализовать через UDF */(");

	// REGEXP_COUNT
	result = result.replace(/\bREGEXP_COUNT\s*\(/gi, "REGEXP_COUNT /* ⚠️ нет в MySQL */(");

	// REGEXP_INSTR
	result = result.replace(/\bREGEXP_INSTR\s*\(/gi, "REGEXP_INSTR /* ⚠️ нет в MySQL */(");

	return result;
}

// ============================================================
// 8. Пакетные функции (DBMS_*, UTL_*)
// ============================================================
function convertPackageFunctions(ddl) {
	let result = ddl;

	// DBMS_LOB.*
	result = result.replace(/\bDBMS_LOB\s*\.\s*SUBSTR\s*\(\s*([^,]+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/gi, "SUBSTRING($1 FROM $3 FOR $2)");
	result = result.replace(/\bDBMS_LOB\s*\.\s*SUBSTR\s*\(\s*([^,]+)\s*,\s*(\d+)\s*\)/gi, "LEFT($1, $2)");
	result = result.replace(/\bDBMS_LOB\s*\.\s*GETLENGTH\s*\(/gi, "CHAR_LENGTH(");
	result = result.replace(/\bDBMS_LOB\s*\.\s*INSTR\s*\(\s*([^,]+)\s*,\s*([^,)]+)\s*\)/gi, "LOCATE($2, $1)");
	result = result.replace(/\bDBMS_LOB\s*\.\s*(WRITE|APPEND|FREETEMPORARY|CREATETEMPORARY|ERASE|COMPARE)\b/gi, "$1 /* ⚠️ DBMS_LOB.$1 не имеет аналога в MySQL */");

	// UTL_RAW.*
	result = result.replace(/\bUTL_RAW\s*\.\s*CAST_TO_VARCHAR2\s*\(\s*([^)]+)\)/gi, "CONVERT($1 USING utf8mb4)");
	result = result.replace(/\bUTL_RAW\s*\.\s*CAST_TO_RAW\s*\(\s*([^)]+)\)/gi, "CONVERT($1 USING binary)");
	result = result.replace(/\bUTL_RAW\s*\.\s*CONCAT\s*\(\s*([^)]+)\)/gi, "CONCAT($1)");
	result = result.replace(/\bUTL_RAW\s*\.\s*(LENGTH|SUBSTR|INSTR|REVERSE|TRANSLATE)\s*\(\s*([^)]+)\)/gi, "$1($2) /* ⚠️ UTL_RAW.$1 */");

	// EMPTY_BLOB() / EMPTY_CLOB()
	result = result.replace(/\bEMPTY_BLOB\s*\(\s*\)/gi, "x''");
	result = result.replace(/\bEMPTY_CLOB\s*\(\s*\)/gi, "''");

	// TO_BLOB / TO_CLOB / TO_NCLOB
	result = result.replace(/\bTO_BLOB\s*\(\s*'([^']*)'\s*(?:,\s*'[^']*'\s*)?\)/gi, "UNHEX('$1')");
	result = result.replace(/\bTO_(?:NCLOB|CLOB)\s*\(\s*'([^']*)'\s*\)/gi, "'$1'");
	result = result.replace(/\bTO_BLOB\s*\(\s*(\w+)\s*\)/gi, "CAST($1 AS BINARY)");

	// HEXTORAW / RAWTOHEX
	result = result.replace(/\bHEXTORAW\s*\(\s*'([^']*)'\s*\)/gi, "UNHEX('$1')");
	result = result.replace(/\bHEXTORAW\s*\(\s*(\w+)\s*\)/gi, "UNHEX($1)");
	result = result.replace(/\bRAWTOHEX\s*\(\s*(\w+)\s*\)/gi, "HEX($1)");

	// BFILENAME
	result = result.replace(/\bBFILENAME\s*\(\s*'[^']*'\s*,\s*'[^']*'\s*\)/gi, "NULL /* ⚠️ BFILENAME не поддерживается в MySQL */");

	// DBMS_OUTPUT.PUT_LINE
	result = result.replace(/\bDBMS_OUTPUT\s*\.\s*PUT_LINE\s*\(\s*([^)]+?)\s*\)/gi, "SELECT $1 /* DBMS_OUTPUT.PUT_LINE */");

	// DBMS_RANDOM.VALUE
	result = result.replace(/\bDBMS_RANDOM\s*\.\s*VALUE\s*\(\s*\)/gi, "RAND()");
	result = result.replace(/\bDBMS_RANDOM\s*\.\s*VALUE\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi, "($1 + RAND() * ($2 - $1))");
	result = result.replace(/\bDBMS_RANDOM\s*\.\s*STRING\s*\(\s*([^)]+?)\s*\)/gi, "/* ⚠️ DBMS_RANDOM.STRING нет в MySQL */");

	// UTL_HTTP
	result = result.replace(/\bUTL_HTTP\s*\.\s*\w+\s*\(/gi, "UTL_HTTP /* ⚠️ нет в MySQL, перенести в приложение */(");

	// DBMS_SQL
	result = result.replace(/\bDBMS_SQL\s*\.\s*\w+/gi, "DBMS_SQL /* ⚠️ нет в MySQL, перенести в приложение */");

	return result;
}

// ============================================================
// 9. JSON/XML функции
// ============================================================
function convertJsonXmlFunctions(ddl) {
	let result = ddl;

	result = result.replace(/\bJSON_VALUE\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, "$1->>'$2'");
	result = result.replace(/\bJSON_QUERY\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, "$1->'$2'");
	result = result.replace(/\bJSON_EXISTS\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, "JSON_CONTAINS_PATH($1, 'one', '$2')");
	result = result.replace(/\bJSON_TABLE\s*\(/gi, "JSON_TABLE /* ⚠️ JSON_TABLE в MySQL 8.0+ имеет другой синтаксис */(");
	result = result.replace(/\bEXTRACT\s*\(\s*([^,]+?)\s*,\s*'([^']+)'\s*\)/gi, "EXTRACTXML($1, '$2') /* ⚠️ EXTRACT → EXTRACTXML, проверьте синтаксис */");
	result = result.replace(/\bXMLQUERY\s*\(/gi, "XMLQUERY /* ⚠️ нет в MySQL, используйте EXTRACTXML или приложение */(");

	result = result.replace(/\bSDO_WITHIN_DISTANCE\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*'distance\s*=\s*([^']+?)'\s*\)/gi, "ST_Distance($1, $2) <= $3");
	result = result.replace(/\bSDO_RELATE\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*'mask\s*=\s*([^']+?)'\s*\)/gi, (m, g1, g2, mask) => {
		if (/ANYINTERACT|TOUCH|OVERLAPBDY/.test(mask)) {
			return `ST_Intersects(${g1}, ${g2})`;
		}
		if (/CONTAINS/.test(mask)) {
			return `ST_Contains(${g1}, ${g2})`;
		}
		if (/WITHIN/.test(mask)) {
			return `ST_Within(${g1}, ${g2})`;
		}
		return `ST_Intersects(${g1}, ${g2}) /* ⚠️ SDO_RELATE mask=${mask} */`;
	});
	result = result.replace(/\bSDO_GEOM\s*\.\s*DISTANCE\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi, "ST_Distance($1, $2)");

	return result;
}

// ============================================================
// Главный экспорт: применяет все конвертации в правильном порядке
// ============================================================
function convertAll(ddl) {
	let result = ddl;

	result = convertNullHandling(result);
	result = convertStringFunctions(result);
	result = convertNumericFunctions(result);
	result = convertDateFunctions(result);
	result = convertAggregateFunctions(result);
	result = convertAnalyticFunctions(result);
	result = convertSpecialFunctions(result);
	result = convertPackageFunctions(result);
	result = convertJsonXmlFunctions(result);

	return result;
}

module.exports = {
	convertAll,
	convertNullHandling,
	convertStringFunctions,
	convertNumericFunctions,
	convertDateFunctions,
	convertAggregateFunctions,
	convertAnalyticFunctions,
	convertSpecialFunctions,
	convertPackageFunctions,
	convertJsonXmlFunctions,
	convertDateFormat,
	splitArgs,
	findClosingParen,
};
