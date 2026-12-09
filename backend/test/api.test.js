const request = require("supertest");
const app = require("../server"); // Импортируем наше Express-приложение

describe("Oracle Database Integration", () => {
	it("должен возвращать список сотрудников из БД", async () => {
		const response = await request(app).get("/employees");

		// Проверяем, что запрос успешен
		expect(response.statusCode).toBe(200);

		// Проверяем, что вернулся массив из 100 элементов
		expect(response.body).toHaveLength(100);

		// Проверяем данные первого сотрудника
		expect(response.body[0]).toMatchObject({
			ID: expect.any(Number),
			NAME: expect.any(String),
			ROLE: expect.any(String),
			DEPARTMENT_NAME: expect.any(String),
		});
	});
});
