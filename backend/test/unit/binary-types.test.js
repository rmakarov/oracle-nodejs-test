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

	test("BFILE → VARCHAR(512) с комментарием", () => {
		const result = convertTypes("col BFILE");
		expect(result).toContain("VARCHAR(512)");
		expect(result).toContain("⚠️");
	});
});

describe("convertDefaults", () => {
	test("DEFAULT EMPTY_BLOB() → DEFAULT (x'') с предупреждением", () => {
		const input = `col BLOB DEFAULT EMPTY_BLOB();`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT (x'')");
		expect(output).toContain("MySQL <8.0.13");
		expect(output).not.toContain("EMPTY_BLOB");
	});

	test("DEFAULT EMPTY_CLOB() → DEFAULT ('') с предупреждением", () => {
		const input = `col TEXT DEFAULT EMPTY_CLOB();`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT ('')");
		expect(output).toContain("MySQL <8.0.13");
		expect(output).not.toContain("EMPTY_CLOB");
	});

	test("DEFAULT без скобок для BLOB оборачивается в скобки", () => {
		const input = `col BLOB DEFAULT x'ABCD';`;
		const output = convertDefaults(input);
		expect(output).toContain("DEFAULT (x'ABCD')");
		expect(output).toContain("MySQL 8.0.13+");
	});
});
