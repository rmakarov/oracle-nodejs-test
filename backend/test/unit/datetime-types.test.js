const { convertTypes, convertFunctions } = require("../../migration/tools/converters/datetime-types");

describe("convertTypes", () => {
	test("DATE → DATETIME с комментарием", () => {
		const result = convertTypes("col DATE");
		expect(result).toContain("DATETIME");
		expect(result).toContain("⚠️");
		expect(result).toContain("Oracle DATE = дата+время");
	});

	test("TIMESTAMP(p) где p≤6 → DATETIME(p)", () => {
		const result = convertTypes("col TIMESTAMP(3)");
		expect(result).toContain("DATETIME(3)");
	});

	test("TIMESTAMP(p) где p>6 → DATETIME(6) с комментарием", () => {
		const result = convertTypes("col TIMESTAMP(9)");
		expect(result).toContain("DATETIME(6)");
		expect(result).toContain("⚠️");
		expect(result).toContain("7-9 знак отбрасывается");
	});

	test("TIMESTAMP без параметров → DATETIME(6) с комментарием", () => {
		const result = convertTypes("col TIMESTAMP");
		expect(result).toContain("DATETIME(6)");
		expect(result).toContain("⚠️");
		expect(result).toContain("TIMESTAMP(6)");
	});

	test("TIMESTAMP WITH TIME ZONE → DATETIME(6) с комментарием", () => {
		const result = convertTypes("col TIMESTAMP WITH TIME ZONE");
		expect(result).toContain("DATETIME(6)");
		expect(result).toContain("⚠️");
		expect(result).toContain("зона в отдельном столбце");
	});

	test("TIMESTAMP(p) WITH TIME ZONE → DATETIME(p) с комментарием", () => {
		const result = convertTypes("col TIMESTAMP(3) WITH TIME ZONE");
		expect(result).toContain("DATETIME(3)");
		expect(result).toContain("зона");
	});

	test("TIMESTAMP WITH LOCAL TIME ZONE → DATETIME(6) с комментарием", () => {
		const result = convertTypes("col TIMESTAMP WITH LOCAL TIME ZONE");
		expect(result).toContain("DATETIME(6)");
		expect(result).toContain("⚠️");
	});

	test("INTERVAL YEAR TO MONTH → INT с комментарием", () => {
		const result = convertTypes("col INTERVAL YEAR TO MONTH");
		expect(result).toContain("INT");
		expect(result).toContain("⚠️");
		expect(result).toContain("месяцы");
	});

	test("INTERVAL DAY TO SECOND → BIGINT с комментарием", () => {
		const result = convertTypes("col INTERVAL DAY TO SECOND");
		expect(result).toContain("BIGINT");
		expect(result).toContain("⚠️");
		expect(result).toContain("микросекунды");
		expect(result).toContain("Не TIME");
	});

	test("INTERVAL DAY(p) TO SECOND(s) где s≤6 → BIGINT", () => {
		const result = convertTypes("col INTERVAL DAY(3) TO SECOND(6)");
		expect(result).toContain("BIGINT");
	});

	test("INTERVAL DAY(p) TO SECOND(s) где s>6 → DECIMAL(30,9)", () => {
		const result = convertTypes("col INTERVAL DAY(3) TO SECOND(9)");
		expect(result).toContain("DECIMAL(30,9)");
	});
});

describe("convertFunctions", () => {
	test("DEFAULT SYSDATE → DEFAULT CURRENT_TIMESTAMP", () => {
		const result = convertFunctions("col DATE DEFAULT SYSDATE");
		expect(result).toContain("DEFAULT CURRENT_TIMESTAMP");
	});

	test("DEFAULT SYSTIMESTAMP → DEFAULT CURRENT_TIMESTAMP(6)", () => {
		const result = convertFunctions("col TIMESTAMP DEFAULT SYSTIMESTAMP");
		expect(result).toContain("DEFAULT CURRENT_TIMESTAMP(6)");
	});

	test("SYSDATE в выражении → NOW() с комментарием", () => {
		const result = convertFunctions("WHERE created_at > SYSDATE");
		expect(result).toContain("NOW()");
		expect(result).toContain("⚠️");
	});

	test("SYSTIMESTAMP → NOW(6) с комментарием", () => {
		const result = convertFunctions("col SYSTIMESTAMP");
		expect(result).toContain("NOW(6)");
		expect(result).toContain("⚠️");
	});
});
