const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const swaggerJsdoc = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");

const app = express();
app.use(express.json()); // Парсим входящие JSON-запросы
app.use(cors());         // Разрешаем кросс-доменные запросы (CORS)

const PORT = 3000;

// Секретные ключи для подписи токенов (в продакшене хранить в переменных окружения!)
const ACCESS_SECRET = "access_secret_key_2025";
const REFRESH_SECRET = "refresh_secret_key_2025";

// Время жизни токенов
const ACCESS_EXPIRES_IN = "15m";  // Access-токен живёт 15 минут
const REFRESH_EXPIRES_IN = "7d";  // Refresh-токен живёт 7 дней

// Хранилище в памяти (имитация базы данных)
const users = [];          // Список всех пользователей
const products = [];       // Список всех товаров
const refreshTokens = new Set(); // Множество активных refresh-токенов
let userIdCounter = 1;     // Счётчик для генерации ID пользователей
let productIdCounter = 1;  // Счётчик для генерации ID товаров

// НАСТРОЙКА SWAGGER

const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "ShopApp API",
      version: "1.0.0",
      description:
        "REST API интернет-магазина. Поддерживает аутентификацию через JWT (access + refresh токены) и систему ролей RBAC (user / seller / admin).",
    },
    servers: [{ url: `http://localhost:${PORT}`, description: "Локальный сервер" }],
    components: {
      // Схема авторизации через Bearer-токен
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      // Переиспользуемые схемы данных
      schemas: {
        User: {
          type: "object",
          properties: {
            id: { type: "string", example: "1" },
            email: { type: "string", example: "ivan@example.com" },
            first_name: { type: "string", example: "Иван" },
            last_name: { type: "string", example: "Иванов" },
            role: { type: "string", enum: ["user", "seller", "admin"], example: "user" },
            blocked: { type: "boolean", example: false },
          },
        },
        Product: {
          type: "object",
          properties: {
            id: { type: "string", example: "1" },
            title: { type: "string", example: "Ноутбук Lenovo" },
            category: { type: "string", example: "Электроника" },
            description: { type: "string", example: "Мощный ноутбук для работы" },
            price: { type: "number", example: 75000 },
          },
        },
        TokenPair: {
          type: "object",
          properties: {
            accessToken: { type: "string", example: "eyJhbGci..." },
            refreshToken: { type: "string", example: "eyJhbGci..." },
          },
        },
        Error: {
          type: "object",
          properties: {
            error: { type: "string", example: "Описание ошибки" },
          },
        },
      },
    },
  },
  apis: ["./index.js"], // Файлы, из которых swagger-jsdoc считывает JSDoc-аннотации
};

// Генерируем спецификацию OpenAPI из JSDoc-комментариев
const swaggerSpec = swaggerJsdoc(swaggerOptions);

// Подключаем Swagger UI по адресу /api-docs с кастомной стилизацией
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customCss: `
    .swagger-ui .topbar { background: #1a1917; }
    .swagger-ui .topbar-wrapper img { content: url(''); }
    .swagger-ui .info .title { font-family: Georgia, serif; }
  `,
  customSiteTitle: "ShopApp API Docs",
}));

// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ ТОКЕНОВ 

/**
 * Генерирует краткосрочный access-токен для пользователя.
 * Содержит: ID, email и роль пользователя.
 */
function generateAccessToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES_IN }
  );
}

/**
 * Генерирует долгосрочный refresh-токен для пользователя.
 * Используется для получения новой пары токенов без повторного логина.
 */
function generateRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    REFRESH_SECRET,
    { expiresIn: REFRESH_EXPIRES_IN }
  );
}

// MIDDLEWARE 

// Middleware аутентификации.
 
function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  // Проверяем формат заголовка: должен быть "Bearer <токен>"
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Missing or invalid Authorization header" });
  }

  try {
    // Верифицируем токен и сохраняем payload в req.user
    const payload = jwt.verify(token, ACCESS_SECRET);
    req.user = payload;
    next();
  } catch {
    // Токен недействителен или истёк
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

//Фабрика middleware для проверки роли пользователя (RBAC).

function roleMiddleware(allowedRoles) {
  return (req, res, next) => {
    // Проверяем, что роль пользователя входит в список разрешённых
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };
}

// МАРШРУТЫ АУТЕНТИФИКАЦИИ 

/**
 * @swagger
 * tags:
 *   - name: Auth
 *     description: Аутентификация и управление токенами
 *   - name: Products
 *     description: Управление товарами
 *   - name: Users
 *     description: Управление пользователями (только admin)
 */

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Регистрация нового пользователя
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, first_name, last_name, password]
 *             properties:
 *               email:
 *                 type: string
 *                 example: ivan@example.com
 *               first_name:
 *                 type: string
 *                 example: Иван
 *               last_name:
 *                 type: string
 *                 example: Иванов
 *               password:
 *                 type: string
 *                 example: qwerty123
 *               role:
 *                 type: string
 *                 enum: [user, seller, admin]
 *                 example: user
 *     responses:
 *       201:
 *         description: Пользователь успешно создан
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       400:
 *         description: Отсутствуют обязательные поля
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: Email уже занят
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// POST /api/auth/register — регистрация нового пользователя
app.post("/api/auth/register", async (req, res) => {
  const { email, first_name, last_name, password, role } = req.body;

  // Проверяем наличие всех обязательных полей
  if (!email || !password || !first_name || !last_name) {
    return res.status(400).json({ error: "email, first_name, last_name and password are required" });
  }

  // Проверяем уникальность email
  if (users.find(u => u.email === email)) {
    return res.status(409).json({ error: "email already exists" });
  }

  // Хешируем пароль с солью (10 раундов) перед сохранением
  const passwordHash = await bcrypt.hash(password, 10);

  // Создаём объект нового пользователя
  const user = {
    id: String(userIdCounter++),
    email, first_name, last_name, passwordHash,
    role: role || "user", // По умолчанию роль — "user"
    blocked: false,       // Новый аккаунт не заблокирован
  };

  users.push(user);

  // Возвращаем данные без хеша пароля
  res.status(201).json({ id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, role: user.role });
});

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Вход в систему
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 example: ivan@example.com
 *               password:
 *                 type: string
 *                 example: qwerty123
 *     responses:
 *       200:
 *         description: Успешный вход, возвращает пару токенов
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TokenPair'
 *       401:
 *         description: Неверные учётные данные
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Аккаунт заблокирован
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// POST /api/auth/login — вход в систему, возвращает пару токенов
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  // Проверяем наличие обязательных полей
  if (!email || !password) {
    return res.status(400).json({ error: "email and password are required" });
  }

  // Ищем пользователя по email
  const user = users.find(u => u.email === email);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });

  // Проверяем, не заблокирован ли аккаунт
  if (user.blocked) return res.status(403).json({ error: "Account is blocked" });

  // Сравниваем введённый пароль с хешем в базе
  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) return res.status(401).json({ error: "Invalid credentials" });

  // Генерируем пару токенов и сохраняем refresh-токен
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  refreshTokens.add(refreshToken);

  res.json({ accessToken, refreshToken });
});

/**
 * @swagger
 * /api/auth/refresh:
 *   post:
 *     summary: Обновление пары токенов
 *     description: Принимает refresh-токен и возвращает новую пару access + refresh. Старый refresh-токен при этом инвалидируется (ротация).
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken:
 *                 type: string
 *                 example: eyJhbGci...
 *     responses:
 *       200:
 *         description: Новая пара токенов
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TokenPair'
 *       401:
 *         description: Невалидный или истёкший refresh-токен
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// POST /api/auth/refresh — ротация токенов: старый refresh → новая пара
app.post("/api/auth/refresh", (req, res) => {
  const { refreshToken } = req.body;

  if (!refreshToken) return res.status(400).json({ error: "refreshToken is required" });

  // Проверяем, что токен есть в белом списке активных токенов
  if (!refreshTokens.has(refreshToken)) return res.status(401).json({ error: "Invalid refresh token" });

  try {
    // Верифицируем подпись и срок действия refresh-токена
    const payload = jwt.verify(refreshToken, REFRESH_SECRET);

    // Убеждаемся, что пользователь ещё существует
    const user = users.find(u => u.id === payload.sub);
    if (!user) return res.status(401).json({ error: "User not found" });

    // Инвалидируем использованный refresh-токен (предотвращаем повторное использование)
    refreshTokens.delete(refreshToken);

    // Выпускаем новую пару токенов
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    refreshTokens.add(newRefreshToken);

    res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch {
    // Токен подделан или истёк
    return res.status(401).json({ error: "Invalid or expired refresh token" });
  }
});

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Получить текущего пользователя
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Данные авторизованного пользователя
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       401:
 *         description: Не авторизован
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// GET /api/auth/me — возвращает профиль текущего авторизованного пользователя
app.get("/api/auth/me", authMiddleware, (req, res) => {
  // ID пользователя берём из payload access-токена (поле sub)
  const user = users.find(u => u.id === req.user.sub);
  if (!user) return res.status(404).json({ error: "User not found" });

  // Возвращаем профиль без чувствительных данных (хеш пароля не включаем)
  res.json({ id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, role: user.role });
});

// ========== МАРШРУТЫ УПРАВЛЕНИЯ ПОЛЬЗОВАТЕЛЯМИ ==========

/**
 * @swagger
 * /api/users:
 *   get:
 *     summary: Получить список всех пользователей
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Массив пользователей
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/User'
 *       403:
 *         description: Доступ запрещён (нужна роль admin)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// GET /api/users — получить всех пользователей (только для администраторов)
app.get("/api/users", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  // Возвращаем список пользователей без хешей паролей
  res.json(users.map(u => ({ id: u.id, email: u.email, first_name: u.first_name, last_name: u.last_name, role: u.role, blocked: u.blocked })));
});

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Получить пользователя по ID
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     responses:
 *       200:
 *         description: Пользователь найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       404:
 *         description: Пользователь не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   put:
 *     summary: Обновить данные пользователя
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email:
 *                 type: string
 *               first_name:
 *                 type: string
 *               last_name:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [user, seller, admin]
 *     responses:
 *       200:
 *         description: Пользователь обновлён
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       404:
 *         description: Пользователь не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   delete:
 *     summary: Заблокировать пользователя
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     responses:
 *       200:
 *         description: Пользователь заблокирован
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: User blocked
 *                 id:
 *                   type: string
 *                   example: "1"
 *       404:
 *         description: Пользователь не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// GET /api/users/:id — найти пользователя по его ID (только для администраторов)
app.get("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, role: user.role, blocked: user.blocked });
});

// PUT /api/users/:id — обновить данные пользователя (только для администраторов)
app.put("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });

  const { email, first_name, last_name, role } = req.body;

  // Обновляем только те поля, которые переданы в теле запроса
  if (email) user.email = email;
  if (first_name) user.first_name = first_name;
  if (last_name) user.last_name = last_name;
  if (role) user.role = role;

  res.json({ id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, role: user.role, blocked: user.blocked });
});

// DELETE /api/users/:id — заблокировать пользователя (soft-delete, только для администраторов)
app.delete("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });

  // Мягкое удаление: помечаем пользователя как заблокированного, не удаляя запись
  user.blocked = true;
  res.json({ message: "User blocked", id: user.id });
});

//  МАРШРУТЫ УПРАВЛЕНИЯ ТОВАРАМИ 

/**
 * @swagger
 * /api/products:
 *   get:
 *     summary: Получить список товаров
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Массив товаров
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Product'
 *       401:
 *         description: Не авторизован
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   post:
 *     summary: Создать новый товар
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, price]
 *             properties:
 *               title:
 *                 type: string
 *                 example: Ноутбук Lenovo
 *               category:
 *                 type: string
 *                 example: Электроника
 *               description:
 *                 type: string
 *                 example: Мощный ноутбук для работы
 *               price:
 *                 type: number
 *                 example: 75000
 *     responses:
 *       201:
 *         description: Товар создан
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Product'
 *       403:
 *         description: Нет прав (нужна роль seller или admin)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// GET /api/products — получить все товары (доступно всем авторизованным пользователям)
app.get("/api/products", authMiddleware, roleMiddleware(["user", "seller", "admin"]), (req, res) => {
  res.json(products);
});

// POST /api/products — создать новый товар (только для продавцов и администраторов)
app.post("/api/products", authMiddleware, roleMiddleware(["seller", "admin"]), (req, res) => {
  const { title, category, description, price } = req.body;

  // Проверяем наличие обязательных полей
  if (!title || !price) return res.status(400).json({ error: "title and price are required" });

  // Создаём объект товара с дефолтными значениями для необязательных полей
  const product = {
    id: String(productIdCounter++),
    title,
    category: category || "",
    description: description || "",
    price: Number(price), // Явно приводим к числу на случай передачи строки
  };

  products.push(product);
  res.status(201).json(product);
});

/**
 * @swagger
 * /api/products/{id}:
 *   get:
 *     summary: Получить товар по ID
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     responses:
 *       200:
 *         description: Товар найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Product'
 *       404:
 *         description: Товар не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   put:
 *     summary: Обновить товар
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *               category:
 *                 type: string
 *               description:
 *                 type: string
 *               price:
 *                 type: number
 *     responses:
 *       200:
 *         description: Товар обновлён
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Product'
 *       403:
 *         description: Нет прав (нужна роль seller или admin)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Товар не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   delete:
 *     summary: Удалить товар
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: "1"
 *     responses:
 *       200:
 *         description: Товар удалён
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Product deleted
 *                 product:
 *                   $ref: '#/components/schemas/Product'
 *       403:
 *         description: Нет прав (нужна роль admin)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Товар не найден
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// GET /api/products/:id — найти товар по его ID (доступно всем авторизованным пользователям)
app.get("/api/products/:id", authMiddleware, roleMiddleware(["user", "seller", "admin"]), (req, res) => {
  const product = products.find(p => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json(product);
});

// PUT /api/products/:id — обновить товар (только для продавцов и администраторов)
app.put("/api/products/:id", authMiddleware, roleMiddleware(["seller", "admin"]), (req, res) => {
  const product = products.find(p => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });

  const { title, category, description, price } = req.body;

  // Обновляем только переданные поля (частичное обновление)
  if (title) product.title = title;
  if (category !== undefined) product.category = category;       // Допускаем пустую строку
  if (description !== undefined) product.description = description; // Допускаем пустую строку
  if (price !== undefined) product.price = Number(price);

  res.json(product);
});

// DELETE /api/products/:id — удалить товар (только для администраторов)
app.delete("/api/products/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  // Ищем индекс товара для удаления из массива
  const idx = products.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Product not found" });

  // Удаляем товар из массива и возвращаем его данные в ответе
  const [deleted] = products.splice(idx, 1);
  res.json({ message: "Product deleted", product: deleted });
});

// Запускаем сервер
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Swagger UI:    http://localhost:${PORT}/api-docs`);
});