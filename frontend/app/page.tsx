'use client';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrandMark,
  IconActivity,
  IconAlert,
  IconArrowRight,
  IconArrowUp,
  IconBox,
  IconBuilding,
  IconCart,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconFileText,
  IconHome,
  IconLayers,
  IconLogout,
  IconOrders,
  IconPlus,
  IconPrinter,
  IconSearch,
  IconSettings,
  IconShield,
  IconTag,
  IconUpload,
  IconUser,
  IconUsers,
} from './icons';
import { amountInWords } from './money';

async function api(path: string, method = 'GET', data?: object | FormData) {
  const form = data instanceof FormData;
  const res = await fetch(`/api/${path}`, {
    method,
    headers: data && !form ? { 'content-type': 'application/json' } : undefined,
    body: data ? (form ? data : JSON.stringify(data)) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message ?? 'Request failed. Try again.');
  return json;
}

const inr = (n: unknown) =>
  Number(n ?? 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' });
const dateTime = (d: string) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const initials = (name: string) =>
  (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  DISTRIBUTOR_ADMIN: 'Distributor Admin',
  BUYER: 'Buyer Account',
};

const ORDER_STEPS = ['PLACED', 'APPROVED', 'PACKED', 'SHIPPED', 'DELIVERED'] as const;
const NEXT_STATUS: Record<string, string> = {
  PLACED: 'APPROVED',
  APPROVED: 'PACKED',
  PACKED: 'SHIPPED',
  SHIPPED: 'DELIVERED',
};

/** Works in paise to match backend GST totals exactly. */
function calcTotals(lines: { price: number; taxRate: number; quantity: number }[]) {
  let sub = 0;
  let tax = 0;
  for (const l of lines) {
    const line = Math.round(Number(l.price) * 100) * Number(l.quantity);
    sub += line;
    tax += Math.round((line * Number(l.taxRate)) / 100);
  }
  return { subtotal: sub / 100, tax: tax / 100, total: (sub + tax) / 100 };
}

type Field = {
  name: string;
  label: string;
  type?: string;
  value?: unknown;
  optional?: boolean;
  placeholder?: string;
  options?: [string, string][];
};
const f = (
  name: string,
  label: string,
  type = 'text',
  value?: unknown,
  optional?: boolean,
  placeholder?: string,
): Field => ({ name, label, type, value, optional, placeholder });

function Form({
  fields,
  action,
  onSubmit,
  resetOnSuccess = true,
  fullButton = false,
  className = '',
}: {
  fields: Field[];
  action: string;
  onSubmit: (v: Record<string, any>) => Promise<unknown>;
  resetOnSuccess?: boolean;
  fullButton?: boolean;
  className?: string;
}) {
  const [msg, setMsg] = useState<{ text: string; err: boolean }>({ text: '', err: false });
  const [busy, setBusy] = useState(false);
  const fieldsKey = fields.map((x) => `${x.name}:${String(x.value ?? '')}:${x.options?.length ?? 0}`).join('|');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg({ text: '', err: false });
    try {
      await onSubmit(Object.fromEntries(new FormData(form)));
      if (resetOnSuccess) form.reset();
      setMsg({ text: 'Saved successfully', err: false });
    } catch (err: any) {
      setMsg({ text: err.message || 'Could not save', err: true });
    }
    setBusy(false);
  }

  return (
    <form key={resetOnSuccess ? undefined : fieldsKey} onSubmit={submit} className={`form ${className}`}>
      {fields.map((x) => (
        <label key={x.name}>
          {x.label}
          {x.options ? (
            <select key={x.options.length} name={x.name} defaultValue={String(x.value ?? '')}>
              {x.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={x.name}
              type={x.type}
              step={x.type === 'number' ? 'any' : undefined}
              defaultValue={x.value === undefined ? '' : String(x.value)}
              placeholder={x.placeholder}
              required={!x.optional}
            />
          )}
        </label>
      ))}
      <button className={`btn ${fullButton ? 'full' : ''}`} disabled={busy}>
        {busy ? 'Please wait...' : action}
      </button>
      {msg.text && (
        <p role="status" className={`form-status ${msg.err ? 'err' : ''}`}>
          {msg.text}
        </p>
      )}
    </form>
  );
}

function BrandButton({ onClick }: { onClick?: () => void }) {
  return (
    <button type="button" className="brand" onClick={onClick} aria-label="B2Base home">
      <BrandMark size={34} />
      <span className="brand-text">
        <span className="brand-name">
          B2<span>Base</span>
        </span>
        <span className="brand-tag">B2B Order Platform</span>
      </span>
    </button>
  );
}

export default function App() {
  const [me, setMe] = useState<any>(undefined);
  const [view, setView] = useState('Dashboard');
  const [data, setData] = useState<any>(null);
  const [q, setQ] = useState('');
  const [headerQ, setHeaderQ] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [invoice, setInvoice] = useState<any>(null);
  const [cats, setCats] = useState<any[]>([]);
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState('');
  const [insight, setInsight] = useState<any>(null);
  const [cartCount, setCartCount] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [movements, setMovements] = useState<Record<string, any[]>>({});
  const accountRef = useRef<HTMLDivElement>(null);
  const addSectionRef = useRef<HTMLElement>(null);

  const loadMovements = async (productId: string) => {
    try {
      const rows = await api(`products/${productId}/movements`);
      setMovements((prev) => ({ ...prev, [productId]: rows }));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadMe = useCallback(() => api('me').then(setMe).catch(() => setMe(null)), []);

  const loadCats = useCallback(() => {
    if (!me) return;
    api('categories')
      .then(setCats)
      .catch(() => setCats([]));
  }, [me]);

  const loadCartCount = useCallback(() => {
    if (!me || me.role !== 'BUYER') {
      setCartCount(0);
      return;
    }
    api('cart')
      .then((rows: any[]) => setCartCount(rows.reduce((s, i) => s + Number(i.quantity), 0)))
      .catch(() => {});
  }, [me]);

  const load = useCallback(() => {
    if (!me || view === 'Settings') return;
    if (view === 'Products' || view === 'Dashboard') loadCats();
    if (view === 'Dashboard') {
      api('insights')
        .then(setInsight)
        .catch(() => setInsight(null));
    }
    const paths: Record<string, string> = {
      Products: `products?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}`,
      Activity: 'audit',
    };
    api(paths[view] ?? view.toLowerCase())
      .then((d) => {
        setData({ view, d });
        setError('');
        if (view === 'Cart' && Array.isArray(d)) {
          setCartCount(d.reduce((s, i) => s + Number(i.quantity), 0));
        }
      })
      .catch((e) => setError(e.message));
  }, [me, view, q, cat, loadCats]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (!me) return;
    loadCats();
    loadCartCount();
  }, [me, loadCats, loadCartCount]);

  useEffect(() => {
    const t = setTimeout(load, 160);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    const onScroll = () => setShowTop(window.scrollY > 360);
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((cur) => (cur === text ? '' : cur)), 3000);
  };

  const run = async (path: string, method: string, body?: object | FormData, okMsg?: string) => {
    try {
      await api(path, method, body);
      setError('');
      if (okMsg) flash(okMsg);
      load();
      loadCartCount();
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    }
  };

  const send = (path: string, method = 'POST') => async (v: Record<string, any>) => {
    await api(path, method, v);
    load();
    loadCats();
    loadCartCount();
  };

  const go = (v: string, opts?: { q?: string; cat?: string; status?: string }) => {
    setView(v);
    setAccountOpen(false);
    setError('');
    setInvoice(null);
    setQ(opts?.q ?? '');
    if (opts?.q !== undefined) setHeaderQ(opts.q);
    else if (v !== 'Products') setHeaderQ('');
    setCat(opts?.cat ?? '');
    setStatus(opts?.status ?? '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHeaderSearch = (e: FormEvent) => {
    e.preventDefault();
    go('Products', { q: headerQ.trim(), cat });
  };

  const exportCsv = (rows: any[]) => {
    const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [
      ['Order', 'Date', 'Buyer', 'Status', 'Subtotal', 'GST', 'Total'],
      ...rows.map((o) => [o.number, day(o.createdAt), o.buyer.name, o.status, o.subtotal, o.tax, o.total]),
    ]
      .map((r) => r.map(cell).join(','))
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'orders.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const catOptions: [string, string][] = [
    ['', 'No category'],
    ...cats.map((c) => [c.id, c.name] as [string, string]),
  ];

  const allOrders: any[] = data?.view === 'Orders' && Array.isArray(data.d) ? data.d : [];
  const orderCounts = useMemo(() => {
    const m: Record<string, number> = { ALL: allOrders.length };
    for (const o of allOrders) m[o.status] = (m[o.status] ?? 0) + 1;
    return m;
  }, [allOrders]);

  const shownOrders = useMemo(
    () =>
      allOrders.filter(
        (o) =>
          (!status || o.status === status) &&
          `${o.number} ${o.buyer.name} ${o.buyer.email}`.toLowerCase().includes(q.toLowerCase()),
      ),
    [allOrders, status, q],
  );

  // Group products by category for the marketplace directory feel when browsing all
  const productGroups = useMemo(() => {
    if (view !== 'Products' || data?.view !== 'Products' || !Array.isArray(data.d)) return [];
    const items: any[] = data.d;
    if (cat || q) return [{ title: q ? `Search results for "${q}"` : cats.find((c) => c.id === cat)?.name ?? 'Products', items }];
    const map = new Map<string, any[]>();
    const catName = new Map<string, string>(cats.map((c) => [c.id, c.name]));
    for (const p of items) {
      const label = (p.categoryId && catName.get(p.categoryId)) || 'General Catalogue';
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(p);
    }
    return [...map.entries()].map(([title, list]) => ({ title, items: list }));
  }, [view, data, cats, cat, q]);

  const signOut = async () => {
    await api('auth/logout', 'POST');
    setMe(null);
    setData(null);
    setCats([]);
    setInsight(null);
    setCartCount(0);
    setAccountOpen(false);
    setInvoice(null);
  };

  if (me === undefined) {
    return (
      <div className="loading-screen">
        <div className="stack" style={{ alignItems: 'center' }}>
          <BrandMark size={44} />
          <span>Loading B2Base...</span>
        </div>
      </div>
    );
  }

  /* ==================== LOGIN PAGE ==================== */
  if (!me) {
    return (
      <div className="login-page">
        <header className="topbar">
          <div className="topbar-inner">
            <BrandButton />
            <span className="grow" />
            <div className="row" style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
              <IconShield size={16} />
              <span>Multi-tenant B2B Platform</span>
            </div>
          </div>
        </header>

        <section className="login-hero">
          <div className="login-grid">
            <div className="login-copy">
              <h1>India&apos;s Cleanest B2B Order Management Desk</h1>
              <p>
                Browse distributor catalogues, reserve stock atomically, track every order from placement to
                delivery, and generate GST-ready invoices — all in one isolated workspace.
              </p>
              <div className="login-features">
                <span className="callout-chip">
                  <IconShield size={14} /> Session-Scoped Tenants
                </span>
                <span className="callout-chip">
                  <IconBox size={14} /> Atomic Stock Reserve
                </span>
                <span className="callout-chip">
                  <IconFileText size={14} /> Frozen GST Invoices
                </span>
              </div>
            </div>

            <div className="login-card">
              <h2>Sign in to B2Base</h2>
              <p>Use your super admin, distributor admin, or buyer credentials.</p>
              <Form
                fields={[
                  f('email', 'Email address', 'email', '', false, 'admin1@demo.in'),
                  f('password', 'Password', 'password', '', false, 'Enter password'),
                ]}
                action="Sign in"
                fullButton
                onSubmit={async (v) => {
                  await api('auth/login', 'POST', v);
                  setData(null);
                  setView('Dashboard');
                  await loadMe();
                }}
              />
              <div className="login-hint">
                Try a demo account (password is <code>SEED_PASSWORD</code> from <code>.env</code>):
                <div className="demo-picks">
                  {[
                    ['Super Admin', 'super@demo.in'],
                    ['Distributor', 'admin1@demo.in'],
                    ['Buyer', 'buyer1@demo.in'],
                  ].map(([label, email]) => (
                    <button
                      key={email}
                      type="button"
                      className="cat-chip"
                      onClick={() => {
                        const field = document.querySelector<HTMLInputElement>('.login-card input[name=email]');
                        if (field) field.value = email;
                        document.querySelector<HTMLInputElement>('.login-card input[name=password]')?.focus();
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const admin = me.role === 'DISTRIBUTOR_ADMIN';
  const buyer = me.role === 'BUYER';
  const superAdmin = me.role === 'SUPER_ADMIN';
  const d = data?.view === view ? data.d : null;

  const cartLines =
    view === 'Cart' && Array.isArray(d)
      ? d.map((i: any) => ({
          price: Number(i.product.price),
          taxRate: Number(i.product.taxRate),
          quantity: Number(i.quantity),
        }))
      : [];
  const cartSummary = calcTotals(cartLines);
  const cartHasShortage =
    view === 'Cart' &&
    Array.isArray(d) &&
    d.some(
      (i: any) => !i.product.active || Number(i.quantity) > Number(i.product.stock) - Number(i.product.reserved),
    );

  const navItems: { key: string; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'Dashboard', label: 'Home', icon: <IconHome size={19} /> },
    { key: 'Products', label: 'Products', icon: <IconBox size={19} /> },
    ...(buyer ? [{ key: 'Cart', label: 'Cart', icon: <IconCart size={19} />, badge: cartCount }] : []),
    { key: 'Orders', label: 'Orders', icon: <IconOrders size={19} /> },
    ...(admin ? [{ key: 'Buyers', label: 'Buyers', icon: <IconUsers size={19} /> }] : []),
    ...(superAdmin ? [{ key: 'Distributors', label: 'Sellers', icon: <IconBuilding size={19} /> }] : []),
    ...(!buyer ? [{ key: 'Activity', label: 'Activity', icon: <IconActivity size={19} /> }] : []),
  ];

  const directoryList = (path: string, entityName: string) => {
    const rows: any[] = Array.isArray(d) ? d : [];
    if (!rows.length) {
      return (
        <div className="empty">
          <IconUsers size={28} />
          <b>No {entityName.toLowerCase()} yet</b>
          <span>Use the form alongside to add your first one.</span>
        </div>
      );
    }
    return (
      <div className="card-flat table-wrap">
        <table>
          <thead>
            <tr>
              <th>{entityName}</th>
              {path === 'distributors' && <th>GSTIN / Address</th>}
              <th>Status</th>
              <th className="num-col">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id}>
                <td>
                  <div className="person-cell">
                    <span className="avatar">{initials(x.name)}</span>
                    <div>
                      <b>{x.name}</b>
                      <small>{x.email ?? (x.active ? 'Active tenant' : 'Suspended tenant')}</small>
                      {path === 'buyers' && x.gstin && <small>GSTIN: {x.gstin}</small>}
                    </div>
                  </div>
                </td>
                {path === 'distributors' && (
                  <td>
                    <small style={{ color: 'var(--ink-2)', display: 'block' }}>{x.gstin || 'No GSTIN'}</small>
                    <small style={{ color: 'var(--muted)', display: 'block' }}>{x.address || 'No address'}</small>
                    <details style={{ marginTop: 6 }}>
                      <summary>Edit GST & address</summary>
                      <Form
                        action="Save distributor"
                        resetOnSuccess={false}
                        onSubmit={send(`distributors/${x.id}`, 'PATCH')}
                        fields={[
                          f('name', 'Business name', 'text', x.name),
                          f('gstin', 'GSTIN', 'text', x.gstin ?? '', true, 'e.g. 29AABCS1429B1ZB'),
                          f('address', 'Registered address', 'text', x.address ?? '', true, 'City, State, PIN'),
                        ]}
                      />
                    </details>
                  </td>
                )}
                <td>
                  <span className={`pill ${x.active ? 'active' : 'off'}`}>
                    {x.active ? 'Active' : 'Suspended'}
                  </span>
                </td>
                <td className="num-col">
                  <button
                    className={`btn sm ${x.active ? 'danger' : ''}`}
                    onClick={() =>
                      (!x.active || window.confirm(`Suspend ${x.name}?`)) &&
                      run(
                        `${path}/${x.id}`,
                        'PATCH',
                        { active: !x.active },
                        `${x.name} ${x.active ? 'suspended' : 'activated'}`,
                      )
                    }
                  >
                    {x.active ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderProductCard = (p: any) => {
    const available = Number(p.stock) - Number(p.reserved);
    const lowStock = available <= Number(p.lowStockAt);
    return (
      <article key={p.id} className="pcard">
        <div className="pcard-media">
          {p.images?.[0] ? (
            <img src={`/api/images/${p.images[0].id}`} alt={p.name} />
          ) : (
            <div className="pcard-monogram">{initials(p.name)}</div>
          )}
          <div className="pcard-badge">
            {!p.active ? (
              <span className="pill off">Hidden</span>
            ) : available <= 0 ? (
              <span className="pill off">Out of stock</span>
            ) : lowStock && !buyer ? (
              <span className="pill warn">Low: {available}</span>
            ) : null}
          </div>
        </div>

        <div className="pcard-body">
          <b className="pcard-title">{p.name}</b>
          <span className="pcard-meta">
            SKU: {p.sku} · {p.distributor?.name}
          </span>
          {p.description && <span className="pcard-meta">{p.description}</span>}
          <div className="pcard-price-row">
            <span className="price">{inr(p.price)}</span>
            <span className="pill neutral">GST {Number(p.taxRate)}%</span>
          </div>
          <span className="pcard-meta">
            {available} available{!buyer && ` (${p.stock} on hand, ${p.reserved} reserved)`}
          </span>

          {(buyer || admin) && (
            <div className="pcard-actions">
              {buyer && (
                <form
                  className="buyer-add-row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const fd = new FormData(form);
                    const qty = Number(fd.get('quantity'));
                    if (await run('cart', 'POST', { productId: p.id, quantity: qty }, `Added ${p.name} to cart`)) {
                      form.reset();
                    }
                  }}
                >
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    max={Math.max(1, available)}
                    defaultValue="1"
                    aria-label={`Quantity of ${p.name}`}
                  />
                  <button className="btn sm" disabled={available <= 0}>
                    <IconCart size={14} /> {available <= 0 ? 'Sold out' : 'Add'}
                  </button>
                </form>
              )}

              {admin && (
                <>
                  <label className="upload-btn">
                    <IconUpload size={14} /> Upload photo (JPG/PNG)
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const body = new FormData();
                        body.append('photo', file);
                        run(`products/${p.id}/photo`, 'POST', body, `Photo updated for ${p.name}`);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <details>
                    <summary>Edit details</summary>
                    <Form
                      action="Save product"
                      resetOnSuccess={false}
                      onSubmit={send(`products/${p.id}`, 'PATCH')}
                      fields={[
                        f('name', 'Name', 'text', p.name),
                        f('description', 'Description', 'text', p.description ?? '', true, 'Short product details'),
                        { name: 'categoryId', label: 'Category', options: catOptions, value: p.categoryId ?? '' },
                        f('hsn', 'HSN code', 'text', p.hsn ?? '', true, '4, 6 or 8 digits'),
                        f('price', 'Price (₹)', 'number', p.price),
                        f('taxRate', 'GST %', 'number', p.taxRate),
                        f('lowStockAt', 'Low stock alert at', 'number', p.lowStockAt),
                        {
                          name: 'active',
                          label: 'Catalogue visibility',
                          value: String(p.active),
                          options: [
                            ['true', 'Visible to buyers'],
                            ['false', 'Hidden from buyers'],
                          ],
                        },
                      ]}
                    />
                  </details>
                  <details>
                    <summary>Adjust stock</summary>
                    <Form
                      action="Update stock"
                      onSubmit={async (v) => {
                        await api(`products/${p.id}/stock`, 'POST', v);
                        load();
                        loadMovements(p.id);
                      }}
                      fields={[
                        f('change', 'Change (+ or −)', 'number', '', false, 'e.g. 20 or -5'),
                        f('reason', 'Reason', 'text', '', false, 'e.g. Restock delivery'),
                      ]}
                    />
                  </details>
                  <details
                    onToggle={(e) => {
                      if ((e.currentTarget as HTMLDetailsElement).open) loadMovements(p.id);
                    }}
                  >
                    <summary>Stock history</summary>
                    <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                      {!movements[p.id] ? (
                        <small style={{ color: 'var(--muted)' }}>Loading...</small>
                      ) : movements[p.id].length === 0 ? (
                        <small style={{ color: 'var(--muted)' }}>No stock movements recorded yet.</small>
                      ) : (
                        movements[p.id].slice(0, 8).map((m: any) => (
                          <div
                            key={m.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 8,
                              fontSize: '0.76rem',
                              borderBottom: '1px solid var(--border)',
                              paddingBottom: 4,
                            }}
                          >
                            <span>
                              <b style={{ color: m.change >= 0 ? 'var(--green-700)' : 'var(--red-700)' }}>
                                {m.change >= 0 ? `+${m.change}` : m.change}
                              </b>{' '}
                              {m.reason}
                              <small style={{ display: 'block', color: 'var(--muted)' }}>{m.actor}</small>
                            </span>
                            <small style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{day(m.createdAt)}</small>
                          </div>
                        ))
                      )}
                    </div>
                  </details>
                </>
              )}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="app">
      {/* ==================== STICKY WHITE MARKETPLACE HEADER ==================== */}
      <header className="topbar">
        <div className="topbar-inner">
          <BrandButton onClick={() => go('Dashboard')} />

          <form className="search-combo" onSubmit={handleHeaderSearch} role="search">
            <div className="search-cat">
              <IconTag size={15} />
              <select
                aria-label="Filter category"
                value={cat}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCat(nextCat);
                  if (view !== 'Products') go('Products', { q: headerQ.trim(), cat: nextCat });
                }}
              >
                <option value="">All Categories</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              className="search-input"
              type="search"
              aria-label="Search products by name or SKU"
              placeholder="Enter product name or SKU to search"
              value={headerQ}
              onChange={(e) => {
                setHeaderQ(e.target.value);
                if (view === 'Products') setQ(e.target.value);
              }}
            />
            <button type="submit" className="search-submit" aria-label="Search">
              <IconSearch size={18} />
            </button>
          </form>

          <div className="topbar-right">
            {buyer && (
              <button type="button" className="btn-outline-pill" onClick={() => go('Cart')}>
                <IconCart size={15} /> Cart ({cartCount})
              </button>
            )}
            {admin && (
              <button
                type="button"
                className="btn-outline-pill"
                onClick={() => {
                  if (view !== 'Products') go('Products');
                  setTimeout(() => addSectionRef.current?.scrollIntoView({ behavior: 'smooth' }), 150);
                }}
              >
                <IconPlus size={15} /> Add Product
              </button>
            )}
            {superAdmin && (
              <button type="button" className="btn-outline-pill" onClick={() => go('Distributors')}>
                <IconBuilding size={15} /> Manage Sellers
              </button>
            )}

            <nav className="icon-nav" aria-label="Primary navigation">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="icon-nav-btn"
                  aria-current={view === item.key}
                  onClick={() => go(item.key)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="nav-count">{item.badge}</span>
                  )}
                </button>
              ))}
            </nav>

            {/* Account dropdown modeled on Screenshot 4 */}
            <div className="account-wrap" ref={accountRef}>
              <button
                type="button"
                className="icon-nav-btn"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-current={view === 'Settings'}
                onClick={() => setAccountOpen((o) => !o)}
              >
                <IconUser size={19} />
                <span className="icon-nav-label">
                  Account <IconChevronDown size={12} />
                </span>
              </button>

              {accountOpen && (
                <div className="account-menu" role="menu">
                  <div className="account-head">
                    <div className="account-cta">
                      <b>{me.name}</b>
                      <small>{me.email}</small>
                    </div>
                    <p className="account-role">
                      Signed in as <strong>{ROLE_LABEL[me.role] ?? me.role}</strong>
                      {me.distributor ? ` · ${me.distributor}` : ''}
                    </p>
                  </div>
                  <div className="account-items">
                    <button className="account-item" role="menuitem" onClick={() => go('Dashboard')}>
                      <IconHome size={16} /> Dashboard
                    </button>
                    <button className="account-item" role="menuitem" onClick={() => go('Products')}>
                      <IconBox size={16} /> Products Catalogue
                    </button>
                    <button className="account-item" role="menuitem" onClick={() => go('Orders')}>
                      <IconOrders size={16} /> {buyer ? 'My Orders' : 'Orders & Invoices'}
                    </button>
                    {buyer && (
                      <button className="account-item" role="menuitem" onClick={() => go('Cart')}>
                        <IconCart size={16} /> Shopping Cart
                        {cartCount > 0 && <span className="account-tag">{cartCount}</span>}
                      </button>
                    )}
                    {admin && (
                      <button className="account-item" role="menuitem" onClick={() => go('Buyers')}>
                        <IconUsers size={16} /> Manage Buyers
                      </button>
                    )}
                    {superAdmin && (
                      <button className="account-item" role="menuitem" onClick={() => go('Distributors')}>
                        <IconBuilding size={16} /> Distributors
                      </button>
                    )}
                    {!buyer && (
                      <button className="account-item" role="menuitem" onClick={() => go('Activity')}>
                        <IconActivity size={16} /> Activity Log
                      </button>
                    )}
                    <div className="account-divider" />
                    <button className="account-item" role="menuitem" onClick={() => go('Settings')}>
                      <IconSettings size={16} /> Settings
                      <span className="account-tag">PROFILE</span>
                    </button>
                    <button className="account-item danger" role="menuitem" onClick={signOut}>
                      <IconLogout size={16} /> Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ==================== INDIGO HERO / CONSISTENT PAGE BANNER ==================== */}
      {view === 'Dashboard' ? (
        <section className="hero">
          <div className="hero-inner">
            <div className="hero-top">
              <div className="hero-copy">
                <h1>
                  {superAdmin
                    ? 'Platform Command Center'
                    : admin
                    ? `${me.distributor} Workspace`
                    : `Welcome back, ${me.name}`}
                </h1>
                <p>
                  {superAdmin
                    ? 'Monitor active distributors, orders, inventory alerts, and platform audit logs in one place.'
                    : admin
                    ? 'Manage your product catalogue, stock levels, buyer accounts, order approvals, and GST invoices.'
                    : `Browse ${me.distributor}'s live wholesale catalogue, manage your cart, and track your orders.`}
                </p>
              </div>
              <div className="hero-pills">
                <button className="pill-cta" onClick={() => go('Products')}>
                  <IconBox size={15} /> {buyer ? 'Browse Catalogue' : 'View Products'} <IconArrowRight size={14} />
                </button>
                {buyer && (
                  <button className="pill-cta teal" onClick={() => go('Cart')}>
                    <IconCart size={15} /> Cart ({cartCount}) <IconArrowRight size={14} />
                  </button>
                )}
                {admin && (
                  <button className="pill-cta teal" onClick={() => go('Orders', { status: 'PLACED' })}>
                    <IconOrders size={15} /> Approvals <IconArrowRight size={14} />
                  </button>
                )}
                {superAdmin && (
                  <button className="pill-cta teal" onClick={() => go('Distributors')}>
                    <IconBuilding size={15} /> Distributors <IconArrowRight size={14} />
                  </button>
                )}
                <button className="pill-cta amber" onClick={() => go('Orders')}>
                  <IconFileText size={15} /> {buyer ? 'My Orders' : 'All Orders'} <IconArrowRight size={14} />
                </button>
              </div>
            </div>

            {/* Live Stats Strip inside Hero */}
            {d && (
              <div className="hero-stats">
                {d.distributors !== null && (
                  <div className="hero-stat">
                    <strong>{d.distributors}</strong>
                    <span>Distributors</span>
                  </div>
                )}
                <div className="hero-stat">
                  <strong>{d.products}</strong>
                  <span>Products</span>
                </div>
                <div className="hero-stat">
                  <strong>{d.orders}</strong>
                  <span>Orders</span>
                </div>
                {!buyer && (
                  <div className="hero-stat">
                    <strong>{d.lowStock?.length ?? 0}</strong>
                    <span>Low Stock</span>
                  </div>
                )}
                {insight && (
                  <div className="hero-stat">
                    <strong>{inr(insight.value)}</strong>
                    <span>{buyer ? 'Total Purchases' : 'Approved Sales'}</span>
                  </div>
                )}
              </div>
            )}

            {/* White tile tray inside Indigo Hero (matching "Trending on IndiaMART") */}
            {insight?.top?.length > 0 ? (
              <div className="hero-tray">
                <div className="hero-tray-head">
                  <h2>{buyer ? 'Your Most Ordered Items' : 'Top Moving Products'}</h2>
                  <button
                    className="link-btn"
                    style={{ color: '#e2e6ff' }}
                    onClick={() => go('Products')}
                  >
                    See all <IconArrowRight size={13} />
                  </button>
                </div>
                <div className="hero-tray-grid">
                  {insight.top.slice(0, 6).map((t: any) => (
                    <button
                      key={t.name}
                      type="button"
                      className="trend-tile"
                      onClick={() => go('Products', { q: t.name })}
                    >
                      <span className="trend-icon teal">{initials(t.name)}</span>
                      <b>{t.name}</b>
                      <small>{t.quantity} units ordered</small>
                    </button>
                  ))}
                </div>
              </div>
            ) : !buyer && d?.lowStock?.length > 0 ? (
              <div className="hero-tray">
                <div className="hero-tray-head">
                  <h2>Attention: Low Stock Products</h2>
                  <button
                    className="link-btn"
                    style={{ color: '#e2e6ff' }}
                    onClick={() => go('Products')}
                  >
                    Restock now <IconArrowRight size={13} />
                  </button>
                </div>
                <div className="hero-tray-grid">
                  {d.lowStock.slice(0, 6).map((p: any, i: number) => (
                    <button
                      key={i}
                      type="button"
                      className="trend-tile"
                      onClick={() => go('Products', { q: p.name })}
                    >
                      <span className="trend-icon warn">
                        <IconAlert size={22} />
                      </span>
                      <b>{p.name}</b>
                      <small>{p.stock - p.reserved} units left</small>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="page-banner">
          <div className="page-banner-inner">
            <div>
              <div className="breadcrumb">
                <button type="button" onClick={() => go('Dashboard')}>
                  Dashboard
                </button>
                <span>/</span>
                <span>{invoice ? `Invoice ${invoice.invoice.number}` : view}</span>
              </div>
              <h1>{invoice ? `Tax Invoice ${invoice.invoice.number}` : view}</h1>
              <p>
                {view === 'Products' && 'Browse products by category, search SKUs, manage stock and photos.'}
                {view === 'Cart' && 'Review quantities and GST breakdown before placing your order.'}
                {view === 'Orders' &&
                  (invoice
                    ? `Issued ${day(invoice.invoice.issuedAt)} for Order #${invoice.number}`
                    : 'Track order status, advance fulfillment, cancel before shipping, and view invoices.')}
                {view === 'Buyers' && 'Create and manage buyer accounts under your distributor.'}
                {view === 'Distributors' && 'Onboard new distributors and control tenant access.'}
                {view === 'Activity' && 'Recent actions across catalogue, stock, orders, and accounts.'}
                {view === 'Settings' && 'Update your display name and account password.'}
              </p>
            </div>
            <div className="hero-pills">
              {view === 'Orders' && invoice && (
                <>
                  <button className="pill-cta teal" onClick={() => window.print()}>
                    <IconPrinter size={15} /> Print / Save PDF
                  </button>
                  <button className="pill-cta ghost-dark" onClick={() => setInvoice(null)}>
                    Back to Orders
                  </button>
                </>
              )}
              {view === 'Orders' && !invoice && (
                <button
                  className="pill-cta teal"
                  disabled={!shownOrders.length}
                  onClick={() => exportCsv(shownOrders)}
                >
                  <IconDownload size={15} /> Export CSV
                </button>
              )}
              {view === 'Products' && admin && (
                <button
                  className="pill-cta teal"
                  onClick={() => addSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                >
                  <IconPlus size={15} /> New Product / Category
                </button>
              )}
              {view === 'Cart' && (
                <button className="pill-cta" onClick={() => go('Products')}>
                  <IconBox size={15} /> Continue Browsing
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== MAIN CONTENT ==================== */}
      <main className="main">
        {error && (
          <div className="alert" role="alert">
            <IconAlert size={18} />
            <span className="grow">{error}</span>
            <button className="btn sm ghost" onClick={() => setError('')}>
              Dismiss
            </button>
          </div>
        )}
        {notice && (
          <div className="alert info" role="status">
            <IconCheck size={18} />
            <span>{notice}</span>
          </div>
        )}

        {view !== 'Settings' && !d && !error && (
          <div className="empty">
            <b>Loading {view.toLowerCase()}...</b>
          </div>
        )}

        {/* ==================== DASHBOARD ==================== */}
        {view === 'Dashboard' && d && (
          <>
            <div className="kpi-grid">
              {d.distributors !== null && (
                <div className="kpi-card">
                  <span className="kpi-icon">
                    <IconBuilding size={20} />
                  </span>
                  <div>
                    <small>Distributors</small>
                    <strong>{d.distributors}</strong>
                  </div>
                </div>
              )}
              <div className="kpi-card">
                <span className="kpi-icon teal">
                  <IconBox size={20} />
                </span>
                <div>
                  <small>Active Products</small>
                  <strong>{d.products}</strong>
                </div>
              </div>
              <div className="kpi-card">
                <span className="kpi-icon">
                  <IconOrders size={20} />
                </span>
                <div>
                  <small>Total Orders</small>
                  <strong>{d.orders}</strong>
                </div>
              </div>
              {!buyer && (
                <div className="kpi-card">
                  <span className="kpi-icon amber">
                    <IconAlert size={20} />
                  </span>
                  <div>
                    <small>Low Stock Alerts</small>
                    <strong>{d.lowStock.length}</strong>
                  </div>
                </div>
              )}
            </div>

            <div className={buyer ? 'stack' : 'two-col'}>
              {insight && (
                <section className="card">
                  <div className="section-head">
                    <div>
                      <h3>{buyer ? 'Your Purchase Summary' : 'Sales Insights'}</h3>
                      <span className="section-sub">Approved, packed, shipped, and delivered orders (incl. GST)</span>
                    </div>
                    <span className={`pill ${insight.pending > 0 ? 'warn' : 'active'}`}>
                      {insight.pending} awaiting approval
                    </span>
                  </div>
                  <p className="price-lg">{inr(insight.value)}</p>
                  {insight.top.length > 0 ? (
                    <ul className="bar-list">
                      {insight.top.map((t: any) => (
                        <li key={t.name} className="bar-row">
                          <div className="bar-meta">
                            <b>{t.name}</b>
                            <span style={{ color: 'var(--muted)' }}>{t.quantity} units</span>
                          </div>
                          <div className="bar-track">
                            <div
                              className="bar-fill"
                              style={{ width: `${Math.max(8, (t.quantity / insight.top[0].quantity) * 100)}%` }}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="section-sub" style={{ marginTop: 12 }}>
                      No approved orders yet. Once orders are approved, top-selling products will appear here.
                    </p>
                  )}
                </section>
              )}

              {!buyer && (
                <section className="card">
                  <div className="section-head">
                    <h3>Low Stock Alerts</h3>
                    <button className="link-btn" onClick={() => go('Products')}>
                      Manage <IconArrowRight size={13} />
                    </button>
                  </div>
                  {d.lowStock.length === 0 ? (
                    <p className="section-sub">All products are comfortably stocked above their alert levels.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Product</th>
                            <th className="num-col">Available</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.lowStock.map((p: any, i: number) => (
                            <tr key={i}>
                              <td>
                                <b>{p.name}</b>
                              </td>
                              <td className="num-col">
                                <span className={`pill ${p.stock - p.reserved <= 0 ? 'low' : 'warn'}`}>
                                  {p.stock - p.reserved} left
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Explore by Category (Screenshot 2 style) */}
            {cats.length > 0 && (
              <section>
                <div className="section-head">
                  <h2>Explore by Category</h2>
                  <button className="link-btn" onClick={() => go('Products')}>
                    View all products <IconArrowRight size={13} />
                  </button>
                </div>
                <div className="cat-grid">
                  {cats.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="cat-card"
                      onClick={() => go('Products', { cat: c.id })}
                    >
                      <span className="cat-card-icon">{initials(c.name)}</span>
                      <b>{c.name}</b>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Indigo Feature Strip (Screenshot 3 style) */}
            <section className="callout-banner">
              <div>
                <div className="eyebrow">Order Workflow</div>
                <h3>
                  {buyer
                    ? 'Place Your Next Wholesale Order in Seconds'
                    : admin
                    ? 'Keep Inventory & GST Invoices Up to Date'
                    : 'Track Every Tenant From One Dashboard'}
                </h3>
                <p>
                  {buyer
                    ? 'Prices and GST rates are locked at checkout. Stock is reserved immediately so you never get oversold.'
                    : 'Move orders step by step from Placed to Delivered. Invoices generate automatically when approved.'}
                </p>
                <div className="callout-chips">
                  <span className="callout-chip">
                    <IconLayers size={13} /> Placed → Approved → Packed → Shipped → Delivered
                  </span>
                </div>
              </div>
              <button className="pill-cta" onClick={() => go(buyer ? 'Products' : 'Orders')}>
                {buyer ? 'Start Ordering' : 'Open Orders'} <IconArrowRight size={14} />
              </button>
            </section>
          </>
        )}

        {/* ==================== PRODUCTS ==================== */}
        {view === 'Products' && (
          <>
            <div className="toolbar">
              <input
                type="search"
                aria-label="Filter products by name or SKU"
                placeholder="Search by product name or SKU..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHeaderQ(e.target.value);
                }}
              />
              <select aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">All categories</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {(q || cat) && (
                <button
                  className="btn ghost sm"
                  onClick={() => {
                    setQ('');
                    setHeaderQ('');
                    setCat('');
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>

            {cats.length > 0 && (
              <div className="cat-strip" aria-label="Quick category filters">
                <button className={`cat-chip ${!cat ? 'active' : ''}`} onClick={() => setCat('')}>
                  All categories
                </button>
                {cats.map((c) => (
                  <button
                    key={c.id}
                    className={`cat-chip ${cat === c.id ? 'active' : ''}`}
                    onClick={() => setCat(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            {d?.length === 0 && (
              <div className="empty">
                <IconBox size={30} />
                <b>No products found</b>
                <span>Try clearing your search or category filter.</span>
              </div>
            )}

            {productGroups.map((group) => (
              <section key={group.title}>
                <div className="section-head">
                  <h2>{group.title}</h2>
                  <span className="section-sub">
                    {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="product-grid">{group.items.map(renderProductCard)}</div>
              </section>
            ))}

            {admin && (
              <section ref={addSectionRef} className="two-col-even">
                <div className="card">
                  <div className="section-head">
                    <h3>Add New Product</h3>
                  </div>
                  <Form
                    action="Add product"
                    onSubmit={send('products')}
                    fields={[
                      f('name', 'Product name', 'text', '', false, 'e.g. Energy drink case'),
                      f('sku', 'SKU', 'text', '', false, 'e.g. ED-500'),
                      f('description', 'Description (optional)', 'text', '', true, 'Short product details'),
                      f('hsn', 'HSN code (optional)', 'text', '', true, 'e.g. 2202'),
                      f('price', 'Unit price (₹)', 'number', '', false, '500'),
                      f('taxRate', 'GST %', 'number', 18),
                      f('stock', 'Opening stock', 'number', 0),
                      { name: 'categoryId', label: 'Category', options: catOptions, value: '' },
                    ]}
                  />
                </div>
                <div className="card">
                  <div className="section-head">
                    <h3>Add New Category</h3>
                  </div>
                  <Form
                    action="Add category"
                    onSubmit={send('categories')}
                    fields={[f('name', 'Category name', 'text', '', false, 'e.g. Beverages')]}
                  />
                  {cats.length > 0 && (
                    <div style={{ marginTop: 18 }}>
                      <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Existing categories</small>
                      <div className="row" style={{ marginTop: 8, gap: 6 }}>
                        {cats.map((c) => (
                          <span key={c.id} className="pill neutral">
                            {c.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </>
        )}

        {/* ==================== CART ==================== */}
        {view === 'Cart' &&
          d &&
          (d.length === 0 ? (
            <div className="empty">
              <IconCart size={34} />
              <b>Your cart is empty</b>
              <span>Browse the catalogue to add wholesale items.</span>
              <button className="btn" onClick={() => go('Products')}>
                Browse Products
              </button>
            </div>
          ) : (
            <div className="two-col">
              <div className="card-flat table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num-col">Unit Price</th>
                      <th>Quantity</th>
                      <th className="num-col">Line Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {d.map((i: any) => {
                      const avail = Number(i.product.stock) - Number(i.product.reserved);
                      const hidden = !i.product.active;
                      const short = hidden || Number(i.quantity) > avail;
                      const line = Number(i.quantity) * Number(i.product.price);
                      return (
                        <tr key={i.productId}>
                          <td>
                            <b>{i.product.name}</b>
                            <small style={{ display: 'block', color: short ? 'var(--red-700)' : 'var(--muted)' }}>
                              {hidden
                                ? 'No longer available. Remove this item.'
                                : `GST ${Number(i.product.taxRate)}% · ${avail} available${short ? ' (reduce quantity)' : ''}`}
                            </small>
                          </td>
                          <td className="num-col">{inr(i.product.price)}</td>
                          <td>
                            <input
                              className="qty-input"
                              type="number"
                              min="1"
                              aria-label={`Quantity of ${i.product.name}`}
                              defaultValue={i.quantity}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val > 0 && val !== i.quantity) {
                                  run('cart', 'POST', { productId: i.productId, quantity: val });
                                }
                              }}
                            />
                          </td>
                          <td className="num-col">
                            <b>{inr(line)}</b>
                          </td>
                          <td className="num-col">
                            <button
                              className="btn sm danger"
                              onClick={() => run('cart', 'POST', { productId: i.productId, quantity: 0 }, 'Item removed')}
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <aside className="card">
                <div className="section-head">
                  <h3>Order Summary</h3>
                </div>
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span>{inr(cartSummary.subtotal)}</span>
                </div>
                <div className="summary-row">
                  <span>Estimated GST</span>
                  <span>{inr(cartSummary.tax)}</span>
                </div>
                <div className="summary-total">
                  <span>Total Payable</span>
                  <span>{inr(cartSummary.total)}</span>
                </div>
                {cartHasShortage && (
                  <p className="form-status err" style={{ marginTop: 10 }}>
                    Some items are unavailable or exceed stock. Fix them before placing your order.
                  </p>
                )}
                <button
                  className="btn full"
                  style={{ marginTop: 16 }}
                  disabled={cartHasShortage}
                  onClick={async () => {
                    if (await run('orders', 'POST', undefined, 'Order placed successfully')) {
                      go('Orders');
                    }
                  }}
                >
                  Place order <IconArrowRight size={15} />
                </button>
                <p className="section-sub" style={{ marginTop: 10, textAlign: 'center' }}>
                  Prices & GST are frozen on checkout. Stock is reserved immediately.
                </p>
              </aside>
            </div>
          ))}

        {/* ==================== ORDERS & INVOICE ==================== */}
        {view === 'Orders' &&
          d &&
          (invoice ? (
            <section className="invoice-sheet">
              <div className="invoice-top">
                <div className="row" style={{ gap: 12 }}>
                  <BrandMark size={38} />
                  <div>
                    <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--indigo-950)' }}>
                      Tax Invoice
                    </h2>
                    <span className="section-sub">Invoice No: {invoice.invoice.number}</span>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className={`pill ${invoice.status.toLowerCase()}`}>{invoice.status.toLowerCase()}</span>
                  <div className="section-sub" style={{ marginTop: 6 }}>
                    Order #{invoice.number} · Issued {day(invoice.invoice.issuedAt)}
                  </div>
                </div>
              </div>

              <div className="invoice-parties">
                <div className="invoice-box">
                  <small>Supplied by</small>
                  <b>{invoice.invoice.sellerName}</b>
                  {invoice.invoice.sellerAddress && <div>{invoice.invoice.sellerAddress}</div>}
                  {invoice.invoice.sellerGstin && <div>GSTIN: {invoice.invoice.sellerGstin}</div>}
                </div>
                <div className="invoice-box">
                  <small>Billed to</small>
                  <b>{invoice.invoice.buyerName}</b>
                  {invoice.invoice.buyerAddress && <div>{invoice.invoice.buyerAddress}</div>}
                  <div>{invoice.invoice.buyerGstin ? `GSTIN: ${invoice.invoice.buyerGstin}` : 'Unregistered buyer'}</div>
                  <div>{invoice.invoice.buyerEmail}</div>
                </div>
              </div>

              <p className="section-sub">
                {invoice.invoice.interState ? 'Inter-state supply (IGST)' : 'Intra-state supply (CGST + SGST)'}
              </p>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>HSN</th>
                      <th className="num-col">Qty</th>
                      <th className="num-col">Rate</th>
                      <th className="num-col">Taxable</th>
                      <th className="num-col">GST</th>
                      <th className="num-col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((i: any) => {
                      const line = Math.round(Number(i.unitPrice) * 100) * Number(i.quantity);
                      const gst = Math.round((line * Number(i.taxRate)) / 100);
                      return (
                        <tr key={i.id}>
                          <td>
                            <b>{i.name}</b>
                          </td>
                          <td>{i.hsn ?? '-'}</td>
                          <td className="num-col">{i.quantity}</td>
                          <td className="num-col">{inr(i.unitPrice)}</td>
                          <td className="num-col">{inr(line / 100)}</td>
                          <td className="num-col">
                            {inr(gst / 100)} <small style={{ color: 'var(--muted)' }}>({Number(i.taxRate)}%)</small>
                          </td>
                          <td className="num-col">
                            <b>{inr((line + gst) / 100)}</b>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="invoice-totals">
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span>{inr(invoice.subtotal)}</span>
                </div>
                {(invoice.invoice.interState
                  ? [['IGST', Math.round(Number(invoice.tax) * 100)]]
                  : [
                      ['CGST', Math.floor(Math.round(Number(invoice.tax) * 100) / 2)],
                      ['SGST', Math.ceil(Math.round(Number(invoice.tax) * 100) / 2)],
                    ]
                ).map(([label, paise]) => (
                  <div className="summary-row" key={label}>
                    <span>{label}</span>
                    <span>{inr(Number(paise) / 100)}</span>
                  </div>
                ))}
                <div className="summary-total">
                  <span>Grand Total</span>
                  <span>{inr(invoice.total)}</span>
                </div>
              </div>

              <p className="section-sub">
                <b>Amount in words:</b> {amountInWords(Number(invoice.total))}
              </p>

              <div className="row no-print" style={{ justifyContent: 'flex-end' }}>
                <button className="btn ghost" onClick={() => setInvoice(null)}>
                  Back to Orders
                </button>
                <button className="btn" onClick={() => window.print()}>
                  <IconPrinter size={15} /> Print / Save PDF
                </button>
              </div>
            </section>
          ) : (
            <>
              <div className="cat-strip" aria-label="Order status filters">
                {['', ...ORDER_STEPS, 'CANCELLED'].map((s) => {
                  const key = s || 'ALL';
                  return (
                    <button
                      key={key}
                      className={`cat-chip ${status === s ? 'active' : ''}`}
                      onClick={() => setStatus(s)}
                    >
                      {s ? s.charAt(0) + s.slice(1).toLowerCase() : 'All'} ({orderCounts[key] ?? 0})
                    </button>
                  );
                })}
              </div>

              <div className="toolbar">
                <input
                  type="search"
                  aria-label="Search orders"
                  placeholder="Search by order number or buyer name..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <button className="btn ghost" disabled={!shownOrders.length} onClick={() => exportCsv(shownOrders)}>
                  <IconDownload size={15} /> Export CSV
                </button>
              </div>

              {shownOrders.length === 0 ? (
                <div className="empty">
                  <IconOrders size={30} />
                  <b>No orders found</b>
                  <span>Orders matching your current filter will appear here.</span>
                </div>
              ) : (
                <div className="stack">
                  {shownOrders.map((o) => {
                    const next = NEXT_STATUS[o.status];
                    const canCancel =
                      (admin && ['PLACED', 'APPROVED', 'PACKED'].includes(o.status)) ||
                      (buyer && o.status === 'PLACED');
                    const stepIndex = ORDER_STEPS.indexOf(o.status);

                    return (
                      <article key={o.id} className="order-card">
                        <div className="order-head">
                          <div>
                            <span className="order-num">Order #{o.number}</span>
                            <div className="order-meta">
                              {o.buyer.name} ({o.buyer.email}) · {day(o.createdAt)}
                              {superAdmin && ` · ${o.distributor?.name}`}
                            </div>
                          </div>
                          <span className={`pill ${o.status.toLowerCase()}`}>{o.status.toLowerCase()}</span>
                        </div>

                        {o.status !== 'CANCELLED' && (
                          <div className="stepper" aria-label={`Order progress: ${o.status}`}>
                            {ORDER_STEPS.map((st, idx) => (
                              <div
                                key={st}
                                className={`step ${idx < stepIndex ? 'done' : idx === stepIndex ? 'current' : ''}`}
                              >
                                <div className="step-bar" />
                                <span>{st}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="order-items-line">
                          {o.items.map((i: any) => `${i.name} × ${i.quantity}`).join(' · ')}
                        </div>

                        <div className="order-foot">
                          <div>
                            <span className="section-sub">Total (incl. GST) </span>
                            <span className="price">{inr(o.total)}</span>
                          </div>
                          <div className="row">
                            {admin && next && (
                              <button
                                className="btn sm"
                                onClick={() =>
                                  run(`orders/${o.id}`, 'PATCH', { status: next }, `Order #${o.number} marked ${next.toLowerCase()}`)
                                }
                              >
                                Mark {next.toLowerCase()}
                              </button>
                            )}
                            {o.invoice && (
                              <button className="btn sm ghost" onClick={() => setInvoice(o)}>
                                <IconFileText size={14} /> View Invoice
                              </button>
                            )}
                            {canCancel && (
                              <button
                                className="btn sm danger"
                                onClick={() =>
                                  window.confirm(`Cancel order #${o.number}?`) &&
                                  run(`orders/${o.id}`, 'PATCH', { status: 'CANCELLED' }, `Order #${o.number} cancelled`)
                                }
                              >
                                Cancel Order
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          ))}

        {/* ==================== BUYERS ==================== */}
        {view === 'Buyers' && d && (
          <div className="two-col">
            {directoryList('buyers', 'Buyer')}
            <section className="card">
              <div className="section-head">
                <h3>Add New Buyer</h3>
              </div>
              <Form
                action="Add buyer"
                onSubmit={send('buyers')}
                fields={[
                  f('name', 'Business or person name', 'text', '', false, 'e.g. Kiran Traders'),
                  f('email', 'Email address', 'email', '', false, 'buyer@example.com'),
                  f('password', 'Temporary password', 'password', '', false, 'Min 8 characters'),
                  f('gstin', 'GSTIN (optional)', 'text', '', true, 'e.g. 29AAGFK2231M1Z6'),
                  f('address', 'Billing address (optional)', 'text', '', true, 'City, State, PIN'),
                ]}
              />
            </section>
          </div>
        )}

        {/* ==================== DISTRIBUTORS ==================== */}
        {view === 'Distributors' && d && (
          <div className="two-col">
            {directoryList('distributors', 'Distributor')}
            <section className="card">
              <div className="section-head">
                <h3>Add New Distributor</h3>
              </div>
              <Form
                action="Add distributor"
                onSubmit={send('distributors')}
                fields={[
                  f('name', 'Business name', 'text', '', false, 'e.g. Apex Wholesale'),
                  f('gstin', 'GSTIN (optional)', 'text', '', true, 'e.g. 29AABCS1429B1ZB'),
                  f('address', 'Registered address (optional)', 'text', '', true, 'City, State, PIN'),
                  f('adminName', 'Admin full name', 'text', '', false, 'e.g. Priya Sharma'),
                  f('email', 'Admin email', 'email', '', false, 'admin@apex.in'),
                  f('password', 'Temporary password', 'password', '', false, 'Min 8 characters'),
                ]}
              />
            </section>
          </div>
        )}

        {/* ==================== ACTIVITY LOG ==================== */}
        {view === 'Activity' &&
          d &&
          (d.length === 0 ? (
            <div className="empty">
              <IconActivity size={30} />
              <b>No activity logged yet</b>
              <span>Creates, updates, stock adjustments, and order status changes will show here.</span>
            </div>
          ) : (
            <div className="card-flat table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Actor</th>
                    {superAdmin && <th>Distributor</th>}
                    <th>Action</th>
                    <th>Entity</th>
                    <th className="num-col">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {d.map((a: any) => {
                    const cls =
                      a.action === 'CANCELLED' || a.action === 'SUSPEND'
                        ? 'off'
                        : a.action === 'DELIVERED' || a.action === 'ACTIVATE'
                        ? 'active'
                        : a.action === 'STOCK'
                        ? 'warn'
                        : 'placed';
                    return (
                      <tr key={a.id}>
                        <td>
                          <div className="person-cell">
                            <span className="avatar">{initials(a.actor)}</span>
                            <b>{a.actor}</b>
                          </div>
                        </td>
                        {superAdmin && (
                          <td style={{ color: 'var(--ink-2)' }}>{a.distributor ?? 'Platform'}</td>
                        )}
                        <td>
                          <span className={`pill ${cls}`}>{a.action.toLowerCase()}</span>
                        </td>
                        <td>{a.entity}</td>
                        <td className="num-col" style={{ color: 'var(--muted)' }}>
                          {dateTime(a.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

        {/* ==================== SETTINGS ==================== */}
        {view === 'Settings' && (
          <div className="two-col">
            <div className="stack">
              <section className="card">
                <div className="section-head">
                  <h3>Profile & Password</h3>
                </div>
                <Form
                  action="Save settings"
                  resetOnSuccess={false}
                  onSubmit={async (v) => {
                    await api('me', 'PATCH', v);
                    await loadMe();
                  }}
                  fields={[
                    f('name', 'Your display name', 'text', me.name),
                    ...(buyer
                      ? [
                          f('gstin', 'GSTIN (printed on new invoices)', 'text', me.gstin ?? '', true, '15 characters'),
                          f('address', 'Billing address', 'text', me.address ?? '', true, 'City, State, PIN'),
                        ]
                      : []),
                    f('password', 'Current password (only to change password)', 'password', '', true),
                    f('newPassword', 'New password (optional, min 8 chars)', 'password', '', true),
                  ]}
                />
              </section>

              {admin && (
                <section className="card">
                  <div className="section-head">
                    <h3>Distributor Invoice Details</h3>
                  </div>
                  <p className="section-sub" style={{ marginBottom: 12 }}>
                    Applied to newly approved invoices. Existing issued invoices keep their frozen snapshot.
                  </p>
                  <Form
                    action="Save invoice details"
                    resetOnSuccess={false}
                    onSubmit={async (v) => {
                      await api('me/distributor', 'PATCH', v);
                      await loadMe();
                    }}
                    fields={[
                      f('gstin', 'GSTIN', 'text', me.distributorGstin ?? '', true, 'e.g. 29AABCS1429B1ZB'),
                      f('address', 'Registered address', 'text', me.distributorAddress ?? '', true, 'City, State, PIN'),
                    ]}
                  />
                </section>
              )}
            </div>
            <aside className="card stack">
              <div className="person-cell">
                <span className="avatar" style={{ width: 48, height: 48, fontSize: '1.1rem' }}>
                  {initials(me.name)}
                </span>
                <div>
                  <b style={{ fontSize: '1.05rem' }}>{me.name}</b>
                  <small>{me.email}</small>
                </div>
              </div>
              <div className="account-divider" />
              <div className="summary-row">
                <span>Role</span>
                <span className="pill placed">{ROLE_LABEL[me.role] ?? me.role}</span>
              </div>
              <div className="summary-row">
                <span>Distributor</span>
                <b>{me.distributor ?? 'Platform-wide'}</b>
              </div>
              {admin && me.distributorGstin && (
                <div className="summary-row">
                  <span>GSTIN</span>
                  <span>{me.distributorGstin}</span>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      {/* ==================== FOOTER ==================== */}
      <footer className="footer">
        <div className="footer-inner">
          <div className="row" style={{ gap: 8 }}>
            <BrandMark size={22} />
            <b>B2Base</b>
            <span>· Multi-tenant B2B Order Management</span>
          </div>
          <span>
            Signed in as {me.name} ({ROLE_LABEL[me.role] ?? me.role})
          </span>
        </div>
      </footer>

      {showTop && (
        <button
          type="button"
          className="back-top"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <IconArrowUp size={18} />
        </button>
      )}
    </div>
  );
}
