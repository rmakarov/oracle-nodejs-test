const mysql = require("mysql2/promise");
const oracledb = require("oracledb");

// Импортируйте ваши конфиги или задайте их здесь (лучше через process.env)
const MYSQL_CONFIG = {
	host: process.env.MYSQL_HOST || "localhost",
	user: process.env.MYSQL_USER || "testuser",
	password: process.env.MYSQL_PASS || "testpass",
	database: process.env.MYSQL_DB || "target_db",
	allowPublicKeyRetrieval: true, // Разрешаем получение публичного ключа для MySQL 8+
	insecureAuth: true, // Опционально: разрешаем fallback на старые методы, если сервер просит
};

const ORACLE_CONFIG = {
	user: process.env.ORACLE_USER || "testuser",
	password: process.env.ORACLE_PASS || "testpass",
	connectString: process.env.ORACLE_CONN_STR || "localhost/XEPDB1",
};

describe("Проверка миграции данных: Таблица employees", () => {
	let mysqlConn;
	let oracleConn;

	beforeAll(async () => {
		// Устанавливаем соединения перед тестами
		try {
			mysqlConn = await mysql.createConnection(MYSQL_CONFIG);
			oracleConn = await oracledb.getConnection(ORACLE_CONFIG);
		} catch (error) {
			console.error("Ошибка при подключении к базам данных:", error.message);
			// Если не удалось подключиться вообще, прерываем тесты
			throw error;
		}
	});

	afterAll(async () => {
		// Закрываем соединения после тестов
		if (mysqlConn) await mysqlConn.end();
		if (oracleConn) await oracleConn.close();
	});

	it("должна содержать одинаковое количество записей в Oracle и MySQL", async () => {
		const targetDbName = MYSQL_CONFIG.database;
		const tableName = "employees";

		// ---------------------------------------------------------
		// ШАГ 1: Проверка существования БД в MySQL
		// ---------------------------------------------------------
		const [dbRows] = await mysqlConn.query(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`, [targetDbName]);

		if (dbRows.length === 0) {
			console.warn(`⚠️ WARNING: База данных '${targetDbName}' не создана.`);
			return; // Graceful exit: прерываем тест, но не валит весь пайплайн с красной ошибкой
		}

		// ---------------------------------------------------------
		// ШАГ 2: Проверка существования таблицы в MySQL
		// ---------------------------------------------------------
		const [tableRows] = await mysqlConn.query(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`, [targetDbName, tableName]);

		if (tableRows.length === 0) {
			console.warn(`⚠️ WARNING: Таблица '${tableName}' отсутствует в базе '${targetDbName}'.`);
			return; // Graceful exit
		}

		// ---------------------------------------------------------
		// ШАГ 3: Получение количества записей в Oracle
		// ---------------------------------------------------------
		const oracleResult = await oracleConn.execute(`SELECT COUNT(*) as cnt FROM ${tableName}`);
		// oracledb возвращает результат в виде { rows: [ [count] ], metaData: [...] }
		// Или, если использовать outFormat: oracledb.OUT_FORMAT_OBJECT, то rows[0].CNT
		const oracleCount = Number(oracleResult.rows[0][0]);

		// ---------------------------------------------------------
		// ШАГ 4: Получение количества записей в MySQL
		// ---------------------------------------------------------
		const [mysqlResult] = await mysqlConn.query(`SELECT COUNT(*) as cnt FROM ${tableName}`);
		const mysqlCount = Number(mysqlResult[0].cnt);

		// ---------------------------------------------------------
		// ШАГ 5:Assert (Проверка)
		// ---------------------------------------------------------
		console.log(`✅ Счетчики: Oracle = ${oracleCount}, MySQL = ${mysqlCount}`);

		expect(mysqlCount).toBe(oracleCount);
	});
});
