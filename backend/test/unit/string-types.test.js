const { getTextTypeBySize, convertTypes, convertCheckToEnum, convertDefaults } = require("../../migration/tools/converters/string-types");

describe("getTextTypeBySize", () => {
	test("до 64 КБ → TEXT", () => {
		expect(getTextTypeBySize(65535)).toBe("TEXT");
	});

	test("64 КБ - 16 МБ → MEDIUMTEXT", () => {
		expect(getTextTypeBySize(1000000)).toBe("MEDIUMTEXT");
	});

	test("больше 16 МБ → LONGTEXT", () => {
		expect(getTextTypeBySize(20000000)).toBe("LONGTEXT");
	});
});

describe("convertTypes", () => {
	test("VARCHAR2(n) где n≤16383 → VARCHAR(n)", () => {
		const result = convertTypes("col VARCHAR2(200)");
		expect(result).toContain("VARCHAR(200)");
	});

	test("VARCHAR2(n) где 16383<n≤32767 → MEDIUMTEXT", () => {
		const result = convertTypes("col VARCHAR2(20000)");
		expect(result).toContain("MEDIUMTEXT");
	});

	test("VARCHAR2(n) где n>32767 → LONGTEXT", () => {
		const result = convertTypes("col VARCHAR2(40000)");
		expect(result).toContain("LONGTEXT");
	});

	test("NVARCHAR2(n) → VARCHAR(n) с комментарием utf8mb4", () => {
		const result = convertTypes("col NVARCHAR2(100)");
		expect(result).toContain("VARCHAR(100)");
		expect(result).toContain("utf8mb4");
	});

	test("CHAR(n) где n≤255 → CHAR(n)", () => {
		const result = convertTypes("col CHAR(10)");
		expect(result).toContain("CHAR(10)");
	});

	test("CHAR(n) где n>255 → VARCHAR(n) с комментарием", () => {
		const result = convertTypes("col CHAR(300)");
		expect(result).toContain("VARCHAR(300)");
		expect(result).toContain("⚠️");
	});

	test("NCHAR(n) → VARCHAR(n) с комментарием", () => {
		const result = convertTypes("col NCHAR(50)");
		expect(result).toContain("VARCHAR(50)");
		expect(result).toContain("utf8mb4");
	});

	test("CLOB → LONGTEXT с комментарием", () => {
		const result = convertTypes("col CLOB");
		expect(result).toContain("LONGTEXT");
		expect(result).toContain("⚠️");
	});

	test("NCLOB → LONGTEXT с комментарием utf8mb4", () => {
		const result = convertTypes("col NCLOB");
		expect(result).toContain("LONGTEXT");
		expect(result).toContain("utf8mb4");
	});

	test("LONG → LONGTEXT с комментарием", () => {
		const result = convertTypes("col LONG");
		expect(result).toContain("LONGTEXT");
		expect(result).toContain("⚠️");
	});

	test("BFILE → VARCHAR(512) с комментарием", () => {
		const result = convertTypes("col BFILE");
		expect(result).toContain("VARCHAR(512)");
		expect(result).toContain("⚠️");
		expect(result).toContain("Путь + хеш");
	});

	test("URIType → VARCHAR(2000)", () => {
		const result = convertTypes("col URIType");
		expect(result).toContain("VARCHAR(2000)");
	});

	test("HTTPURITYPE → VARCHAR(2000)", () => {
		const result = convertTypes("col HTTPURITYPE");
		expect(result).toContain("VARCHAR(2000)");
	});
});

describe("convertDefaults", () => {
	test("EMPTY_BLOB() → x''", () => {
		const result = convertDefaults("col BLOB DEFAULT EMPTY_BLOB()");
		expect(result).toContain("x''");
	});

	test("DEFAULT SYSDATE → DEFAULT CURRENT_TIMESTAMP", () => {
		const result = convertDefaults("col DATE DEFAULT SYSDATE");
		expect(result).toContain("DEFAULT CURRENT_TIMESTAMP");
	});

	test("DEFAULT SYSTIMESTAMP → DEFAULT CURRENT_TIMESTAMP(6)", () => {
		const result = convertDefaults("col TIMESTAMP DEFAULT SYSTIMESTAMP");
		expect(result).toContain("DEFAULT CURRENT_TIMESTAMP(6)");
	});
});
