import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./components/AuthContext";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ProductsPage from "./pages/ProductsPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import UsersPage from "./pages/UsersPage";
import "./index.css";

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <nav className="navbar">
      <div className="navbar-brand">
        <span className="brand-icon">◈</span>
        <span className="brand-name">ShopApp</span>
      </div>
      <div className="navbar-links">
        {user && (
          <>
            <Link to="/products" className="nav-link">Товары</Link>
            {user.role === "admin" && (
              <Link to="/users" className="nav-link">Пользователи</Link>
            )}
          </>
        )}
      </div>
      <div className="navbar-right">
        {user ? (
          <div className="user-info">
            <span className={`role-badge role-${user.role}`}>{user.role}</span>
            <span className="user-name">{user.first_name}</span>
            <button className="btn btn-ghost" onClick={handleLogout}>Выйти</button>
          </div>
        ) : (
          <div className="auth-links">
            <Link to="/login" className="btn btn-ghost">Войти</Link>
            <Link to="/register" className="btn btn-primary">Регистрация</Link>
          </div>
        )}
      </div>
    </nav>
  );
}

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loader">Загрузка...</div>;
  if (!user) return <Navigate to="/login" />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/products" />;
  return children;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app">
          <Navbar />
          <main className="main-content">
            <Routes>
              <Route path="/" element={<Navigate to="/products" />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/products" element={
                <ProtectedRoute>
                  <ProductsPage />
                </ProtectedRoute>
              } />
              <Route path="/products/:id" element={
                <ProtectedRoute>
                  <ProductDetailPage />
                </ProtectedRoute>
              } />
              <Route path="/users" element={
                <ProtectedRoute roles={["admin"]}>
                  <UsersPage />
                </ProtectedRoute>
              } />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
