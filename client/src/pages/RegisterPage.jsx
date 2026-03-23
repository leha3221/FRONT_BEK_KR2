import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../components/AuthContext";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", first_name: "", last_name: "", password: "", role: "user" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register(form);
      navigate("/login");
    } catch (err) {
      setError(err.response?.data?.error || "Ошибка регистрации");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <h1 className="auth-title">Регистрация</h1>
        <p className="auth-subtitle">Создайте новый аккаунт</p>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Имя</label>
              <input name="first_name" className="form-input" value={form.first_name} onChange={handleChange} placeholder="Иван" required />
            </div>
            <div className="form-group">
              <label className="form-label">Фамилия</label>
              <input name="last_name" className="form-input" value={form.last_name} onChange={handleChange} placeholder="Иванов" required />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input name="email" type="email" className="form-input" value={form.email} onChange={handleChange} placeholder="example@mail.com" required />
          </div>
          <div className="form-group">
            <label className="form-label">Пароль</label>
            <input name="password" type="password" className="form-input" value={form.password} onChange={handleChange} placeholder="••••••••" required />
          </div>
          <div className="form-group">
            <label className="form-label">Роль</label>
            <select name="role" className="form-select" value={form.role} onChange={handleChange}>
              <option value="user">Пользователь</option>
              <option value="seller">Продавец</option>
              <option value="admin">Администратор</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary form-full" disabled={loading}>
            {loading ? "Загрузка..." : "Создать аккаунт"}
          </button>
        </form>
        <div className="auth-footer">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </div>
      </div>
    </div>
  );
}
