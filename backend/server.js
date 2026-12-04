const express = require("express");
const oracledb = require("oracledb");

const app = express();
// Используем переменную окружения для порта, чтобы в CI/CD можно было её переопределить
const PORT = process.env.PORT || 3000;

const dbConfig = {
	user: "testuser",
	password: "testpass",
	connectString: "localhost:1521/XEPDB1",
};

app.get("/employees", async (req, res) => {
	let connection;
	try {
		connection = await oracledb.getConnection(dbConfig);

		const result = await connection.execute("SELECT id, name, role FROM employees", [], { outFormat: oracledb.OUT_FORMAT_OBJECT });

		res.json(result.rows);
	} catch (err) {
		console.error("Ошибка работы с БД:", err);
		res.status(500).json({ error: "Database connection failed" });
	} finally {
		if (connection) {
			try {
				await connection.close();
			} catch (err) {
				console.error("Ошибка закрытия соединения:", err);
			}
		}
	}
});

// 1. ЭКСПОРТИРУЕМ app, чтобы Supertest мог его использовать в тестах
module.exports = app;

// 2. Запускаем сервер ТОЛЬКО если файл запущен напрямую (node server.js),
// а не импортирован через require() в тестах.
if (require.main === module) {
	app.listen(PORT, () => {
		console.log(`🚀 Server is running on http://localhost:${PORT}`);
		console.log(`👉 Try to open: http://localhost:${PORT}/employees`);
	});
}
