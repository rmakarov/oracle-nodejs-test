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

describe("convertCheckToEnum", () => {
	test("inline VARCHAR2 + CHECK → ENUM", () => {
		const input = `CREATE TABLE t (status VARCHAR2(10) CHECK (status IN ('A','B','C')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("status ENUM('A','B','C')");
		expect(output).not.toContain("CHECK");
		expect(output).not.toContain("VARCHAR2");
	});

	test("NVARCHAR2 + CHECK → ENUM", () => {
		const input = `CREATE TABLE t (s NVARCHAR2(20) CHECK (s IN ('X','Y')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('X','Y')");
	});

	test("VARCHAR без размера + CHECK → ENUM", () => {
		const input = `CREATE TABLE t (s VARCHAR CHECK (s IN ('A','B')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('A','B')");
	});

	test("CONSTRAINT между типом и CHECK", () => {
		const input = `CREATE TABLE t (status VARCHAR2(10) CONSTRAINT chk CHECK (status IN ('A','B')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('A','B')");
		expect(output).not.toContain("chk");
	});

	test("отдельный CONSTRAINT CHECK → ENUM + удаление CONSTRAINT", () => {
		const input = `CREATE TABLE t (
			status VARCHAR2(10),
			CONSTRAINT chk_status CHECK (status IN ('NEW','OLD'))
		);`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("status ENUM('NEW','OLD')");
		expect(output).not.toContain("chk_status");
		expect(output).not.toContain("CHECK");
	});

	test("числовой CHECK НЕ конвертируется", () => {
		const input = `CREATE TABLE t (level NUMBER(2) CHECK (level IN (1,2,3)));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("CHECK");
		expect(output).not.toContain("ENUM");
	});

	test("NOT IN не конвертируется", () => {
		const input = `CHECK (status NOT IN ('X','Y'))`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("NOT IN");
	});

	test("составной CHECK с AND не конвертируется", () => {
		const input = `CHECK (status IN ('A','B') AND deleted = 0)`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("AND");
	});

	test("двойные кавычки → одинарные в ENUM", () => {
		const input = `CREATE TABLE t (s VARCHAR2(5) CHECK (s IN ("A","B")));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('A','B')");
	});

	test("запятая внутри значения не ломает парсинг", () => {
		const input = `CREATE TABLE t (city VARCHAR2(50) CHECK (city IN ('New York, NY','LA')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('New York, NY','LA')");
	});

	test("NULL в списке фильтруется", () => {
		const input = `CREATE TABLE t (s VARCHAR2(5) CHECK (s IN ('A','B',NULL)));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('A','B')");
		expect(output).not.toContain("NULL");
	});

	test("экранированные кавычки '' сохраняются", () => {
		const input = `CREATE TABLE t (s VARCHAR2(10) CHECK (s IN ('O''Brien','Smith')));`;
		const output = convertCheckToEnum(input);
		expect(output).toContain("ENUM('O''Brien','Smith')");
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
