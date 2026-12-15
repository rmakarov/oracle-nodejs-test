const { convertTypes, convertConstraints, convertFunctions } = require("../../migration/tools/converters/special-types");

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

describe("convertFunctions", () => {
	test("JSON_VALUE(col, '$.key') → col->>'$.key'", () => {
		const result = convertFunctions("JSON_VALUE(data, '$.name')");
		expect(result).toContain("->>'$.name'");
	});

	test("JSON_QUERY(col, '$.key') → col->'$.key'", () => {
		const result = convertFunctions("JSON_QUERY(data, '$.address')");
		expect(result).toContain("->'$.address'");
	});

	test("JSON_EXISTS(col, '$.key') → JSON_CONTAINS_PATH", () => {
		const result = convertFunctions("JSON_EXISTS(data, '$.email')");
		expect(result).toContain("JSON_CONTAINS_PATH");
		expect(result).toContain("'$.email'");
	});

	test("EXTRACT → комментарий о парсинге", () => {
		const result = convertFunctions("EXTRACT(xml, '/root/child')");
		expect(result).toContain("⚠️");
		expect(result).toContain("не переносится");
	});

	test("XMLQUERY → комментарий о парсинге", () => {
		const result = convertFunctions("XMLQUERY('...' PASSING xml)");
		expect(result).toContain("⚠️");
		expect(result).toContain("не переносится");
	});

	test("SDO_WITHIN_DISTANCE → ST_Distance", () => {
		const result = convertFunctions("SDO_WITHIN_DISTANCE(geom, point, 'distance=1000')");
		expect(result).toContain("ST_Distance");
	});

	test("SDO_RELATE → ST_Intersects", () => {
		const result = convertFunctions("SDO_RELATE(geom1, geom2, 'mask=ANYINTERACT')");
		expect(result).toContain("ST_Intersects");
	});
});
