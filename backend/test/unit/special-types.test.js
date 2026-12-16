const { convertTypes, convertConstraints } = require("../../migration/tools/converters/special-types");

describe("convertTypes", () => {
	test("JSON → JSON с комментарием", () => {
		const result = convertTypes("col JSON");
		expect(result).toContain("JSON");
		expect(result).toContain("⚠️");
	});

	test("XMLTYPE → LONGTEXT с комментарием", () => {
		const result = convertTypes("col XMLTYPE");
		expect(result).toContain("LONGTEXT");
		expect(result).toContain("⚠️");
		expect(result).toContain("EXTRACT/XMLQUERY");
	});

	test("ROWID → CHAR(18) с комментарием", () => {
		const result = convertTypes("col ROWID");
		expect(result).toContain("CHAR(18)");
		expect(result).toContain("⚠️");
		expect(result).toContain("Нестабилен");
	});

	test("UROWID → VARCHAR(4000) с комментарием", () => {
		const result = convertTypes("col UROWID");
		expect(result).toContain("VARCHAR(4000)");
		expect(result).toContain("⚠️");
	});

	test("VARRAY(n) → JSON с комментарием и CHECK", () => {
		const result = convertTypes("col VARRAY(10)");
		expect(result).toContain("JSON");
		expect(result).toContain("⚠️");
		expect(result).toContain("VARRAY(10)");
		expect(result).toContain("CHECK");
	});

	test("NESTED TABLE → комментарий", () => {
		const result = convertTypes("col NESTED TABLE");
		expect(result).toContain("⚠️");
		expect(result).toContain("NESTED TABLE");
	});

	test("REF → VARCHAR(4000) с комментарием", () => {
		const result = convertTypes("col REF");
		expect(result).toContain("VARCHAR(4000)");
		expect(result).toContain("⚠️");
		expect(result).toContain("OID");
	});

	test("ANYDATA → JSON с комментарием", () => {
		const result = convertTypes("col ANYDATA");
		expect(result).toContain("JSON");
		expect(result).toContain("⚠️");
		expect(result).toContain("type VARCHAR(64)");
	});

	test("ANYTYPE → VARCHAR(64) с комментарием", () => {
		const result = convertTypes("col ANYTYPE");
		expect(result).toContain("VARCHAR(64)");
	});

	test("SDO_GEOMETRY → GEOMETRY с комментарием", () => {
		const result = convertTypes("col SDO_GEOMETRY");
		expect(result).toContain("GEOMETRY");
		expect(result).toContain("⚠️");
		expect(result).toContain("MySQL 8.0+");
	});

	test("BOOLEAN → TINYINT(1) с комментарием", () => {
		const result = convertTypes("col BOOLEAN");
		expect(result).toContain("TINYINT(1)");
		expect(result).toContain("⚠️");
		expect(result).toContain("нет нативного BOOLEAN");
	});
});