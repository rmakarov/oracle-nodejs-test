const { convertViewDDL } = require("../../migration/tools/converters/view-converter");

// Демо-DLL из 01-init.sql (то, что вернёт DBMS_METADATA.GET_DDL для v_emp_summary)
const ORACLE_DDL = `CREATE OR REPLACE FORCE EDITIONABLE VIEW "TESTUSER"."V_EMP_SUMMARY" ("EMPLOYEE_ID", "DISPLAY_NAME", "DEPARTMENT_NAME", "BASE_SALARY", "SNAPSHOT_DATE") AS SELECT e.id AS employee_id, e.name || ' (' || e.role || ')' AS display_name, NVL(d.name, 'Без отдела') AS department_name, NVL(s.base_salary, 0) AS base_salary, SYSDATE AS snapshot_date FROM employees e LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN salaries s ON s.employee_id = e.id`;

describe("view-converter", () => {
	let result;

	beforeAll(() => {
		result = convertViewDDL(ORACLE_DDL);
	});

	it("возвращает контракт { statements, warnings }", () => {
		expect(Array.isArray(result.statements)).toBe(true);
		expect(Array.isArray(result.warnings)).toBe(true);
		expect(result.statements).toHaveLength(1);
	});

	it("NVL → COALESCE", () => {
		expect(result.statements[0]).toContain("COALESCE(");
		expect(result.statements[0]).not.toMatch(/\bNVL\s*\(/i);
	});

	it("SYSDATE → NOW()", () => {
		expect(result.statements[0]).toContain("NOW()");
		expect(result.statements[0]).not.toMatch(/\bSYSDATE\b/i);
	});

	it("|| → CONCAT", () => {
		expect(result.statements[0]).toContain("CONCAT(");
		expect(result.statements[0]).not.toContain("||");
	});

	it("снимает префикс схемы, кавычки и FORCE/EDITIONABLE, приводит имя к lower_case", () => {
		expect(result.statements[0]).toMatch(/CREATE OR REPLACE VIEW v_emp_summary/i);
		expect(result.statements[0]).not.toMatch(/FORCE/i);
		expect(result.statements[0]).not.toMatch(/EDITIONABLE/i);
		expect(result.statements[0]).not.toMatch(/TESTUSER/i);
		expect(result.statements[0]).not.toContain('"');
	});

	it("оставляет предупреждение для CONNECT BY", () => {
		const ddl = `CREATE OR REPLACE VIEW v_tree AS SELECT id FROM employees START WITH id = 1 CONNECT BY PRIOR id = department_id`;
		const res = convertViewDDL(ddl);
		expect(res.warnings.some((w) => /CONNECT BY/i.test(w))).toBe(true);
	});

	it("оставляет предупреждение для ROWNUM", () => {
		const ddl = `CREATE OR REPLACE VIEW v_top AS SELECT * FROM employees WHERE ROWNUM <= 10`;
		const res = convertViewDDL(ddl);
		expect(res.warnings.some((w) => /ROWNUM/i.test(w))).toBe(true);
	});

	it("убирает WITH READ ONLY", () => {
		const ddl = `CREATE OR REPLACE VIEW v_ro AS SELECT id FROM employees WITH READ ONLY`;
		const res = convertViewDDL(ddl);
		expect(res.statements[0]).not.toContain("WITH READ ONLY");
	});
});
