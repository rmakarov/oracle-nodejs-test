# 1. Берем официальный образ Node.js версии 22 (как в GitHub Actions)
FROM node:22-alpine

# 2. Создаем рабочую папку внутри контейнера
WORKDIR /app

# 3. Копируем package.json и package-lock.json
COPY package*.json ./

# 4. Устанавливаем зависимости
RUN npm ci --only=production

# 5. Копируем исходный код приложения
COPY . .

# 6. Указываем порт, который будет слушать контейнер
EXPOSE 3000

# 7. Команда запуска приложения
CMD ["node", "server.js"]