const { removeOraclePhysicalParams, removeSchemaPrefix, toLowerCaseIdentifiers, cleanWhitespace } = require("../../migration/utils/regex-helpers");

describe("removeOraclePhysicalParams", () => {
	test("удаляет TABLESPACE", () => {
		const input = 'CREATE TABLE t (id INT) TABLESPACE "USERS"';
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("TABLESPACE");
		expect(result).not.toContain("USERS");
	});

	test("удаляет STORAGE", () => {
		const input = "CREATE TABLE t (id INT) STORAGE (INITIAL 100K NEXT 100K)";
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("STORAGE");
	});

	test("удаляет PCTFREE", () => {
		const input = "CREATE TABLE t (id INT) PCTFREE 10";
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("PCTFREE");
	});

	test("удаляет LOGGING", () => {
		const input = "CREATE TABLE t (id INT) LOGGING";
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("LOGGING");
	});

	test("удаляет SEGMENT CREATION", () => {
		const input = "CREATE TABLE t (id INT) SEGMENT CREATION IMMEDIATE";
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("SEGMENT CREATION");
	});

	test("удаляет USING INDEX", () => {
		const input = 'PRIMARY KEY (id) USING INDEX TABLESPACE "IDX"';
		const result = removeOraclePhysicalParams(input);
		expect(result).not.toContain("USING INDEX");
	});
});

describe("removeSchemaPrefix", () => {
	test("удаляет префикс схемы с кавычками", () => {
		const input = '"TESTUSER"."EMPLOYEES"';
		const result = removeSchemaPrefix(input, "TESTUSER");
		expect(result).toBe("EMPLOYEES");
	});

	test("удаляет кавычки вокруг имён", () => {
		const input = '"EMPLOYEES"."EMPLOYEE_ID"';
		const result = removeSchemaPrefix(input, "TESTUSER");
		expect(result).toBe("EMPLOYEES.EMPLOYEE_ID");
	});
});

describe("toLowerCaseIdentifiers", () => {
	test("конвертирует UPPER_CASE в lower_case", () => {
		const input = "CREATE TABLE EMPLOYEES (EMPLOYEE_ID INT)";
		const result = toLowerCaseIdentifiers(input);
		expect(result).toContain("employees");
		expect(result).toContain("employee_id");
	});

	test("не трогает SQL ключевые слова", () => {
		const input = "CREATE TABLE employees (employee_id INT NOT NULL)";
		const result = toLowerCaseIdentifiers(input);
		expect(result).toContain("CREATE");
		expect(result).toContain("TABLE");
		expect(result).toContain("INT");
		expect(result).toContain("NOT NULL");
	});

	test("не трогает типы данных", () => {
		const input = "col VARCHAR(100) DEFAULT CURRENT_TIMESTAMP";
		const result = toLowerCaseIdentifiers(input);
		expect(result).toContain("VARCHAR");
		expect(result).toContain("CURRENT_TIMESTAMP");
	});

	test("не трогает ENGINE значения", () => {
		const input = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
		const result = toLowerCaseIdentifiers(input);
		expect(result).toContain("InnoDB");
		expect(result).toContain("utf8mb4");
	});
});

describe("cleanWhitespace", () => {
	test("удаляет пробелы перед запятыми", () => {
		const input = "col1 , col2 , col3";
		const result = cleanWhitespace(input);
		expect(result).not.toContain(" ,");
	});

	test("удаляет пробелы перед точкой с запятой", () => {
		const input = "col1 INT ;";
		const result = cleanWhitespace(input);
		expect(result).not.toContain(" ;");
	});

	test("сжимает множественные пробелы", () => {
		const input = "col1    INT    NOT    NULL";
		const result = cleanWhitespace(input);
		expect(result).not.toContain("    ");
	});

	test("удаляет пустые строки", () => {
		const input = "line1\n\n\nline2";
		const result = cleanWhitespace(input);
		expect(result).not.toContain("\n\n");
	});

	test("trim в начале и конце", () => {
		const input = "  CREATE TABLE t;  ";
		const result = cleanWhitespace(input);
		expect(result).toBe("CREATE TABLE t;");
	});
});
