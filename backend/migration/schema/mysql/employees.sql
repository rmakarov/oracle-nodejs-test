CREATE TABLE employees 
( id INT NOT NULL AUTO_INCREMENT, 
 name VARCHAR(100) NOT NULL, 
 role VARCHAR(100), 
 department_id INT, 
 hire_date DATETIME DEFAULT CURRENT_TIMESTAMP, 
 PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE employees ADD CONSTRAINT fk_emp_dept FOREIGN KEY (department_id) REFERENCES departments(id);