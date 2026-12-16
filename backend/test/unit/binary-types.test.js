const { getBlobTypeBySize, convertTypes, convertDefaults } = require("../../migration/tools/converters/binary-types");

describe("getBlobTypeBySize", () => {
	test("до 64 КБ → BLOB", () => {
		expect(getBlobTypeBySize(65535)).toBe("BLOB");
	});

	test("64 КБ - 16 МБ → MEDIUMBLOB", () => {
		expect(getBlobTypeBySize(1000000)).toBe("MEDIUMBLOB");
	});

	test("больше 16 МБ → LONGBLOB", () => {
		expect(getBlobTypeBySize(20000000)).toBe("LONGBLOB");
	});
});

describe("convertTypes", () => {
	test("RAW(n) где n≤255 → BINARY(n)", () => {
		const result = convertTypes("col RAW(16)");
		expect(result).toContain("BINARY(16)");
		expect(result).toContain("⚠️");
	});

	test("RAW(n) где 255<n≤65535 → VARBINARY(n)", () => {
		const result = convertTypes("col RAW(1000)");
		expect(result).toContain("VARBINARY(1000)");
	});

	test("RAW(n) где n>65535 → LONGBLOB", () => {
		const result = convertTypes("col RAW(100000)");
		expect(result).toContain("LONGBLOB");
	});

	test("LONG RAW → LONGBLOB с комментарием", () => {
		const result = convertTypes("col LONG RAW");
		expect(result).toContain("LONGBLOB");
		expect(result).toContain("⚠️");
	});

	test("BLOB → LONGBLOB с комментарием", () => {
		const result = convertTypes("col BLOB");
		expect(result).toContain("LONGBLOB");
		expect(result).toContain("⚠️");
	});

	test("EMPTY_BLOB() → x''", () => {
		const result = convertTypes("col BLOB DEFAULT EMPTY_BLOB()");
		expect(result).toContain("x''");
	});

	test("BFILE → VARCHAR(512) с комментарием", () => {
		const result = convertTypes("col BFILE");
		expect(result).toContain("VARCHAR(512)");
		expect(result).toContain("⚠️");
	});
});

describe("convertDefaults", () => {
	test("EMPTY_BLOB() в DEFAULT → DEFAULT (x'')", () => {
		const input = `col BLOB DEFAULT EMPTY_BLOB();`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT (x'')");
		expect(output).not.toContain("EMPTY_BLOB");
	});

	test("EMPTY_CLOB() в DEFAULT → DEFAULT ('')", () => {
		const input = `col TEXT DEFAULT EMPTY_CLOB();`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT ('')");
		expect(output).not.toContain("EMPTY_CLOB");
	});

	test("EMPTY_BLOB() вне DEFAULT тоже заменяется", () => {
		const input = `INSERT INTO t VALUES (EMPTY_BLOB());`;
		const output = convertDefaults(input);
		expect(output).toContain("x''");
		expect(output).not.toContain("EMPTY_BLOB");
	});

	test("TO_BLOB('hex') → UNHEX('hex')", () => {
		const input = `DEFAULT TO_BLOB('48656C6C6F')`;
		const output = convertDefaults(input);
		expect(output).toContain("UNHEX('48656C6C6F')");
	});

	test("TO_CLOB('text') → 'text'", () => {
		const input = `DEFAULT TO_CLOB('hello')`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT 'hello'");
	});

	test("HEXTORAW → UNHEX", () => {
		const input = `DEFAULT HEXTORAW('ABCD')`;
		const output = convertDefaults(input);
		expect(output).toContain("UNHEX('ABCD')");
	});

	test("RAWTOHEX → HEX", () => {
		const input = `SELECT RAWTOHEX(col) FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("HEX(col)");
	});

	test("BFILENAME → NULL с комментарием", () => {
		const input = `DEFAULT BFILENAME('DIR','file.pdf')`;
		const output = convertDefaults(input);
		expect(output).toContain("NULL");
		expect(output).toContain("BFILENAME не поддерживается");
	});

	test("DBMS_LOB.SUBSTR(lob, 10, 1) → SUBSTRING(lob FROM 1 FOR 10)", () => {
		const input = `SELECT DBMS_LOB.SUBSTR(content, 10, 1) FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("SUBSTRING(content FROM 1 FOR 10)");
	});

	test("DBMS_LOB.GETLENGTH → LENGTH", () => {
		const input = `SELECT DBMS_LOB.GETLENGTH(content) FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("LENGTH(content)");
	});

	test("DBMS_LOB.INSTR → LOCATE", () => {
		const input = `SELECT DBMS_LOB.INSTR(content, 'abc') FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("LOCATE('abc', content)");
	});

	test("UTL_RAW.CAST_TO_VARCHAR2 → CONVERT USING utf8mb4", () => {
		const input = `SELECT UTL_RAW.CAST_TO_VARCHAR2(raw_col) FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("CONVERT(raw_col USING utf8mb4)");
	});

	test("UTL_RAW.CAST_TO_RAW → CONVERT USING binary", () => {
		const input = `SELECT UTL_RAW.CAST_TO_RAW(text_col) FROM t;`;
		const output = convertDefaults(input);
		expect(output).toContain("CONVERT(text_col USING binary)");
	});

	test("LONGBLOB DEFAULT (уже после convertTypes) тоже обрабатывается", () => {
		const input = `col LONGBLOB DEFAULT EMPTY_BLOB();`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT (x'')");
		expect(output).not.toContain("EMPTY_BLOB");
	});

	test("DEFAULT без скобок для BLOB оборачивается в скобки", () => {
		const input = `col BLOB DEFAULT x'ABCD';`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT (x'ABCD')");
		expect(output).toContain("MySQL 8.0.13+");
	});
});
