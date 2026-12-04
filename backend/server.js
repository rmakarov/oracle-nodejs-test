const express = require("express");
const oracledb = require("oracledb");

const app = express();
// Используем переменную окружения для порта, чтобы в CI/CD можно было её переопределить
const PORT = process.env.PORT || 3000;

const dbConfig = {
	user: process.env.DB_USER || "testuser",
	password: process.env.DB_PASSWORD || "testpass",
	connectString: process.env.DB_CONNECT_STRING || "localhost:1521/XEPDB1",
};

app.get("/employees", async (req, res) => {
	let connection;
	try {
		connection = await oracledb.getConnection(dbConfig);

		const result = await connection.execute(
			`SELECT 
    e.id, 
    e.name, 
    e.role, 
    d.name AS department_name,
    d.location AS department_location
    FROM employees e
    LEFT JOIN departments d ON e.department_id = d.id
    ORDER BY e.id`,
			[],
			{ outFormat: oracledb.OUT_FORMAT_OBJECT },
		);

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
