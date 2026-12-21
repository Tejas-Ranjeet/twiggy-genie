import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Loader2,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Package,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChat } from './api';
import type { CartSummary, DietType, Order, ToolTraceItem, UserProfile } from '../shared/types';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system-event';
  content: string;
  toolTrace?: ToolTraceItem[];
  streaming?: boolean;
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 arriving in 30 mins',
  'Kuch light aur veg mangao dinner ke liye',
  'What are my favorite restaurants from past orders?',
  'Something nice',
];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showLanding, setShowLanding] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [sideTab, setSideTab] = useState<'cart' | 'orders'>('cart');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [voiceTts, setVoiceTts] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadWorkspace = async () => {
    const [prof, cartData, ordersData, histData] = await Promise.all([
      api.getProfile(),
      api.getCart(),
      api.getOrders(),
      api.getChatHistory(),
    ]);
    setUser(prof.user);
    setCart(cartData);
    setOrders(ordersData.orders);
    setMessages(
      histData.messages.map((m, idx) => ({
        id: `hist_${idx}`,
        role: m.role,
        content: m.content,
      }))
    );
    setShowLanding(false);
  };

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    loadWorkspace()
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch('/api/orders/stream/live', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            const dataLine = part.split('\n').find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            const updated: Order = JSON.parse(dataLine.slice(5).trim());
            setOrders((prev) => {
              const exists = prev.some((o) => o.id === updated.id);
              return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
            });
            setMessages((prev) => [
              ...prev,
              {
                id: `ord_evt_${Date.now()}_${updated.status}`,
                role: 'system-event',
                content: `Order ${updated.id} (${updated.restaurant_name}) · ${updated.status.replace(/_/g, ' ')}`,
              },
            ]);
          }
        }
      } catch {
        // disconnected
      }
    })();

    return () => controller.abort();
  }, [user?.id]);

  const speakText = (text: string) => {
    if (!voiceTts || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 350));
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    if (!textOverride) setInput('');
    setErrorBanner(null);
    setSending(true);

    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text },
      { id: assistantMsgId, role: 'assistant', content: '', toolTrace: [], streaming: true },
    ]);

    try {
      await streamChat(text, {
        onToolStart: (item) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    toolTrace: [
                      ...(m.toolTrace || []),
                      { id: item.id, tool: item.tool, args: item.args, duration_ms: 0 },
                    ],
                  }
                : m
            )
          );
        },
        onToolResult: (item) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    toolTrace: (m.toolTrace || []).map((t) => (t.id === item.id ? item : t)),
                  }
                : m
            )
          );
        },
        onToken: (tok) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: m.content + tok } : m
            )
          );
        },
        onCart: (newCart) => setCart(newCart),
        onOrder: (newOrder) => {
          setOrders((prev) => [newOrder, ...prev]);
          setSideTab('orders');
        },
        onDone: (res) => {
          setCart(res.cart);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: res.reply,
                    toolTrace: res.tool_trace,
                    streaming: false,
                  }
                : m
            )
          );
          speakText(res.reply);
        },
        onError: (msg) => {
          setErrorBanner(msg);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: `Error: ${msg}`, streaming: false } : m
            )
          );
        },
      });
    } catch (err: any) {
      setErrorBanner(err.message);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId ? { ...m, content: `Error: ${err.message}`, streaming: false } : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorBanner('Voice input requires Chrome or Edge.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        handleSend(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleCheckoutFromCart = async () => {
    try {
      setErrorBanner(null);
      const preview = await api.previewOrder();
      if (preview.requires_high_value_confirmation) {
        const ok = window.confirm(
          `Order total is ₹${preview.cart.total} (exceeds ₹2,000). Confirm placing this order?`
        );
        if (!ok) return;
      }
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirmation
      );
      setOrders((prev) => [order, ...prev]);
      setCart(await api.getCart());
      setSideTab('orders');
    } catch (err: any) {
      setErrorBanner(err.message);
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
    setShowLanding(false);
  };

  if (authLoading) {
    return (
      <div className="landing-page" style={{ display: 'grid', placeItems: 'center' }}>
        <Loader2 size={28} color="#fc8019" />
      </div>
    );
  }

  if (!user || showLanding) {
    return (
      <LandingView
        signedInUser={user}
        onBackToApp={() => setShowLanding(false)}
        onSuccess={loadWorkspace}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          type="button"
          className="brand"
          style={{ background: 'none', border: 'none', padding: 0 }}
          onClick={() => setShowLanding(true)}
          title="View landing page"
        >
          <div className="brand-badge">T</div>
          <span>Twiggy Genie</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="pill">
            <MapPin size={12} /> {user.city}
          </span>
          <span className="pill accent">Diet: {user.diet}</span>
          <span className="pill">
            Allergens: {user.allergens.length > 0 ? user.allergens.join(', ') : 'none'}
          </span>
          <span className="pill">Budget: ₹{user.default_budget}</span>

          <button
            className="btn"
            title="Toggle voice readback"
            onClick={() => setVoiceTts((v) => !v)}
          >
            {voiceTts ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button className="btn" onClick={() => setShowProfile(true)}>
            <Settings size={15} /> Profile
          </button>

          <button
            className="btn"
            onClick={async () => {
              await api.clearChatHistory();
              setMessages([]);
            }}
          >
            New Chat
          </button>

          <button className="btn" onClick={handleLogout} title="Log out">
            <LogOut size={15} />
          </button>
        </div>
      </header>

      {errorBanner && (
        <div
          style={{
            background: '#fef2f2',
            borderBottom: '1px solid #fecaca',
            padding: '8px 20px',
            fontSize: 13,
            color: '#b91c1c',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{errorBanner}</span>
          <button
            style={{ background: 'none', border: 'none', color: '#b91c1c', fontWeight: 600 }}
            onClick={() => setErrorBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="main-grid">
        <section className="chat-pane">
          <div className="chat-messages">
            {messages.length === 0 && (
              <div className="empty-state">
                <div className="brand-badge" style={{ margin: '0 auto 12px' }}>
                  T
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: 18 }}>Hi {user.name}</h3>
                <p style={{ margin: 0, color: '#4b5563', fontSize: 14 }}>
                  Tell me what you'd like to eat in <strong>{user.city}</strong>. Your{' '}
                  <strong>{user.diet}</strong> diet
                  {user.allergens.length > 0 ? ` and ${user.allergens.join(', ')} allergy` : ''}{' '}
                  guardrails are active on every order.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`msg-row ${m.role}`}>
                {m.toolTrace && m.toolTrace.length > 0 && (
                  <details className="tool-trace">
                    <summary>
                      <Wrench size={13} />
                      {m.toolTrace.length} tool call{m.toolTrace.length > 1 ? 's' : ''}
                    </summary>
                    {m.toolTrace.map((t) => (
                      <div key={t.id} className="tool-item">
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <code>{t.tool}</code>
                          <span style={{ color: '#6b7280' }}>
                            {t.duration_ms ? `${t.duration_ms}ms` : 'running...'}
                          </span>
                        </div>
                        <pre className="tool-pre">{JSON.stringify(t.args, null, 2)}</pre>
                        {t.error ? (
                          <pre className="tool-pre" style={{ color: '#b91c1c', background: '#fef2f2' }}>
                            Error: {t.error}
                          </pre>
                        ) : t.result !== undefined ? (
                          <pre className="tool-pre">
                            {JSON.stringify(t.result, null, 2).slice(0, 600)}
                          </pre>
                        ) : null}
                      </div>
                    ))}
                  </details>
                )}

                <div className="msg-bubble">
                  {m.content || (m.streaming ? 'Checking restaurants & menus...' : '')}
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="suggestions-bar">
            {QUICK_PROMPTS.map((p) => (
              <button key={p} className="chip" onClick={() => handleSend(p)} disabled={sending}>
                {p}
              </button>
            ))}
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <button
              type="button"
              className={`btn ${listening ? 'btn-danger' : ''}`}
              onClick={toggleVoiceInput}
              title="Voice input"
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask for a dish, cuisine, or budget in English or Hinglish..."
              disabled={sending}
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
              {sending ? <Loader2 size={16} /> : <Send size={16} />}
              Send
            </button>
          </form>
        </section>

        <aside className="side-pane">
          <div className="side-tabs">
            <button
              className={`side-tab ${sideTab === 'cart' ? 'active' : ''}`}
              onClick={() => setSideTab('cart')}
            >
              <ShoppingBag size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Cart ({cart?.item_count || 0})
            </button>
            <button
              className={`side-tab ${sideTab === 'orders' ? 'active' : ''}`}
              onClick={() => setSideTab('orders')}
            >
              <Package size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Orders ({orders.length})
            </button>
          </div>

          <div className="side-content">
            {sideTab === 'cart' ? (
              !cart || cart.items.length === 0 ? (
                <div className="card" style={{ color: '#6b7280', fontSize: 13 }}>
                  Your cart is empty. Ask Genie to search restaurants and add items.
                </div>
              ) : (
                <>
                  <div className="card">
                    <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 2 }}>
                      {cart.restaurant_name}
                    </div>
                    <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 10 }}>
                      Est. {cart.estimated_eta_minutes} mins · {user.address}
                    </div>
                    {cart.items.map((item) => (
                      <div key={item.dish_id} className="cart-item-row">
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 500 }}>{item.dish_name}</div>
                          <div style={{ fontSize: 12, color: '#6b7280' }}>
                            ₹{item.unit_price} · Spice {item.spice_level}/5
                          </div>
                        </div>
                        <div className="qty-controls">
                          <button
                            onClick={async () =>
                              setCart(await api.setCartQuantity(item.dish_id, item.quantity - 1))
                            }
                          >
                            -
                          </button>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{item.quantity}</span>
                          <button
                            onClick={async () =>
                              setCart(await api.setCartQuantity(item.dish_id, item.quantity + 1))
                            }
                          >
                            +
                          </button>
                        </div>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            minWidth: 48,
                            textAlign: 'right',
                          }}
                        >
                          ₹{item.line_total}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="card" style={{ fontSize: 13 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ color: '#6b7280' }}>Item total</span>
                      <span>₹{cart.subtotal}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ color: '#6b7280' }}>Delivery fee</span>
                      <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 700,
                        fontSize: 15,
                        paddingTop: 10,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <span>To pay</span>
                      <span>₹{cart.total}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-danger"
                      onClick={async () => setCart(await api.clearCart())}
                    >
                      <Trash2 size={14} /> Clear
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={handleCheckoutFromCart}
                    >
                      <CheckCircle2 size={15} /> Place Order
                    </button>
                  </div>
                </>
              )
            ) : orders.length === 0 ? (
              <div className="card" style={{ color: '#6b7280', fontSize: 13 }}>
                No orders placed yet.
              </div>
            ) : (
              orders.map((ord) => (
                <div key={ord.id} className="card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{ord.id}</strong>
                    <span className={`status-badge status-${ord.status}`}>{ord.status}</span>
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{ord.restaurant_name}</div>
                  <div style={{ fontSize: 12.5, color: '#6b7280', margin: '4px 0 10px' }}>
                    {ord.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>₹{ord.total}</span>
                    {ord.status !== 'DELIVERED' && ord.status !== 'CANCELLED' && (
                      <button
                        className="btn btn-danger"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={async () => {
                          const updated = await api.cancelOrder(ord.id);
                          setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onSaved={(u) => {
            setUser(u);
            setShowProfile(false);
          }}
        />
      )}
    </div>
  );
}

function LandingView({
  signedInUser,
  onBackToApp,
  onSuccess,
}: {
  signedInUser: UserProfile | null;
  onBackToApp: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('demo@twiggy.in');
  const [password, setPassword] = useState('demo1234');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [evalToken, setEvalToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loginDemo = async () => {
    if (signedInUser) {
      onBackToApp();
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.login('demo@twiggy.in', 'demo1234');
      setStoredToken(res.token);
      await onSuccess();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateQuickEvalToken = async () => {
    const res = await fetch('/api/eval/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 }),
    });
    const data = await res.json();
    if (data.token) {
      setEvalToken(data.token);
      setCopied(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({
              email,
              password,
              name: name || 'Twiggy User',
              city,
              address,
              diet,
              allergens,
              default_budget: budget,
            });
      setStoredToken(res.token);
      await onSuccess();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const mcpUrl = `${origin}/mcp`;

  return (
    <div className="landing-page">
      <header className="landing-header">
        <nav className="landing-nav">
          <div className="brand">
            <div className="brand-badge">T</div>
            <span>Twiggy Genie</span>
          </div>

          <div className="nav-links">
            <a href="#capabilities" className="nav-link">
              Capabilities
            </a>
            <a href="#mcp-connect" className="nav-link">
              MCP Integration
            </a>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {signedInUser ? (
              <button className="btn btn-primary" onClick={onBackToApp}>
                Open App ({signedInUser.name}) <ArrowRight size={14} />
              </button>
            ) : (
              <button className="btn btn-primary" onClick={loginDemo} disabled={loading}>
                Try Demo <ArrowRight size={14} />
              </button>
            )}
          </div>
        </nav>
      </header>

      <div className="landing-hero-wrap">
        <div className="landing-container">
          <section className="landing-hero">
            <div>
              <div className="hero-kicker">Model Context Protocol · Streamable HTTP</div>
              <h1 className="hero-title">
                Food delivery built for <span>every assistant</span> and your own web chat.
              </h1>
              <p className="hero-sub">
                Search 120 restaurants and 3,000 dishes across 6 Indian cities, build carts, and
                place confirmed orders from Claude, Cursor, or Genie — with diet, allergen, and
                budget guardrails enforced in backend code.
              </p>

              <div className="hero-actions">
                <button className="btn btn-primary btn-lg" onClick={loginDemo} disabled={loading}>
                  {signedInUser ? 'Return to Genie Chat' : loading ? 'Signing in...' : 'Open Live Demo'}
                  <ArrowRight size={16} />
                </button>
                <a href="#mcp-connect" className="btn btn-lg" style={{ textDecoration: 'none' }}>
                  <Terminal size={16} /> Connect MCP Client
                </a>
              </div>

              <div className="stats-row">
                <div className="stat-item">
                  <strong>6 Cities</strong>
                  <span>Bengaluru, Mumbai, Delhi +3</span>
                </div>
                <div className="stat-item">
                  <strong>3,000 Dishes</strong>
                  <span>Veg, Jain, Egg & Non-Veg</span>
                </div>
                <div className="stat-item">
                  <strong>8 MCP Tools</strong>
                  <span>Typed Zod schemas & auth</span>
                </div>
              </div>
            </div>

            <div className="auth-card">
              {signedInUser ? (
                <div>
                  <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>Signed in as {signedInUser.name}</h3>
                  <p style={{ margin: '0 0 18px', fontSize: 13, color: '#6b7280' }}>
                    {signedInUser.city} · {signedInUser.diet} · Budget ₹{signedInUser.default_budget}
                  </p>
                  <button className="btn btn-primary" style={{ width: '100%' }} onClick={onBackToApp}>
                    Continue to Genie Chat <ArrowRight size={15} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="auth-tabs">
                    <button
                      type="button"
                      className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
                      onClick={() => setMode('login')}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
                      onClick={() => {
                        setMode('signup');
                        if (email === 'demo@twiggy.in') {
                          setEmail('');
                          setPassword('');
                        }
                      }}
                    >
                      Create Account
                    </button>
                  </div>

                  {error && (
                    <div
                      style={{
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#b91c1c',
                        padding: '8px 12px',
                        borderRadius: 8,
                        fontSize: 13,
                        marginBottom: 12,
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <form onSubmit={submit}>
                    {mode === 'signup' && (
                      <div className="field">
                        <label>Full Name</label>
                        <input value={name} onChange={(e) => setName(e.target.value)} required />
                      </div>
                    )}
                    <div className="field">
                      <label>Email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                    </div>

                    {mode === 'signup' && (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div className="field">
                            <label>City</label>
                            <select value={city} onChange={(e) => setCity(e.target.value)}>
                              {CITIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label>Diet</label>
                            <select value={diet} onChange={(e) => setDiet(e.target.value as DietType)}>
                              <option value="veg">Vegetarian</option>
                              <option value="jain">Jain</option>
                              <option value="eggetarian">Eggetarian</option>
                              <option value="nonveg">Non-Veg</option>
                            </select>
                          </div>
                        </div>

                        <div className="field">
                          <label>Delivery Address (optional)</label>
                          <input
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="Defaults to city center"
                          />
                        </div>

                        <div className="field">
                          <label>Default Budget (₹)</label>
                          <input
                            type="number"
                            value={budget}
                            onChange={(e) => setBudget(Number(e.target.value))}
                          />
                        </div>

                        <div className="field">
                          <label>Allergens</label>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {ALLERGENS.map((a) => {
                              const active = allergens.includes(a);
                              return (
                                <button
                                  type="button"
                                  key={a}
                                  className={`chip ${active ? 'selected' : ''}`}
                                  onClick={() =>
                                    setAllergens((prev) =>
                                      active ? prev.filter((x) => x !== a) : [...prev, a]
                                    )
                                  }
                                >
                                  {a}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}

                    <button className="btn btn-dark" style={{ width: '100%' }} disabled={loading}>
                      {loading
                        ? 'Signing in...'
                        : mode === 'login'
                          ? 'Sign In (Demo Pre-filled)'
                          : 'Create Account'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        </div>
      </div>

      <section id="capabilities" className="landing-container">
        <h2 className="section-heading">Built for deterministic commerce</h2>
        <p className="section-sub">
          Every order passes through server-side validation before reaching the kitchen simulator.
        </p>

        <div className="feature-grid">
          <div className="feature-card">
            <div className="feature-icon">
              <ShieldCheck size={18} color="#15803d" />
            </div>
            <h4>Strict Diet & Allergen Gates</h4>
            <p>
              <code>add_to_cart</code> and <code>preview_order</code> reject incompatible Veg, Jain,
              or Eggetarian dishes and allergen conflicts in backend code, regardless of prompt wording.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <Wrench size={18} color="#fc8019" />
            </div>
            <h4>Two-Step Confirmation IDs</h4>
            <p>
              <code>place_order</code> requires an unexpired, single-use <code>confirmation_id</code>{' '}
              from <code>preview_order</code>, plus explicit re-confirmation for orders above ₹2,000.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <Package size={18} color="#111827" />
            </div>
            <h4>Live Tracking & Closed-Store Rules</h4>
            <p>
              Calculates ETA from prep time + Haversine distance, blocks closed restaurants, and
              streams <code>PLACED → DELIVERED</code> updates in real time.
            </p>
          </div>
        </div>
      </section>

      <section id="mcp-connect" className="mcp-section">
        <div className="landing-container">
          <div className="mcp-panel">
            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 19 }}>Connect an external MCP client</h3>
              <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#4b5563' }}>
                Generate a scoped Bearer token via <code>POST /api/eval/token</code> and connect
                Claude Desktop, Cursor, or MCP Inspector to <code>{mcpUrl}</code>.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={generateQuickEvalToken}>
                  <Terminal size={14} /> Generate Test Token
                </button>
                {evalToken && (
                  <button
                    className="btn"
                    onClick={() => {
                      navigator.clipboard.writeText(evalToken);
                      setCopied(true);
                    }}
                  >
                    <Copy size={14} /> {copied ? 'Copied' : 'Copy Token'}
                  </button>
                )}
              </div>
              {evalToken && (
                <div className="code-box" style={{ marginTop: 12 }}>
                  {`Authorization: Bearer ${evalToken}`}
                </div>
              )}
            </div>

            <div className="code-box">
              {`curl -X POST ${origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

# Streamable HTTP MCP Endpoint
${mcpUrl}`}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function ProfileModal({
  user,
  onClose,
  onSaved,
}: {
  user: UserProfile;
  onClose: () => void;
  onSaved: (u: UserProfile) => void;
}) {
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateProfile({
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      onSaved(res.user);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0, fontSize: 17 }}>Profile & Guardrails</h3>
        <form onSubmit={save}>
          <div className="field">
            <label>City</label>
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Delivery Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} required />
          </div>
          <div className="field">
            <label>Diet</label>
            <select value={diet} onChange={(e) => setDiet(e.target.value as DietType)}>
              <option value="veg">Vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
            </select>
          </div>
          <div className="field">
            <label>Default Budget (₹)</label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label>Allergens</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    type="button"
                    key={a}
                    className={`chip ${active ? 'selected' : ''}`}
                    onClick={() =>
                      setAllergens((prev) =>
                        active ? prev.filter((x) => x !== a) : [...prev, a]
                      )
                    }
                  >
                    {a}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
