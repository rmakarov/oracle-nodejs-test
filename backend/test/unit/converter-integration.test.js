const { convertOracleDDLToMySQL } = require("../../migration/tools/oracle-to-mysql-converter");

describe("Integration: convertOracleDDLToMySQL", () => {
	test("полный CREATE TABLE с разными типами", () => {
		const oracleDDL = `
			CREATE TABLE "TESTUSER"."EMPLOYEES" (
				"EMPLOYEE_ID" NUMBER GENERATED ALWAYS AS IDENTITY,
				"FIRST_NAME" VARCHAR2(50),
				"LAST_NAME" VARCHAR2(50),
				"SALARY" NUMBER(10,2),
				"HIRE_DATE" DATE DEFAULT SYSDATE,
				"IS_ACTIVE" NUMBER(1),
				"NOTES" CLOB,
				"PHOTO" BLOB,
				"CREATED_AT" TIMESTAMP(6)
			) TABLESPACE "USERS" PCTFREE 10;
		`;

		const result = convertOracleDDLToMySQL(oracleDDL);

		// Проверяем ключевые конвертации
		expect(result).toContain("CREATE TABLE employees");
		expect(result).toContain("employee_id BIGINT NOT NULL AUTO_INCREMENT");
		expect(result).toContain("first_name VARCHAR(50)");
		expect(result).toContain("last_name VARCHAR(50)");
		expect(result).toContain("salary DECIMAL(10,2)");
		expect(result).toContain("hire_date DATETIME");
		expect(result).toContain("DEFAULT CURRENT_TIMESTAMP");
		expect(result).toContain("is_active TINYINT");
		expect(result).toContain("notes LONGTEXT");
		expect(result).toContain("photo LONGBLOB");
		expect(result).toContain("created_at DATETIME(6)");
		expect(result).toContain("ENGINE=InnoDB");
		expect(result).toContain("DEFAULT CHARSET=utf8mb4");

		// Проверяем удаление Oracle-специфичных параметров
		expect(result).not.toContain("TABLESPACE");
		expect(result).not.toContain("PCTFREE");
		expect(result).not.toContain("TESTUSER");
	});

	test("NUMBER(5) → INT (критично!)", () => {
		const oracleDDL = `CREATE TABLE t (col NUMBER(5));`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("INT");
		expect(result).not.toContain("SMALLINT");
	});

	test("NUMBER(10) → BIGINT (критично!)", () => {
		const oracleDDL = `CREATE TABLE t (col NUMBER(10));`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("BIGINT");
	});

	test("TIMESTAMP без параметров → DATETIME(6)", () => {
		const oracleDDL = `CREATE TABLE t (col TIMESTAMP);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("DATETIME(6)");
	});

	test("TIMESTAMP WITH TIME ZONE → DATETIME(6) + комментарий", () => {
		const oracleDDL = `CREATE TABLE t (col TIMESTAMP WITH TIME ZONE);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("DATETIME(6)");
	});

	test("EMPTY_BLOB() → x''", () => {
		const oracleDDL = `CREATE TABLE t (col BLOB DEFAULT EMPTY_BLOB());`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("x''");
	});

	test("JSON функции конвертируются", () => {
		const oracleDDL = `SELECT JSON_VALUE(data, '$.name') FROM t;`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("->>'$.name'");
	});

	test("INTERVAL DAY TO SECOND → BIGINT", () => {
		const oracleDDL = `CREATE TABLE t (col INTERVAL DAY TO SECOND);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("BIGINT");
	});

	test("BOOLEAN → TINYINT(1)", () => {
		const oracleDDL = `CREATE TABLE t (col BOOLEAN);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("TINYINT(1)");
	});

	test("SDO_GEOMETRY → GEOMETRY", () => {
		const oracleDDL = `CREATE TABLE t (col SDO_GEOMETRY);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("GEOMETRY");
	});

	test("ROWID → CHAR(18) с комментарием", () => {
		const oracleDDL = `CREATE TABLE t (col ROWID);`;
		const result = convertOracleDDLToMySQL(oracleDDL);
		expect(result).toContain("CHAR(18)");
	});
});
