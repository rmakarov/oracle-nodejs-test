const { convertTriggerDDL } = require("../../migration/tools/converters/trigger-converter");

describe("trigger-converter", () => {
	it("конвертирует BEFORE INSERT с :NEW и NVL", () => {
		const ddl = `CREATE OR REPLACE EDITIONABLE TRIGGER "TESTUSER"."BI_EMP_HIRE"
BEFORE INSERT ON employees FOR EACH ROW
BEGIN
    :NEW.hire_date := NVL(:NEW.hire_date, SYSDATE);
END;
ALTER TRIGGER "TESTUSER"."BI_EMP_HIRE" ENABLE`;

		const { statements, warnings } = convertTriggerDDL(ddl);
		expect(statements).toHaveLength(1);
		expect(statements[0]).toContain("SET NEW.hire_date = COALESCE(NEW.hire_date, NOW())");
		expect(statements[0]).not.toContain(":NEW");
		expect(statements[0]).not.toContain("SYSDATE");
		expect(statements[0]).not.toContain("EDITIONABLE");
		expect(statements[0]).not.toContain("ALTER TRIGGER");
	});

	it("конвертирует RAISE_APPLICATION_ERROR → SIGNAL", () => {
		const ddl = `CREATE TRIGGER bs BEFORE INSERT ON salaries FOR EACH ROW
WHEN (NEW.base_salary < 0) BEGIN
    RAISE_APPLICATION_ERROR(-20001, 'Зарплата не может быть отрицательной');
END;`;

		const { statements } = convertTriggerDDL(ddl);
		expect(statements[0]).toContain("SIGNAL SQLSTATE '45000'");
		// WHEN теперь обёрнут в IF внутри тела (MySQL не поддерживает WHEN в заголовке)
		expect(statements[0]).toContain("IF NEW.base_salary < 0 THEN");
		expect(statements[0]).toContain("END IF;");
	});

	it("разбивает INSERT OR UPDATE на два триггера", () => {
		const ddl = `CREATE TRIGGER au AFTER INSERT OR UPDATE ON employees FOR EACH ROW BEGIN NULL; END;`;
		const { statements } = convertTriggerDDL(ddl);
		expect(statements).toHaveLength(2);
		expect(statements[0]).toContain("AFTER INSERT");
		expect(statements[1]).toContain("AFTER UPDATE");
	});

	it("пропускает INSTEAD OF с warning", () => {
		const ddl = `CREATE TRIGGER iv INSTEAD OF INSERT ON v FOR EACH ROW BEGIN NULL; END;`;
		const { statements, warnings } = convertTriggerDDL(ddl);
		expect(statements).toHaveLength(0);
		expect(warnings.some((w) => w.includes("INSTEAD OF"))).toBe(true);
	});

	it("конвертирует seq.NEXTVAL → nextval('seq')", () => {
		const ddl = `CREATE TRIGGER ai AFTER INSERT ON employees FOR EACH ROW BEGIN
    INSERT INTO audit_log (id) VALUES (emp_audit_seq.NEXTVAL);
END;`;
		const { statements } = convertTriggerDDL(ddl);
		expect(statements[0]).toContain("nextval('emp_audit_seq')");
	});
});
