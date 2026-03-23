import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { productsApi } from "../api";
import { useAuth } from "../components/AuthContext";

function ProductModal({ product, onClose, onSave }) {
  const [form, setForm] = useState(product || { title: "", category: "", description: "", price: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (product) {
        await productsApi.update(product.id, form);
      } else {
        await productsApi.create(form);
      }
      onSave();
    } catch (err) {
      setError(err.response?.data?.error || "Ошибка");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2 className="modal-title">{product ? "Редактировать товар" : "Добавить товар"}</h2>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Название</label>
            <input name="title" className="form-input" value={form.title} onChange={handleChange} required />
          </div>
          <div className="form-group">
            <label className="form-label">Категория</label>
            <input name="category" className="form-input" value={form.category} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Описание</label>
            <input name="description" className="form-input" value={form.description} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Цена (₽)</label>
            <input name="price" type="number" className="form-input" value={form.price} onChange={handleChange} required min="0" />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? "..." : "Сохранить"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductsPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'create' | product
  const [search, setSearch] = useState("");

  const canCreate = ["seller", "admin"].includes(user?.role);
  const canEdit = ["seller", "admin"].includes(user?.role);
  const canDelete = user?.role === "admin";

  const load = async () => {
    setLoading(true);
    try {
      const res = await productsApi.getAll();
      setProducts(res.data);
    } catch {
      // handled by interceptor
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id) => {
    if (!confirm("Удалить товар?")) return;
    try {
      await productsApi.delete(id);
      load();
    } catch (err) {
      alert(err.response?.data?.error || "Ошибка");
    }
  };

  const filtered = products.filter(p =>
    p.title.toLowerCase().includes(search.toLowerCase()) ||
    p.category?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Товары</h1>
          <p className="page-subtitle">{products.length} позиций в каталоге</p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => setModal("create")}>+ Добавить товар</button>
        )}
      </div>

      <div className="toolbar">
        <input
          className="form-input toolbar-search"
          placeholder="Поиск по названию или категории..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="loader">Загрузка товаров...</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📦</div>
          <p className="empty-text">Товары не найдены</p>
        </div>
      ) : (
        <div className="grid-3">
          {filtered.map(product => (
            <div key={product.id} className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
                <span className="card-meta">{product.category || "Без категории"} · #{product.id}</span>
              </div>
              <Link to={`/products/${product.id}`} className="card-link">
                <h3 className="card-title">{product.title}</h3>
              </Link>
              <p className="card-desc">{product.description || "Без описания"}</p>
              <div className="card-price">{Number(product.price).toLocaleString("ru")} <span>₽</span></div>
              <div className="card-actions">
                <Link to={`/products/${product.id}`} className="btn btn-ghost btn-sm">Подробнее</Link>
                {canEdit && (
                  <button className="btn btn-ghost btn-sm" onClick={() => setModal(product)}>Изменить</button>
                )}
                {canDelete && (
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(product.id)}>Удалить</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <ProductModal
          product={modal === "create" ? null : modal}
          onClose={() => setModal(null)}
          onSave={() => { setModal(null); load(); }}
        />
      )}
    </div>
  );
}
