const mysql = require("mysql2/promise");
const { MYSQL_CONFIG } = require("./db-config");

module.exports = async function () {
	console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
	console.log("🔍 GLOBAL SETUP: Проверка окружения БД...");
	console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

	let conn;
	try {
		const rootConfig = { ...MYSQL_CONFIG, database: undefined };
		conn = await mysql.createConnection(rootConfig);

		// Проверка БД
		const [dbRows] = await conn.query(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`, [MYSQL_CONFIG.database]);

		if (dbRows.length === 0) {
			throw new Error(`❌ База данных '${MYSQL_CONFIG.database}' не существует! Запустите миграцию схемы.`);
		}

		// Проверка таблиц
		const requiredTables = ["employees", "salaries"];
		const [tableRows] = await conn.query(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?)`, [MYSQL_CONFIG.database, requiredTables]);

		const foundTables = tableRows.map((row) => row.TABLE_NAME);
		const missingTables = requiredTables.filter((t) => !foundTables.includes(t));

		if (missingTables.length > 0) {
			throw new Error(`❌ Отсутствуют таблицы: ${missingTables.join(", ")}. Запустите миграцию схемы.`);
		}

		console.log(`✅ БД '${MYSQL_CONFIG.database}' и таблицы [${requiredTables.join(", ")}] существуют.\n`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	} finally {
		if (conn) await conn.end();
	}
};
