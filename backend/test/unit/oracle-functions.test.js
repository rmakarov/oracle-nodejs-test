const fn = require("../../migration/tools/converters/oracle-functions");

describe("findClosingParen", () => {
	test("находит закрывающую скобку без вложенности", () => {
		expect(fn.findClosingParen("abc(def)ghi", 3)).toBe(7);
	});

	test("находит закрывающую скобку с вложенностью", () => {
		expect(fn.findClosingParen("abc(def(ghi)jkl)mno", 3)).toBe(15);
	});

	test("возвращает -1 если скобка не закрыта", () => {
		expect(fn.findClosingParen("abc(def", 3)).toBe(-1);
	});
});

describe("splitArgs", () => {
	test("разбивает простые аргументы", () => {
		expect(fn.splitArgs("a, b, c")).toEqual(["a", " b", " c"]);
	});

	test("игнорирует запятые в кавычках", () => {
		expect(fn.splitArgs("'a,b', c")).toEqual(["'a,b'", " c"]);
	});

	test("игнорирует запятые во вложенных скобках", () => {
		expect(fn.splitArgs("func(a,b), c")).toEqual(["func(a,b)", " c"]);
	});

	test("обрабатывает экранированные кавычки", () => {
		expect(fn.splitArgs("'a''b', c")).toEqual(["'a''b'", " c"]);
	});
});

describe("convertNullHandling", () => {
	test("NVL → COALESCE", () => {
		expect(fn.convertNullHandling("NVL(a, 0)")).toBe("COALESCE(a, 0)");
	});

	test("NVL2 → IF", () => {
		expect(fn.convertNullHandling("NVL2(x, 'yes', 'no')")).toBe("IF(x IS NOT NULL, 'yes', 'no')");
	});

	test("DECODE с парами → CASE", () => {
		const input = "DECODE(status, 'A', 1, 'B', 2, 0)";
		const output = fn.convertNullHandling(input);
		expect(output).toContain("CASE status");
		expect(output).toContain("WHEN 'A' THEN 1");
		expect(output).toContain("WHEN 'B' THEN 2");
		expect(output).toContain("ELSE 0");
		expect(output).toContain("END");
	});

	test("DECODE с вложенной функцией", () => {
		const input = "DECODE(status, 'A', NVL(name, 'unknown'), 0)";
		const output = fn.convertNullHandling(input);
		expect(output).toContain("CASE status");
		expect(output).toContain("WHEN 'A' THEN COALESCE(name, 'unknown')");
		expect(output).toContain("ELSE 0");
	});

	test("некорректный DECODE (мало аргументов) остаётся как есть", () => {
		const input = "DECODE(status)";
		expect(fn.convertNullHandling(input)).toBe("DECODE(status)");
	});
});

describe("convertStringFunctions", () => {
	test("SUBSTR → SUBSTRING", () => {
		expect(fn.convertStringFunctions("SUBSTR(col, 1, 10)")).toBe("SUBSTRING(col, 1, 10)");
	});

	test("INSTR → LOCATE", () => {
		expect(fn.convertStringFunctions("INSTR(col, 'abc')")).toMatch(/LOCATE\('abc',\s*col\)/);
	});

	test("INSTR со start → LOCATE со start", () => {
		const output = fn.convertStringFunctions("INSTR(col, 'abc', 5)");
		expect(output).toContain("LOCATE");
		expect(output).toContain("5");
	});

	test("INSTR с nth → LOCATE + предупреждение", () => {
		const output = fn.convertStringFunctions("INSTR(col, 'abc', 1, 2)");
		expect(output).toContain("LOCATE");
		expect(output).toContain("nth=2 не поддерживается");
	});

	test("LENGTH → CHAR_LENGTH", () => {
		expect(fn.convertStringFunctions("LENGTH(col)")).toBe("CHAR_LENGTH(col)");
	});

	test("DUMP → HEX с предупреждением", () => {
		const output = fn.convertStringFunctions("DUMP(col)");
		expect(output).toContain("HEX(col)");
		expect(output).toContain("не эквивалентно");
	});

	test("TRANSLATE → предупреждение", () => {
		const output = fn.convertStringFunctions("TRANSLATE(col, 'abc', 'xyz')");
		expect(output).toContain("TRANSLATE");
		expect(output).toContain("нет в MySQL");
	});

	test("INITCAP → предупреждение", () => {
		const output = fn.convertStringFunctions("INITCAP(col)");
		expect(output).toContain("INITCAP");
		expect(output).toContain("нет в MySQL");
	});
});

describe("convertNumericFunctions", () => {
	test("TRUNC числа → CAST AS SIGNED", () => {
		const output = fn.convertNumericFunctions("TRUNC(123.456)");
		expect(output).toContain("CAST(123.456 AS SIGNED)");
	});

	test("TRUNC с digits → ROUND", () => {
		const output = fn.convertNumericFunctions("TRUNC(123.456, 2)");
		expect(output).toContain("ROUND");
		expect(output).toContain("2");
	});

	test("TRUNC с датой → DATE", () => {
		const output = fn.convertNumericFunctions("TRUNC(sysdate)");
		expect(output).toContain("DATE(sysdate)");
		expect(output).toContain("TRUNC по дате");
	});
});

describe("convertDateFunctions", () => {
	test("SYSDATE → NOW()", () => {
		expect(fn.convertDateFunctions("SYSDATE")).toBe("NOW()");
	});

	test("SYSTIMESTAMP → NOW(6)", () => {
		expect(fn.convertDateFunctions("SYSTIMESTAMP")).toBe("NOW(6)");
	});

	test("CURRENT_DATE → CURDATE()", () => {
		expect(fn.convertDateFunctions("CURRENT_DATE")).toBe("CURDATE()");
	});

	test("ADD_MONTHS → DATE_ADD", () => {
		expect(fn.convertDateFunctions("ADD_MONTHS(d, 3)")).toBe("DATE_ADD(d, INTERVAL 3 MONTH)");
	});

	test("MONTHS_BETWEEN → TIMESTAMPDIFF", () => {
		const output = fn.convertDateFunctions("MONTHS_BETWEEN(d1, d2)");
		expect(output).toContain("TIMESTAMPDIFF(MONTH, d2, d1)");
		expect(output).toContain("целое");
	});

	test("NEXT_DAY → предупреждение", () => {
		const output = fn.convertDateFunctions("NEXT_DAY(d, 'MONDAY')");
		expect(output).toContain("NEXT_DAY");
		expect(output).toContain("нет в MySQL");
	});

	test("EXTRACT(YEAR FROM d) → YEAR(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(YEAR FROM d)")).toBe("YEAR(d)");
	});

	test("EXTRACT(MONTH FROM d) → MONTH(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(MONTH FROM d)")).toBe("MONTH(d)");
	});

	test("EXTRACT(DAY FROM d) → DAY(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(DAY FROM d)")).toBe("DAY(d)");
	});

	test("EXTRACT(HOUR FROM d) → HOUR(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(HOUR FROM d)")).toBe("HOUR(d)");
	});

	test("EXTRACT(MINUTE FROM d) → MINUTE(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(MINUTE FROM d)")).toBe("MINUTE(d)");
	});

	test("EXTRACT(SECOND FROM d) → SECOND(d)", () => {
		expect(fn.convertDateFunctions("EXTRACT(SECOND FROM d)")).toBe("SECOND(d)");
	});

	test("TO_CHAR с форматом → DATE_FORMAT", () => {
		const output = fn.convertDateFunctions("TO_CHAR(d, 'YYYY-MM-DD')");
		expect(output).toContain("DATE_FORMAT(d, '%Y-%m-%d')");
	});

	test("TO_DATE → STR_TO_DATE", () => {
		const output = fn.convertDateFunctions("TO_DATE('2020-01-01', 'YYYY-MM-DD')");
		expect(output).toContain("STR_TO_DATE('2020-01-01', '%Y-%m-%d')");
	});

	test("TZ_OFFSET → CONVERT_TZ", () => {
		const output = fn.convertDateFunctions("TZ_OFFSET('Europe/Moscow')");
		expect(output).toContain("CONVERT_TZ(NOW(), 'UTC', 'Europe/Moscow')");
	});
});

describe("convertDateFormat", () => {
	test("YYYY-MM-DD → %Y-%m-%d", () => {
		expect(fn.convertDateFormat("YYYY-MM-DD")).toBe("%Y-%m-%d");
	});

	test("HH24:MI:SS → %H:%i:%s", () => {
		expect(fn.convertDateFormat("HH24:MI:SS")).toBe("%H:%i:%s");
	});

	test("DD-MON-YYYY → %d-%b-%Y", () => {
		expect(fn.convertDateFormat("DD-MON-YYYY")).toBe("%d-%b-%Y");
	});

	test("сложный формат", () => {
		expect(fn.convertDateFormat("YYYY-MM-DD HH24:MI:SS")).toBe("%Y-%m-%d %H:%i:%s");
	});
});

describe("convertAggregateFunctions", () => {
	test("LISTAGG с WITHIN GROUP → GROUP_CONCAT", () => {
		const input = "LISTAGG(name, ',') WITHIN GROUP (ORDER BY id)";
		const output = fn.convertAggregateFunctions(input);
		expect(output).toBe("GROUP_CONCAT(name ORDER BY id SEPARATOR ',')");
	});

	test("LISTAGG без WITHIN GROUP → GROUP_CONCAT", () => {
		const input = "LISTAGG(name, ',')";
		const output = fn.convertAggregateFunctions(input);
		expect(output).toBe("GROUP_CONCAT(name SEPARATOR ',')");
	});

	test("MEDIAN → предупреждение", () => {
		const output = fn.convertAggregateFunctions("MEDIAN(col)");
		expect(output).toContain("MEDIAN");
		expect(output).toContain("нет в MySQL");
	});

	test("CORR → предупреждение", () => {
		const output = fn.convertAggregateFunctions("CORR(x, y)");
		expect(output).toContain("CORR");
		expect(output).toContain("нет в MySQL");
	});

	test("PERCENTILE_CONT → предупреждение", () => {
		const input = "PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY col)";
		const output = fn.convertAggregateFunctions(input);
		expect(output).toContain("PERCENTILE_CONT(0.5)");
		expect(output).toContain("нет в MySQL");
	});
});

describe("convertAnalyticFunctions", () => {
	test("IGNORE NULLS → предупреждение", () => {
		const input = "LAG(col IGNORE NULLS)";
		const output = fn.convertAnalyticFunctions(input);
		expect(output).toContain("IGNORE NULLS нет в MySQL");
	});

	test("OVER (PARTITION BY ...) не меняется", () => {
		const input = "ROW_NUMBER() OVER (PARTITION BY dept ORDER BY salary)";
		expect(fn.convertAnalyticFunctions(input)).toBe(input);
	});
});

describe("convertSpecialFunctions", () => {
	test("UID → CONNECTION_ID()", () => {
		const output = fn.convertSpecialFunctions("UID");
		expect(output).toContain("CONNECTION_ID()");
		expect(output).toContain("не эквивалентно");
	});

	test("USER НЕ заменяется (ломает имена таблиц)", () => {
		const input = "CREATE TABLE user (id INT)";
		const output = fn.convertSpecialFunctions(input);
		expect(output).toBe("CREATE TABLE user (id INT)");
	});

	test("SYS_CONTEXT → SYS_CONTEXT_X", () => {
		const output = fn.convertSpecialFunctions("SYS_CONTEXT('USERENV', 'SESSION_ID')");
		expect(output).toContain("SYS_CONTEXT_SESSION_ID");
		expect(output).toContain("нет в MySQL");
	});

	test("ORA_HASH с buckets → MOD(CRC32)", () => {
		expect(fn.convertSpecialFunctions("ORA_HASH(col, 10)")).toBe("MOD(CRC32(col), 10)");
	});

	test("ORA_HASH без buckets → CRC32", () => {
		expect(fn.convertSpecialFunctions("ORA_HASH(col)")).toBe("CRC32(col)");
	});

	test("STANDARD_HASH → SHA2", () => {
		expect(fn.convertSpecialFunctions("STANDARD_HASH(pwd, 'SHA256')")).toBe("SHA2(pwd, 256)");
	});

	test("ROWIDTOCHAR → CAST", () => {
		const output = fn.convertSpecialFunctions("ROWIDTOCHAR(rowid)");
		expect(output).toContain("CAST");
		expect(output).toContain("ROWIDTOCHAR");
	});

	test("CHARTOROWID → предупреждение", () => {
		const output = fn.convertSpecialFunctions("CHARTOROWID(str)");
		expect(output).toContain("CHARTOROWID");
		expect(output).toContain("нет в MySQL");
	});

	test("REGEXP_LIKE → REGEXP", () => {
		expect(fn.convertSpecialFunctions("REGEXP_LIKE(col, '^[A-Z]')")).toBe("col REGEXP '^[A-Z]'");
	});

	test("REGEXP_SUBSTR → предупреждение", () => {
		const output = fn.convertSpecialFunctions("REGEXP_SUBSTR(col, 'pattern')");
		expect(output).toContain("REGEXP_SUBSTR");
		expect(output).toContain("нет в MySQL");
	});

	test("REGEXP_COUNT → предупреждение", () => {
		const output = fn.convertSpecialFunctions("REGEXP_COUNT(col, 'pattern')");
		expect(output).toContain("REGEXP_COUNT");
		expect(output).toContain("нет в MySQL");
	});

	test("REGEXP_INSTR → предупреждение", () => {
		const output = fn.convertSpecialFunctions("REGEXP_INSTR(col, 'pattern')");
		expect(output).toContain("REGEXP_INSTR");
		expect(output).toContain("нет в MySQL");
	});
});

describe("convertPackageFunctions", () => {
	test("DBMS_LOB.SUBSTR(lob, 10, 1) → SUBSTRING(lob FROM 1 FOR 10)", () => {
		expect(fn.convertPackageFunctions("DBMS_LOB.SUBSTR(content, 10, 1)")).toBe("SUBSTRING(content FROM 1 FOR 10)");
	});

	test("DBMS_LOB.SUBSTR(lob, 10) → LEFT(lob, 10)", () => {
		expect(fn.convertPackageFunctions("DBMS_LOB.SUBSTR(content, 10)")).toBe("LEFT(content, 10)");
	});

	test("DBMS_LOB.GETLENGTH → CHAR_LENGTH", () => {
		expect(fn.convertPackageFunctions("DBMS_LOB.GETLENGTH(content)")).toBe("CHAR_LENGTH(content)");
	});

	test("DBMS_LOB.INSTR → LOCATE", () => {
		expect(fn.convertPackageFunctions("DBMS_LOB.INSTR(content, 'abc')")).toBe("LOCATE('abc', content)");
	});

	test("DBMS_LOB.WRITE → предупреждение", () => {
		const output = fn.convertPackageFunctions("DBMS_LOB.WRITE(lob, len, offset, buf)");
		expect(output).toContain("WRITE");
		expect(output).toContain("не имеет аналога");
	});

	test("UTL_RAW.CAST_TO_VARCHAR2 → CONVERT USING utf8mb4", () => {
		expect(fn.convertPackageFunctions("UTL_RAW.CAST_TO_VARCHAR2(raw_col)")).toBe("CONVERT(raw_col USING utf8mb4)");
	});

	test("UTL_RAW.CAST_TO_RAW → CONVERT USING binary", () => {
		expect(fn.convertPackageFunctions("UTL_RAW.CAST_TO_RAW(text_col)")).toBe("CONVERT(text_col USING binary)");
	});

	test("UTL_RAW.CONCAT → CONCAT", () => {
		expect(fn.convertPackageFunctions("UTL_RAW.CONCAT(a, b)")).toBe("CONCAT(a, b)");
	});

	test("EMPTY_BLOB() → x''", () => {
		expect(fn.convertPackageFunctions("EMPTY_BLOB()")).toBe("x''");
	});

	test("EMPTY_CLOB() → ''", () => {
		expect(fn.convertPackageFunctions("EMPTY_CLOB()")).toBe("''");
	});

	test("TO_BLOB('hex') → UNHEX('hex')", () => {
		expect(fn.convertPackageFunctions("TO_BLOB('48656C6C6F')")).toBe("UNHEX('48656C6C6F')");
	});

	test("TO_CLOB('text') → 'text'", () => {
		expect(fn.convertPackageFunctions("TO_CLOB('hello')")).toBe("'hello'");
	});

	test("TO_BLOB(col) → CAST(col AS BINARY)", () => {
		expect(fn.convertPackageFunctions("TO_BLOB(raw_data)")).toBe("CAST(raw_data AS BINARY)");
	});

	test("HEXTORAW('AB') → UNHEX('AB')", () => {
		expect(fn.convertPackageFunctions("HEXTORAW('ABCD')")).toBe("UNHEX('ABCD')");
	});

	test("HEXTORAW(col) → UNHEX(col)", () => {
		expect(fn.convertPackageFunctions("HEXTORAW(hex_col)")).toBe("UNHEX(hex_col)");
	});

	test("RAWTOHEX(col) → HEX(col)", () => {
		expect(fn.convertPackageFunctions("RAWTOHEX(raw_col)")).toBe("HEX(raw_col)");
	});

	test("BFILENAME → NULL с предупреждением", () => {
		const output = fn.convertPackageFunctions("BFILENAME('DATA_DIR','report.pdf')");
		expect(output).toContain("NULL");
		expect(output).toContain("BFILENAME не поддерживается");
	});

	test("DBMS_OUTPUT.PUT_LINE → SELECT", () => {
		const output = fn.convertPackageFunctions("DBMS_OUTPUT.PUT_LINE('hello')");
		expect(output).toContain("SELECT 'hello'");
		expect(output).toContain("DBMS_OUTPUT.PUT_LINE");
	});

	test("DBMS_RANDOM.VALUE() → RAND()", () => {
		expect(fn.convertPackageFunctions("DBMS_RANDOM.VALUE()")).toBe("RAND()");
	});

	test("DBMS_RANDOM.VALUE(min, max) → выражение", () => {
		const output = fn.convertPackageFunctions("DBMS_RANDOM.VALUE(1, 10)");
		expect(output).toContain("RAND()");
		expect(output).toContain("1");
		expect(output).toContain("10");
	});

	test("DBMS_RANDOM.STRING → предупреждение", () => {
		const output = fn.convertPackageFunctions("DBMS_RANDOM.STRING('A', 10)");
		expect(output).toContain("DBMS_RANDOM.STRING нет в MySQL");
	});

	test("UTL_HTTP → предупреждение", () => {
		const output = fn.convertPackageFunctions("UTL_HTTP.REQUEST('http://example.com')");
		expect(output).toContain("UTL_HTTP");
		expect(output).toContain("нет в MySQL");
	});

	test("DBMS_SQL → предупреждение", () => {
		const output = fn.convertPackageFunctions("DBMS_SQL.OPEN_CURSOR");
		expect(output).toContain("DBMS_SQL");
		expect(output).toContain("нет в MySQL");
	});
});

describe("convertJsonXmlFunctions", () => {
	test("JSON_VALUE → ->>", () => {
		expect(fn.convertJsonXmlFunctions("JSON_VALUE(data, '$.name')")).toBe("data->>'$.name'");
	});

	test("JSON_QUERY → ->", () => {
		expect(fn.convertJsonXmlFunctions("JSON_QUERY(data, '$.address')")).toBe("data->'$.address'");
	});

	test("JSON_EXISTS → JSON_CONTAINS_PATH", () => {
		expect(fn.convertJsonXmlFunctions("JSON_EXISTS(data, '$.key')")).toBe("JSON_CONTAINS_PATH(data, 'one', '$.key')");
	});

	test("JSON_TABLE → предупреждение", () => {
		const output = fn.convertJsonXmlFunctions("JSON_TABLE(data, '$[*]')");
		expect(output).toContain("JSON_TABLE");
		expect(output).toContain("другой синтаксис");
	});

	test("EXTRACT XML → EXTRACTXML", () => {
		const output = fn.convertJsonXmlFunctions("EXTRACT(xml_col, '/root/child')");
		expect(output).toContain("EXTRACTXML(xml_col, '/root/child')");
	});

	test("XMLQUERY → предупреждение", () => {
		const output = fn.convertJsonXmlFunctions("XMLQUERY('/root' PASSING xml_col)");
		expect(output).toContain("XMLQUERY");
		expect(output).toContain("нет в MySQL");
	});

	test("SDO_WITHIN_DISTANCE → ST_Distance", () => {
		expect(fn.convertJsonXmlFunctions("SDO_WITHIN_DISTANCE(geom1, geom2, 'distance=100')")).toBe("ST_Distance(geom1, geom2) <= 100");
	});

	test("SDO_RELATE с ANYINTERACT → ST_Intersects", () => {
		expect(fn.convertJsonXmlFunctions("SDO_RELATE(g1, g2, 'mask=ANYINTERACT')")).toBe("ST_Intersects(g1, g2)");
	});

	test("SDO_RELATE с CONTAINS → ST_Contains", () => {
		expect(fn.convertJsonXmlFunctions("SDO_RELATE(g1, g2, 'mask=CONTAINS')")).toBe("ST_Contains(g1, g2)");
	});

	test("SDO_RELATE с WITHIN → ST_Within", () => {
		expect(fn.convertJsonXmlFunctions("SDO_RELATE(g1, g2, 'mask=WITHIN')")).toBe("ST_Within(g1, g2)");
	});

	test("SDO_RELATE с неизвестным mask → ST_Intersects + предупреждение", () => {
		const output = fn.convertJsonXmlFunctions("SDO_RELATE(g1, g2, 'mask=UNKNOWN')");
		expect(output).toContain("ST_Intersects(g1, g2)");
		expect(output).toContain("mask=UNKNOWN");
	});

	test("SDO_GEOM.DISTANCE → ST_Distance", () => {
		expect(fn.convertJsonXmlFunctions("SDO_GEOM.DISTANCE(g1, g2, 0.005)")).toBe("ST_Distance(g1, g2)");
	});
});

describe("convertAll (интеграция)", () => {
	test("полный набор функций", () => {
		const input = `
			SELECT 
				NVL(name, 'unknown'),
				SUBSTR(descr, 1, 10),
				TO_CHAR(created_at, 'YYYY-MM-DD'),
				LISTAGG(tag, ',') WITHIN GROUP (ORDER BY tag),
				DECODE(status, 'A', 1, 'B', 2, 0)
			FROM t WHERE LENGTH(name) > 5`;
		const output = fn.convertAll(input);
		expect(output).toContain("COALESCE");
		expect(output).toContain("SUBSTRING");
		expect(output).toContain("DATE_FORMAT");
		expect(output).toContain("GROUP_CONCAT");
		expect(output).toContain("CASE status");
		expect(output).toContain("CHAR_LENGTH");
	});

	test("идемпотентность: двойной вызов не ломает результат", () => {
		const input = "NVL(col, 0)";
		const first = fn.convertAll(input);
		const second = fn.convertAll(first);
		expect(first).toBe(second);
	});

	test("USER не заменяется (имя таблицы)", () => {
		const input = "CREATE TABLE user (id INT, name VARCHAR(50))";
		const output = fn.convertAll(input);
		expect(output).toContain("CREATE TABLE user");
		expect(output).not.toContain("CURRENT_USER()");
	});
});
