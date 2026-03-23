import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { productsApi } from "../api";
import { useAuth } from "../components/AuthContext";

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");

  const canEdit = ["seller", "admin"].includes(user?.role);
  const canDelete = user?.role === "admin";

  useEffect(() => {
    productsApi.getById(id)
      .then(res => { setProduct(res.data); setForm(res.data); })
      .catch(() => navigate("/products"))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSave = async () => {
    setError("");
    try {
      const res = await productsApi.update(id, form);
      setProduct(res.data);
      setEditMode(false);
    } catch (err) {
      setError(err.response?.data?.error || "Ошибка сохранения");
    }
  };

  const handleDelete = async () => {
    if (!confirm("Удалить товар?")) return;
    try {
      await productsApi.delete(id);
      navigate("/products");
    } catch (err) {
      setError(err.response?.data?.error || "Ошибка удаления");
    }
  };

  if (loading) return <div className="loader">Загрузка...</div>;
  if (!product) return null;

  return (
    <div>
      <Link to="/products" className="back-link">← Назад к товарам</Link>
      <div className="detail-card">
        <div className="detail-header">
          <div>
            <p className="card-meta">{product.category || "Без категории"} · ID {product.id}</p>
            {editMode
              ? <input className="form-input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} style={{ fontSize: "1.5rem", fontWeight: 800, marginTop: "0.25rem" }} />
              : <h1 style={{ fontFamily: "var(--font-head)", fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.02em", marginTop: "0.25rem" }}>{product.title}</h1>
            }
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {canEdit && !editMode && <button className="btn btn-ghost btn-sm" onClick={() => setEditMode(true)}>Изменить</button>}
            {canDelete && <button className="btn btn-danger btn-sm" onClick={handleDelete}>Удалить</button>}
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {editMode ? (
          <div>
            <div className="form-group">
              <label className="form-label">Категория</label>
              <input className="form-input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Описание</label>
              <input className="form-input" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Цена (₽)</label>
              <input className="form-input" type="number" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
            </div>
            <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.5rem" }}>
              <button className="btn btn-primary" onClick={handleSave}>Сохранить</button>
              <button className="btn btn-ghost" onClick={() => setEditMode(false)}>Отмена</button>
            </div>
          </div>
        ) : (
          <div>
            <div>
              <p className="detail-label">Описание</p>
              <p className="detail-value">{product.description || "—"}</p>
            </div>
            <div>
              <p className="detail-label">Категория</p>
              <p className="detail-value">{product.category || "—"}</p>
            </div>
            <div>
              <p className="detail-label">Цена</p>
              <p className="card-price">{Number(product.price).toLocaleString("ru")} <span>₽</span></p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
