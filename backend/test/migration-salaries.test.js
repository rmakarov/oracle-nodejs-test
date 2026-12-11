const mysql = require("mysql2/promise");
const oracledb = require("oracledb");
const { MYSQL_CONFIG, ORACLE_CONFIG } = require("./db-config");

describe("Проверка миграции данных: Таблица salaries", () => {
	let mysqlConn;
	let oracleConn;
	const tableName = "salaries";

	beforeAll(async () => {
		console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
		console.log(`📊 Тестирование таблицы: ${tableName}`);
		console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

		mysqlConn = await mysql.createConnection(MYSQL_CONFIG);
		oracleConn = await oracledb.getConnection(ORACLE_CONFIG);
	});

	afterAll(async () => {
		if (mysqlConn) await mysqlConn.end();
		if (oracleConn) await oracleConn.close();
	});

	it("должна содержать одинаковое количество записей в Oracle и MySQL", async () => {
		const oracleResult = await oracleConn.execute(`SELECT COUNT(*) as cnt FROM ${tableName}`);
		const oracleCount = Number(oracleResult.rows[0][0]);

		const [mysqlResult] = await mysqlConn.query(`SELECT COUNT(*) as cnt FROM ${tableName}`);
		const mysqlCount = Number(mysqlResult[0].cnt);

		console.log(`✅ Счетчики ${tableName}: Oracle = ${oracleCount}, MySQL = ${mysqlCount}`);
		expect(mysqlCount).toBe(oracleCount);
	});

	it("должна иметь совпадающие значения base_salary для выборочных записей (безопасная выборка)", async () => {
		const [countResult] = await mysqlConn.query(`SELECT COUNT(*) as cnt FROM ${tableName}`);
		const totalCount = Number(countResult[0].cnt);

		if (totalCount === 0) {
			console.warn("⚠️ Таблица пуста, выборочная проверка невозможна.");
			return;
		}

		const limit = Math.min(3, totalCount);

		const [sampleRows] = await mysqlConn.query(`SELECT id, base_salary FROM ${tableName} ORDER BY id ASC LIMIT ?`, [limit]);

		for (const row of sampleRows) {
			const oracleRes = await oracleConn.execute(`SELECT base_salary FROM ${tableName} WHERE id = :id`, { id: row.id }, { outFormat: oracledb.OUT_FORMAT_OBJECT });

			const oracleSalary = Number(oracleRes.rows[0].BASE_SALARY);
			const mysqlSalary = Number(row.base_salary);

			expect(mysqlSalary).toBeCloseTo(oracleSalary, 2);
		}

		console.log(`✅ Выборочная проверка ${sampleRows.length} записей из ${totalCount} пройдена.`);
	});
});
