const oracledb = require("oracledb");
const logger = require("./logger");

// Конфигурация Oracle (можно вынести в .env)
const oracleConfig = {
	user: "testuser",
	password: "testpass",
	connectString: "localhost:1521/XEPDB1",
};

/**
 * Генератор для потокового чтения данных из Oracle
 * @param {string} query - SQL запрос
 * @param {number} batchSize - размер батча (по умолчанию 1000)
 * @yields {Array} массив строк
 */
async function* streamOracleData(query, batchSize = 1000) {
	let connection;

	try {
		logger.info("🔌 Подключение к Oracle для чтения...");
		connection = await oracledb.getConnection(oracleConfig);

		// Используем resultSet для потокового чтения
		const result = await connection.execute(query, [], {
			resultSet: true,
			prefetchRows: batchSize,
			outFormat: oracledb.OUT_FORMAT_OBJECT, // Возвращаем объекты, а не массивы
		});

		const resultSet = result.resultSet;
		let totalRows = 0;
		let batchNumber = 0;

		try {
			let rows;
			while ((rows = await resultSet.getRows(batchSize)).length > 0) {
				batchNumber++;
				totalRows += rows.length;
				logger.info(`📦 Батч #${batchNumber}: прочитано ${rows.length} записей (всего: ${totalRows})`);
				yield rows;
			}
		} finally {
			await resultSet.close();
		}

		logger.success(`✅ Чтение завершено. Всего записей: ${totalRows}`);
	} catch (error) {
		logger.error("Ошибка при чтении из Oracle:", error);
		throw error;
	} finally {
		if (connection) {
			await connection.close();
			logger.info("🔌 Соединение с Oracle закрыто");
		}
	}
}

module.exports = { streamOracleData };
