const net = require("net");
const mysql = require("mysql2/promise");
const { MYSQL_CONFIG, ORACLE_CONFIG } = require("./db-config");

/**
 * Проверка: доступен ли хост:порт
 */
function isPortOpen(host, port, timeoutMs = 5000) {
	return new Promise((resolve) => {
		const socket = new net.Socket();

		socket.setTimeout(timeoutMs);
		socket.on("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.on("timeout", () => {
			socket.destroy();
			resolve(false);
		});
		socket.on("error", () => {
			resolve(false);
		});

		socket.connect(port, host);
	});
}

module.exports = async function () {
	console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
	console.log("🔍 GLOBAL SETUP: Проверка окружения БД...");
	console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

	console.log("🔌 Проверка доступности БД...");

	const mysqlPort = MYSQL_CONFIG.port || 3306;
	const oraclePort = ORACLE_CONFIG.connectString?.split(":")[1]?.split("/")[0] || 1521;
	const oracleHost = ORACLE_CONFIG.connectString?.split(":")[0]?.split("@")[1] || "localhost";

	const mysqlAvailable = await isPortOpen("localhost", mysqlPort);
	const oracleAvailable = await isPortOpen(oracleHost, oraclePort);

	if (!mysqlAvailable) {
		console.error(`\n❌ MySQL порт ${mysqlPort} недоступен`);
		console.error("   → Запустите: docker compose up -d");
		process.exit(1);
	}
	console.log(`   ✅ MySQL порт ${mysqlPort} доступен`);

	if (!oracleAvailable) {
		console.error(`\n❌ Oracle порт ${oraclePort} недоступен`);
		console.error("   → Запустите: docker compose up -d");
		console.error("   → Oracle запускается дольше (~2 минуты), подождите");
		process.exit(1);
	}
	console.log(`   ✅ Oracle порт ${oraclePort} доступен`);

	// Проверка подключения
	console.log("\n🔗 Проверка подключения к БД...");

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
