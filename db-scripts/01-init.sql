-- Переключаемся на нашего прикладного пользователя
CONNECT testuser/testpass@XEPDB1;

-- 1. Создаем таблицу отделов
CREATE TABLE departments (
    id NUMBER PRIMARY KEY,
    name VARCHAR2(100) NOT NULL,
    location VARCHAR2(100)
);

-- 2. Создаем таблицу сотрудников с ссылкой на отдел
CREATE TABLE employees (
    id NUMBER PRIMARY KEY,
    name VARCHAR2(50) NOT NULL,
    role VARCHAR2(50),
    department_id NUMBER,  -- Внешний ключ на departments
    CONSTRAINT fk_department 
        FOREIGN KEY (department_id) 
        REFERENCES departments(id)
);

-- 3. Наполняем отделами
INSERT INTO departments VALUES (1, 'Backend Development', 'Москва');
INSERT INTO departments VALUES (2, 'QA Department', 'Санкт-Петербург');
INSERT INTO departments VALUES (3, 'Frontend Development', 'Казань');

-- 4. Наполняем сотрудниками (теперь с указанием отдела)
INSERT INTO employees VALUES (1, 'Иван', 'Backend Developer', 1);
INSERT INTO employees VALUES (2, 'Мария', 'QA Engineer', 2);
INSERT INTO employees VALUES (3, 'Алексей', 'Frontend Developer', 3);

COMMIT;

-- 5. Проверочный вывод
SELECT 'SUCCESS: Tables created with relationships!' AS status FROM dual;