-- 1. Переключаемся на нашего прикладного пользователя (он уже создан благодаря APP_USER в docker-compose)
CONNECT testuser/testpass@XEPDB1;

-- 2. Теперь таблица создастся именно в схеме testuser
CREATE TABLE employees (
    id NUMBER PRIMARY KEY,
    name VARCHAR2(50),
    role VARCHAR2(50)
);

-- 3. Наполняем данными
INSERT INTO employees VALUES (1, 'Иван', 'Backend Developer');
INSERT INTO employees VALUES (2, 'Мария', 'QA Engineer');
INSERT INTO employees VALUES (3, 'Алексей', 'Frontend Developer');

COMMIT;

-- 4. Проверочный вывод, который мы увидим в логах Docker
SELECT 'SUCCESS: Table employees created and populated for testuser!' AS status FROM dual;