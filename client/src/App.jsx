import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  blockUser,
  clearTokens,
  createProduct,
  deleteProduct,
  getAccessToken,
  getCurrentUser,
  getProductById,
  getProducts,
  getUsers,
  loginUser,
  registerUser,
  saveTokens,
  updateProduct,
  updateUser,
} from "./api";

const emptyProductForm = {
  title: "",
  category: "",
  description: "",
  price: "",
};

const emptyUserForm = {
  email: "",
  first_name: "",
  last_name: "",
  role: "user",
  blocked: false,
};

function canManageProducts(role) {
  return role === "seller" || role === "admin";
}

function canManageUsers(role) {
  return role === "admin";
}

function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    async function bootstrap() {
      if (!getAccessToken()) {
        setIsBootstrapping(false);
        return;
      }

      try {
        const user = await getCurrentUser();
        setCurrentUser(user);
      } catch (error) {
        clearTokens();
        setCurrentUser(null);
      } finally {
        setIsBootstrapping(false);
      }
    }

    bootstrap();
  }, []);

  const logout = () => {
    clearTokens();
    setCurrentUser(null);
  };

  if (isBootstrapping) {
    return <div className="screen-center">Loading application...</div>;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Practice 11</p>
          <h1>RBAC for products and users</h1>
        </div>
        <nav className="topnav">
          {currentUser ? <Link to="/products">Products</Link> : null}
          {canManageUsers(currentUser?.role) ? <Link to="/users">Users</Link> : null}
          {currentUser ? (
            <>
              <span className="user-chip">
                {currentUser.email} · {currentUser.role}
              </span>
              <button className="ghost-button" onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login">Login</Link>
              <Link to="/register">Register</Link>
            </>
          )}
        </nav>
      </header>

      <main className="page-wrap">
        <Routes>
          <Route
            path="/"
            element={<Navigate to={currentUser ? "/products" : "/login"} replace />}
          />
          <Route
            path="/login"
            element={
              <GuestOnly currentUser={currentUser}>
                <LoginPage onLogin={setCurrentUser} />
              </GuestOnly>
            }
          />
          <Route
            path="/register"
            element={
              <GuestOnly currentUser={currentUser}>
                <RegisterPage />
              </GuestOnly>
            }
          />
          <Route
            path="/products"
            element={
              <ProtectedRoute currentUser={currentUser}>
                <ProductsPage currentUser={currentUser} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/products/:id"
            element={
              <ProtectedRoute currentUser={currentUser}>
                <ProductDetailsPage currentUser={currentUser} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/users"
            element={
              <RoleRoute currentUser={currentUser} roles={["admin"]}>
                <UsersPage />
              </RoleRoute>
            }
          />
        </Routes>
      </main>
    </div>
  );
}

function ProtectedRoute({ currentUser, children }) {
  const location = useLocation();

  if (!currentUser) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return children;
}

function RoleRoute({ currentUser, roles, children }) {
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  if (!roles.includes(currentUser.role)) {
    return <Navigate to="/products" replace />;
  }
  return children;
}

function GuestOnly({ currentUser, children }) {
  if (currentUser) {
    return <Navigate to="/products" replace />;
  }

  return children;
}

function LoginPage({ onLogin }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const from = location.state?.from || "/products";

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const { accessToken, refreshToken } = await loginUser(form);
      saveTokens(accessToken, refreshToken);
      const user = await getCurrentUser();
      onLogin(user);
      navigate(from, { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Login failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-grid">
      <div className="hero-card">
        <p className="eyebrow">JWT + RBAC</p>
        <h2>Login</h2>
        <p>Different roles see different routes and actions after authentication.</p>
      </div>
      <form className="panel" onSubmit={handleSubmit}>
        <h3>Sign in</h3>
        <label>
          Email
          <input
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            required
          />
        </label>
        {error ? <p className="error-text">{error}</p> : null}
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Signing in..." : "Login"}
        </button>
      </form>
    </section>
  );
}

function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    password: "",
    role: "user",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      await registerUser(form);
      setSuccess("User created. Now you can sign in.");
      setTimeout(() => navigate("/login"), 700);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Registration failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-grid">
      <div className="hero-card alt">
        <p className="eyebrow">Roles</p>
        <h2>Registration</h2>
        <p>Create users with role `user`, `seller` or `admin` for testing RBAC.</p>
      </div>
      <form className="panel" onSubmit={handleSubmit}>
        <h3>Create account</h3>
        <label>
          Email
          <input
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            required
          />
        </label>
        <label>
          First name
          <input
            value={form.first_name}
            onChange={(event) => setForm({ ...form, first_name: event.target.value })}
            required
          />
        </label>
        <label>
          Last name
          <input
            value={form.last_name}
            onChange={(event) => setForm({ ...form, last_name: event.target.value })}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            required
          />
        </label>
        <label>
          Role
          <select
            value={form.role}
            onChange={(event) => setForm({ ...form, role: event.target.value })}
          >
            <option value="user">user</option>
            <option value="seller">seller</option>
            <option value="admin">admin</option>
          </select>
        </label>
        {error ? <p className="error-text">{error}</p> : null}
        {success ? <p className="success-text">{success}</p> : null}
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Creating..." : "Register"}
        </button>
      </form>
    </section>
  );
}

function ProductsPage({ currentUser }) {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(emptyProductForm);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const canEdit = canManageProducts(currentUser.role);

  async function loadProducts() {
    setIsLoading(true);
    setError("");

    try {
      const data = await getProducts();
      setProducts(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to load products");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadProducts();
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setIsCreating(true);

    try {
      const newProduct = await createProduct({
        ...form,
        price: Number(form.price),
      });
      setProducts((previous) => [newProduct, ...previous]);
      setForm(emptyProductForm);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to create product");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <section className={canEdit ? "content-grid" : "single-column"}>
      <div className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Products</p>
            <h2>Catalog</h2>
          </div>
          <button className="ghost-button" onClick={loadProducts}>
            Refresh
          </button>
        </div>
        {error ? <p className="error-text">{error}</p> : null}
        {isLoading ? (
          <p className="hint-text">Loading products...</p>
        ) : products.length === 0 ? (
          <p className="hint-text">No products yet.</p>
        ) : (
          <div className="product-list">
            {products.map((product) => (
              <article className="product-card" key={product.id}>
                <div>
                  <p className="category-badge">{product.category}</p>
                  <h3>{product.title}</h3>
                  <p>{product.description}</p>
                </div>
                <div className="product-footer">
                  <strong>{Number(product.price).toLocaleString("en-US")} RUB</strong>
                  <Link className="inline-link" to={`/products/${product.id}`}>
                    Open
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {canEdit ? (
        <form className="panel accent-panel" onSubmit={handleCreate}>
          <p className="eyebrow">Seller tools</p>
          <h2>Create product</h2>
          <label>
            Title
            <input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              required
            />
          </label>
          <label>
            Category
            <input
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
              required
            />
          </label>
          <label>
            Description
            <textarea
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              rows="5"
              required
            />
          </label>
          <label>
            Price
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(event) => setForm({ ...form, price: event.target.value })}
              required
            />
          </label>
          <button className="primary-button" type="submit" disabled={isCreating}>
            {isCreating ? "Saving..." : "Create"}
          </button>
        </form>
      ) : null}
    </section>
  );
}

function ProductDetailsPage({ currentUser }) {
  const navigate = useNavigate();
  const { id } = useParams();
  const [form, setForm] = useState(emptyProductForm);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const canEdit = canManageProducts(currentUser.role);
  const canDelete = currentUser.role === "admin";

  useEffect(() => {
    async function loadProduct() {
      setIsLoading(true);
      setError("");

      try {
        const product = await getProductById(id);
        setForm({
          title: product.title,
          category: product.category,
          description: product.description,
          price: String(product.price),
        });
      } catch (requestError) {
        setError(requestError.response?.data?.error || "Failed to load product");
      } finally {
        setIsLoading(false);
      }
    }

    loadProduct();
  }, [id]);

  async function handleUpdate(event) {
    event.preventDefault();
    if (!canEdit) {
      return;
    }

    setError("");
    setIsSaving(true);

    try {
      await updateProduct(id, {
        ...form,
        price: Number(form.price),
      });
      navigate("/products");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to update product");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    setError("");
    setIsDeleting(true);

    try {
      await deleteProduct(id);
      navigate("/products");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to delete product");
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return <div className="screen-center">Loading product...</div>;
  }

  return (
    <section className="single-column">
      <form className="panel product-editor" onSubmit={handleUpdate}>
        <div className="panel-head">
          <div>
            <p className="eyebrow">Product</p>
            <h2>Details by id</h2>
          </div>
          <Link className="inline-link" to="/products">
            Back
          </Link>
        </div>
        {error ? <p className="error-text">{error}</p> : null}
        <label>
          Title
          <input
            value={form.title}
            disabled={!canEdit}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            required
          />
        </label>
        <label>
          Category
          <input
            value={form.category}
            disabled={!canEdit}
            onChange={(event) => setForm({ ...form, category: event.target.value })}
            required
          />
        </label>
        <label>
          Description
          <textarea
            value={form.description}
            disabled={!canEdit}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            rows="6"
            required
          />
        </label>
        <label>
          Price
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.price}
            disabled={!canEdit}
            onChange={(event) => setForm({ ...form, price: event.target.value })}
            required
          />
        </label>
        <div className="button-row">
          {canEdit ? (
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? "Saving..." : "Update"}
            </button>
          ) : null}
          {canDelete ? (
            <button
              className="danger-button"
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}

function UsersPage() {
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [form, setForm] = useState(emptyUserForm);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  async function loadUsers() {
    setIsLoading(true);
    setError("");

    try {
      const data = await getUsers();
      setUsers(data);
      if (!selectedUser && data.length > 0) {
        openUser(data[0]);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to load users");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function openUser(user) {
    setSelectedUser(user);
    setForm({
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      role: user.role,
      blocked: user.blocked,
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!selectedUser) {
      return;
    }

    setError("");
    setIsSaving(true);

    try {
      const updatedUser = await updateUser(selectedUser.id, form);
      setUsers((currentUsers) =>
        currentUsers.map((user) => (user.id === updatedUser.id ? updatedUser : user))
      );
      openUser(updatedUser);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to update user");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleBlock() {
    if (!selectedUser) {
      return;
    }

    setError("");
    setIsSaving(true);

    try {
      const updatedUser = await blockUser(selectedUser.id);
      setUsers((currentUsers) =>
        currentUsers.map((user) => (user.id === updatedUser.id ? updatedUser : user))
      );
      openUser(updatedUser);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Failed to block user");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="content-grid">
      <div className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Admin</p>
            <h2>Users</h2>
          </div>
          <button className="ghost-button" onClick={loadUsers}>
            Refresh
          </button>
        </div>
        {error ? <p className="error-text">{error}</p> : null}
        {isLoading ? (
          <p className="hint-text">Loading users...</p>
        ) : (
          <div className="product-list">
            {users.map((user) => (
              <button
                className={`user-row ${selectedUser?.id === user.id ? "user-row-active" : ""}`}
                key={user.id}
                type="button"
                onClick={() => openUser(user)}
              >
                <span>
                  {user.email} · {user.role}
                </span>
                <span>{user.blocked ? "blocked" : "active"}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <form className="panel accent-panel" onSubmit={handleSave}>
        <p className="eyebrow">Selected user</p>
        <h2>Edit profile</h2>
        {!selectedUser ? (
          <p className="hint-text">Choose user from the list.</p>
        ) : (
          <>
            <label>
              Email
              <input
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                required
              />
            </label>
            <label>
              First name
              <input
                value={form.first_name}
                onChange={(event) => setForm({ ...form, first_name: event.target.value })}
                required
              />
            </label>
            <label>
              Last name
              <input
                value={form.last_name}
                onChange={(event) => setForm({ ...form, last_name: event.target.value })}
                required
              />
            </label>
            <label>
              Role
              <select
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
              >
                <option value="user">user</option>
                <option value="seller">seller</option>
                <option value="admin">admin</option>
              </select>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.blocked}
                onChange={(event) => setForm({ ...form, blocked: event.target.checked })}
              />
              Blocked
            </label>
            <div className="button-row">
              <button className="primary-button" type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save"}
              </button>
              <button className="danger-button" type="button" onClick={handleBlock}>
                Block user
              </button>
            </div>
          </>
        )}
      </form>
    </section>
  );
}

export default App;
