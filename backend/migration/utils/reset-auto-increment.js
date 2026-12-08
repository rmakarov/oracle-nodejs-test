const mysql = require("mysql2/promise");
const logger = require("./logger");

const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	charset: "utf8mb4",
	allowPublicKeyRetrieval: true,
	ssl: false,
};

const tables = ["departments", "employees", "salaries", "payouts"];

/**
 * После миграции данных из Oracle (где id уже есть),
 * нужно обновить счётчик AUTO_INCREMENT в MySQL,
 * чтобы новые записи не конфликтовали с существующими.
 */
async function resetAutoIncrement() {
	let connection;

	try {
		connection = await mysql.createConnection(mysqlConfig);

		for (const table of tables) {
			// Получаем максимальный id в таблице
			const [rows] = await connection.query(`SELECT MAX(id) AS max_id FROM ${table}`);

			const maxId = rows[0].max_id;

			if (maxId !== null) {
				// Устанавливаем AUTO_INCREMENT = max_id + 1
				await connection.query(`ALTER TABLE ${table} AUTO_INCREMENT = ${maxId + 1}`);
				logger.info(`🔄 ${table}: AUTO_INCREMENT установлен в ${maxId + 1}`);
			} else {
				logger.info(`⚠️  ${table}: таблица пустая, AUTO_INCREMENT не изменён`);
			}
		}

		logger.success("✅ Счётчики AUTO_INCREMENT обновлены");
	} catch (error) {
		logger.error("Ошибка обновления AUTO_INCREMENT:", error);
		throw error;
	} finally {
		if (connection) await connection.end();
	}
}

module.exports = { resetAutoIncrement };
