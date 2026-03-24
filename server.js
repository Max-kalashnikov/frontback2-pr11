const express = require("express");
const bcrypt = require("bcrypt");
const { nanoid } = require("nanoid");
const jwt = require("jsonwebtoken");
const swaggerJsdoc = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");

const app = express();
const port = 3000;

const passwordRounds = 10;
const accessSecret = "access_secret";
const refreshSecret = "refresh_secret";
const accessExpiresIn = "15m";
const refreshExpiresIn = "7d";
const allowedRoles = ["user", "seller", "admin"];

const users = [];
const products = [];
const refreshTokens = new Set();

app.use(express.json());

app.use((req, res, next) => {
  res.on("finish", () => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} ${res.statusCode}`);
  });
  next();
});

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parsePrice(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    role: user.role,
    blocked: user.blocked,
  };
}

function findUserByEmail(email) {
  return users.find((user) => user.email.toLowerCase() === email.toLowerCase());
}

function findUserById(id) {
  return users.find((user) => user.id === id);
}

function findProductById(id) {
  return products.find((product) => product.id === id);
}

async function hashPassword(password) {
  return bcrypt.hash(password, passwordRounds);
}

async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

function generateAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    accessSecret,
    { expiresIn: accessExpiresIn }
  );
}

function generateRefreshToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      jti: nanoid(),
    },
    refreshSecret,
    { expiresIn: refreshExpiresIn }
  );
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "missing or invalid authorization header" });
  }

  try {
    const payload = jwt.verify(token, accessSecret);
    const user = findUserById(payload.sub);

    if (!user || user.blocked) {
      return res.status(401).json({ error: "user is blocked or not found" });
    }

    req.user = {
      ...payload,
      role: user.role,
    };
    next();
  } catch (error) {
    return res.status(401).json({ error: "invalid or expired token" });
  }
}

function roleMiddleware(roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "forbidden" });
    }
    next();
  };
}

function validateRegisterPayload(body) {
  const { email, first_name, last_name, password, role } = body;

  if (!isNonEmptyString(email)) {
    return "email is required";
  }
  if (!isNonEmptyString(first_name)) {
    return "first_name is required";
  }
  if (!isNonEmptyString(last_name)) {
    return "last_name is required";
  }
  if (!isNonEmptyString(password)) {
    return "password is required";
  }
  if (role !== undefined && !allowedRoles.includes(role)) {
    return `role must be one of: ${allowedRoles.join(", ")}`;
  }

  return null;
}

function validateUserUpdatePayload(body) {
  const { email, first_name, last_name, role, blocked } = body;

  if (!isNonEmptyString(email)) {
    return "email is required";
  }
  if (!isNonEmptyString(first_name)) {
    return "first_name is required";
  }
  if (!isNonEmptyString(last_name)) {
    return "last_name is required";
  }
  if (!allowedRoles.includes(role)) {
    return `role must be one of: ${allowedRoles.join(", ")}`;
  }
  if (typeof blocked !== "boolean") {
    return "blocked must be boolean";
  }

  return null;
}

function validateProductPayload(body) {
  const { title, category, description, price } = body;

  if (!isNonEmptyString(title)) {
    return "title is required";
  }
  if (!isNonEmptyString(category)) {
    return "category is required";
  }
  if (!isNonEmptyString(description)) {
    return "description is required";
  }
  if (parsePrice(price) === null) {
    return "price must be a non-negative number";
  }

  return null;
}

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Practice API",
      version: "1.0.0",
      description: "Auth, JWT, refresh tokens, RBAC and products/users management",
    },
    servers: [{ url: `http://localhost:${port}` }],
  },
  apis: ["./server.js"],
});

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 */
app.post("/api/auth/register", async (req, res) => {
  const validationError = validateRegisterPayload(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const { email, first_name, last_name, password, role } = req.body;

  if (findUserByEmail(email)) {
    return res.status(409).json({ error: "user with this email already exists" });
  }

  const newUser = {
    id: nanoid(),
    email: email.trim(),
    first_name: first_name.trim(),
    last_name: last_name.trim(),
    password: await hashPassword(password),
    role: role || "user",
    blocked: false,
  };

  users.push(newUser);
  return res.status(201).json(sanitizeUser(newUser));
});

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login by email and password
 */
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
    return res.status(400).json({ error: "email and password are required" });
  }

  const user = findUserByEmail(email);
  if (!user) {
    return res.status(404).json({ error: "user not found" });
  }
  if (user.blocked) {
    return res.status(403).json({ error: "user is blocked" });
  }

  const isAuthenticated = await verifyPassword(password, user.password);
  if (!isAuthenticated) {
    return res.status(401).json({ error: "invalid credentials" });
  }

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  refreshTokens.add(refreshToken);

  return res.status(200).json({ accessToken, refreshToken });
});

/**
 * @swagger
 * /api/auth/refresh:
 *   post:
 *     summary: Refresh access and refresh tokens
 */
app.post("/api/auth/refresh", (req, res) => {
  const refreshToken = req.headers["x-refresh-token"];

  if (!refreshToken || typeof refreshToken !== "string") {
    return res.status(400).json({ error: "refresh token header is required" });
  }
  if (!refreshTokens.has(refreshToken)) {
    return res.status(401).json({ error: "invalid refresh token" });
  }

  try {
    const payload = jwt.verify(refreshToken, refreshSecret);
    const user = findUserById(payload.sub);

    if (!user || user.blocked) {
      refreshTokens.delete(refreshToken);
      return res.status(401).json({ error: "user is blocked or not found" });
    }

    refreshTokens.delete(refreshToken);

    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    refreshTokens.add(newRefreshToken);

    return res.status(200).json({
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    refreshTokens.delete(refreshToken);
    return res.status(401).json({ error: "invalid or expired refresh token" });
  }
});

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get current user
 */
app.get("/api/auth/me", authMiddleware, (req, res) => {
  const user = findUserById(req.user.sub);
  if (!user) {
    return res.status(404).json({ error: "user not found" });
  }

  return res.status(200).json(sanitizeUser(user));
});

/**
 * @swagger
 * /api/users:
 *   get:
 *     summary: Get users list
 */
app.get("/api/users", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  return res.status(200).json(users.map(sanitizeUser));
});

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Get user by id
 */
app.get("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  const user = findUserById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: "user not found" });
  }

  return res.status(200).json(sanitizeUser(user));
});

app.put("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  const user = findUserById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: "user not found" });
  }

  const validationError = validateUserUpdatePayload(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const duplicate = users.find(
    (currentUser) =>
      currentUser.id !== user.id &&
      currentUser.email.toLowerCase() === req.body.email.trim().toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: "user with this email already exists" });
  }

  user.email = req.body.email.trim();
  user.first_name = req.body.first_name.trim();
  user.last_name = req.body.last_name.trim();
  user.role = req.body.role;
  user.blocked = req.body.blocked;

  return res.status(200).json(sanitizeUser(user));
});

app.delete("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), (req, res) => {
  const user = findUserById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: "user not found" });
  }

  user.blocked = true;
  return res.status(200).json(sanitizeUser(user));
});

/**
 * @swagger
 * /api/products:
 *   post:
 *     summary: Create product
 *   get:
 *     summary: Get all products
 */
app.route("/api/products")
  .post(authMiddleware, roleMiddleware(["seller", "admin"]), (req, res) => {
    const validationError = validateProductPayload(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const { title, category, description, price } = req.body;
    const newProduct = {
      id: nanoid(),
      title: title.trim(),
      category: category.trim(),
      description: description.trim(),
      price: parsePrice(price),
      created_by: req.user.sub,
    };

    products.push(newProduct);
    return res.status(201).json(newProduct);
  })
  .get(authMiddleware, roleMiddleware(["user", "seller", "admin"]), (req, res) => {
    return res.status(200).json(products);
  });

/**
 * @swagger
 * /api/products/{id}:
 *   get:
 *     summary: Get product by id
 *   put:
 *     summary: Update product by id
 *   delete:
 *     summary: Delete product by id
 */
app.route("/api/products/:id")
  .get(authMiddleware, roleMiddleware(["user", "seller", "admin"]), (req, res) => {
    const product = findProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "product not found" });
    }

    return res.status(200).json(product);
  })
  .put(authMiddleware, roleMiddleware(["seller", "admin"]), (req, res) => {
    const product = findProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "product not found" });
    }

    const validationError = validateProductPayload(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    product.title = req.body.title.trim();
    product.category = req.body.category.trim();
    product.description = req.body.description.trim();
    product.price = parsePrice(req.body.price);

    return res.status(200).json(product);
  })
  .delete(authMiddleware, roleMiddleware(["admin"]), (req, res) => {
    const productIndex = products.findIndex((product) => product.id === req.params.id);
    if (productIndex === -1) {
      return res.status(404).json({ error: "product not found" });
    }

    const [deletedProduct] = products.splice(productIndex, 1);
    return res.status(200).json(deletedProduct);
  });

app.listen(port, () => {
  console.log(`Server started on http://localhost:${port}`);
  console.log(`Swagger docs: http://localhost:${port}/api-docs`);
});
