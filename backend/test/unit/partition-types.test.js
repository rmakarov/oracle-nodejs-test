const { convertPartitioning } = require("../../migration/tools/converters/partition-types");

describe("convertPartitioning", () => {
	test("RANGE по дате → RANGE COLUMNS + TO_DATE → строка", () => {
		const input = `CREATE TABLE t (
			id INT, d DATE, PRIMARY KEY (id, d)
		) PARTITION BY RANGE (d) (
			PARTITION p1 VALUES LESS THAN (TO_DATE('2020-01-01','YYYY-MM-DD')),
			PARTITION p2 VALUES LESS THAN (MAXVALUE)
		);`;
		const output = convertPartitioning(input);
		expect(output).toContain("RANGE COLUMNS (d)");
		expect(output).toContain("VALUES LESS THAN ('2020-01-01')");
		expect(output).not.toContain("TO_DATE");
		expect(output).toContain("ENGINE=InnoDB");
	});

	test("INTERVAL удаляется с предупреждением", () => {
		const input = `PARTITION BY RANGE (d) INTERVAL (NUMTOYMINTERVAL(1,'MONTH')) (PARTITION p0 VALUES LESS THAN (TO_DATE('2020-01-01','YYYY-MM-DD')));`;
		const warnSpy = jest.spyOn(console, "warn").mockImplementation();
		const output = convertPartitioning(input);
		expect(output).not.toContain("INTERVAL");
		expect(output).not.toContain("NUMTOYMINTERVAL");
		expect(warnSpy).toHaveBeenCalled();
		warnSpy.mockRestore();
	});

	test("TABLESPACE удаляется", () => {
		const input = `PARTITION BY RANGE (id) (PARTITION p1 VALUES LESS THAN (100) TABLESPACE ts1);`;
		const output = convertPartitioning(input);
		expect(output).not.toContain("TABLESPACE");
	});

	test("LIST со строками → LIST COLUMNS", () => {
		const input = `PARTITION BY LIST (region) (PARTITION p_east VALUES IN ('NY','MA'));`;
		const output = convertPartitioning(input);
		expect(output).toContain("LIST COLUMNS (region)");
	});

	test("HASH не меняется по синтаксису", () => {
		const input = `PARTITION BY HASH (id) PARTITIONS 8;`;
		const output = convertPartitioning(input);
		expect(output).toContain("PARTITION BY HASH (id) PARTITIONS 8");
	});

	test("ENGINE вставляется перед PARTITION BY", () => {
		const input = `CREATE TABLE t (id INT, PRIMARY KEY (id)) PARTITION BY RANGE (id) (PARTITION p1 VALUES LESS THAN (100));`;
		const output = convertPartitioning(input);
		expect(output).toMatch(/ENGINE=InnoDB[\s\S]*PARTITION BY/);
	});
});

describe("ensurePartitionKeyInPK", () => {
	test("добавляет колонку партиционирования в одиночный PK", () => {
		const input = `CREATE TABLE orders (
			id INT,
			order_date DATE,
			amount DECIMAL(10,2),
			PRIMARY KEY (id)
		) PARTITION BY RANGE (order_date) (
			PARTITION p1 VALUES LESS THAN ('2023-01-01')
		);`;

		const output = convertPartitioning(input);
		expect(output).toContain("PRIMARY KEY (id, order_date)");
		expect(output).not.toMatch(/PRIMARY\s+KEY\s*\(id\)/);
	});

	test("добавляет колонку в составной PK", () => {
		const input = `CREATE TABLE logs (
			id INT,
			user_id INT,
			created_at TIMESTAMP,
			PRIMARY KEY (id, user_id)
		) PARTITION BY RANGE (created_at) (
			PARTITION p1 VALUES LESS THAN ('2023-01-01')
		);`;

		const output = convertPartitioning(input);
		expect(output).toContain("PRIMARY KEY (id, user_id, created_at)");
	});

	test("не дублирует колонку, если она уже в PK", () => {
		const input = `CREATE TABLE t (
			id INT,
			d DATE,
			PRIMARY KEY (id, d)
		) PARTITION BY RANGE (d) (
			PARTITION p1 VALUES LESS THAN ('2023-01-01')
		);`;

		const output = convertPartitioning(input);
		expect(output).toContain("PRIMARY KEY (id, d)");
		const pkMatch = output.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
		const cols = pkMatch[1].split(",").map((c) => c.trim().toUpperCase());
		expect(cols.filter((c) => c === "D").length).toBe(1);
	});

	test("извлекает колонку из выражения YEAR(col) и добавляет в PK", () => {
		const input = `CREATE TABLE t (
			id INT,
			order_date DATE,
			PRIMARY KEY (id)
		) PARTITION BY RANGE (YEAR(order_date)) (
			PARTITION p1 VALUES LESS THAN (2023)
		);`;

		const output = convertPartitioning(input);
		expect(output).toContain("PRIMARY KEY (id, order_date)");
		expect(output).toContain("PARTITION BY RANGE (YEAR(order_date))");
		expect(output).not.toContain("RANGE COLUMNS");
	});

	test("предупреждает, если PK не найден", () => {
		const input = `CREATE TABLE t (
			id INT,
			d DATE
		) PARTITION BY RANGE (d) (
			PARTITION p1 VALUES LESS THAN ('2023-01-01')
		);`;

		const warnSpy = jest.spyOn(console, "warn").mockImplementation();
		convertPartitioning(input);
		expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("PRIMARY KEY не найден"));
		warnSpy.mockRestore();
	});
});
