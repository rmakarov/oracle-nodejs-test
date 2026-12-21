const { buildEmulationDDL } = require("../../migration/tools/converters/sequence-converter");

describe("sequence-emulation", () => {
	it("генерирует CREATE TABLE seq_state с DECIMAL(38,0)", () => {
		const stmts = buildEmulationDDL([{ name: "emp_audit_seq", increment: 1, min: 1, max: 1e28, cycle: false }]);
		expect(stmts[0]).toContain("DECIMAL(38,0)");
		expect(stmts[0]).toContain("seq_state");
	});

	it("генерирует INSERT с seed = min - increment", () => {
		const stmts = buildEmulationDDL([{ name: "emp_audit_seq", increment: 1, min: 1, max: 100, cycle: false }]);
		expect(stmts[1]).toContain("'emp_audit_seq'");
		expect(stmts[1]).toContain("0"); // 1 - 1
	});

	it("переписывает NEXTVAL и CURRVAL", () => {
		const { rewriteSeqRefs } = require("../../migration/tools/converters/sequence-converter");
		expect(rewriteSeqRefs("emp_audit_seq.NEXTVAL")).toBe("nextval('emp_audit_seq')");
		expect(rewriteSeqRefs("emp_audit_seq.CURRVAL")).toBe("currval('emp_audit_seq')");
	});
});
