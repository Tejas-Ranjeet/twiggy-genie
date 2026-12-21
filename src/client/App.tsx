import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Package,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  Trash2,
  User,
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

const FEATURED_DISHES = [
  {
    name: 'Green Goddess Salad Bowl',
    description:
      'Crisp garden greens, cherry tomatoes, toasted seeds, and fresh herb dressing — vegetarian and peanut-free.',
    price: 260,
    image: '/images/dish-salad.jpg',
    prompt: 'Order a healthy vegetarian salad bowl under 300 with no peanuts',
  },
  {
    name: 'Mysore Masala Dosa',
    description:
      'Crispy golden fermented crepe with spiced potato masala, fresh coconut chutney, and hot sambar.',
    price: 240,
    image: '/images/dish-dosa.jpg',
    prompt: 'Order something spicy South Indian like masala dosa under 300',
  },
  {
    name: 'Hyderabadi Veg Biryani',
    description:
      'Fragrant basmati rice slow-cooked with saffron, mint, whole spices, and cool cucumber raita.',
    price: 295,
    image: '/images/dish-biryani.jpg',
    prompt: 'Order a veg biryani under 320 arriving quickly',
  },
];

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
      <div className="editorial-landing" style={{ display: 'grid', placeItems: 'center' }}>
        <Loader2 size={28} color="#6da344" />
      </div>
    );
  }

  if (!user || showLanding) {
    return (
      <LandingView
        signedInUser={user}
        onBackToApp={() => setShowLanding(false)}
        onSuccess={loadWorkspace}
        onQuickOrderPrompt={(prompt) => {
          setInput(prompt);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          type="button"
          className="wordmark"
          onClick={() => setShowLanding(true)}
          title="Back to landing page"
        >
          <span>twiggy</span>
          <span className="wordmark-script">genie</span>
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
                <div
                  style={{
                    fontFamily: "'Caveat', cursive",
                    fontSize: 32,
                    color: '#548330',
                    marginBottom: 4,
                  }}
                >
                  Fresh & Ready, {user.name}
                </div>
                <p style={{ margin: 0, color: '#4e5648', fontSize: 14 }}>
                  Ask for food in <strong>{user.city}</strong>. Your{' '}
                  <strong>{user.diet}</strong> diet
                  {user.allergens.length > 0 ? ` and ${user.allergens.join(', ')} allergy` : ''}{' '}
                  guardrails are enforced on every item.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`msg-row ${m.role}`}>
                {m.toolTrace && m.toolTrace.length > 0 && (
                  <details className="tool-trace">
                    <summary>
                      <Wrench size={13} />
                      {m.toolTrace.length} MCP tool call{m.toolTrace.length > 1 ? 's' : ''}
                    </summary>
                    {m.toolTrace.map((t) => (
                      <div key={t.id} className="tool-item">
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <code>{t.tool}</code>
                          <span style={{ color: '#76806e' }}>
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
                <div className="card" style={{ color: '#76806e', fontSize: 13 }}>
                  Your cart is empty. Ask Genie to search restaurants and add items.
                </div>
              ) : (
                <>
                  <div className="card">
                    <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>
                      {cart.restaurant_name}
                    </div>
                    <div style={{ fontSize: 12, color: '#76806e', marginBottom: 10 }}>
                      Est. {cart.estimated_eta_minutes} mins · {user.address}
                    </div>
                    {cart.items.map((item) => (
                      <div key={item.dish_id} className="cart-item-row">
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{item.dish_name}</div>
                          <div style={{ fontSize: 12, color: '#76806e' }}>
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
                            fontWeight: 700,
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
                      <span style={{ color: '#76806e' }}>Item total</span>
                      <span>₹{cart.subtotal}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ color: '#76806e' }}>Delivery fee</span>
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
              <div className="card" style={{ color: '#76806e', fontSize: 13 }}>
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
                  <div style={{ fontSize: 12.5, color: '#76806e', margin: '4px 0 10px' }}>
                    {ord.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ fontWeight: 700 }}>₹{ord.total}</span>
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
  onQuickOrderPrompt,
}: {
  signedInUser: UserProfile | null;
  onBackToApp: () => void;
  onSuccess: () => Promise<void>;
  onQuickOrderPrompt: (prompt: string) => void;
}) {
  const [dishIdx, setDishIdx] = useState(0);
  const [showAuthModal, setShowAuthModal] = useState(false);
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

  const dish = FEATURED_DISHES[dishIdx];

  const launchDemo = async (prefillPrompt?: string) => {
    if (prefillPrompt) onQuickOrderPrompt(prefillPrompt);
    if (signedInUser) {
      onBackToApp();
      return;
    }
    setLoading(true);
    try {
      const res = await api.login('demo@twiggy.in', 'demo1234');
      setStoredToken(res.token);
      await onSuccess();
    } catch (err: any) {
      setError(err.message);
      setShowAuthModal(true);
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

  const submitAuth = async (e: React.FormEvent) => {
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
      setShowAuthModal(false);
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
    <div className="editorial-landing">
      <div className="hero-viewport">
        <nav className="editorial-nav">
        <button type="button" className="wordmark" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <span>twiggy</span>
          <span className="wordmark-script">genie</span>
        </button>

        <div className="editorial-links">
          <a href="#discover" className="editorial-link active">
            Discover
          </a>
          <a href="#cities" className="editorial-link">
            Top Cities
          </a>
          <a href="#services" className="editorial-link">
            Services
          </a>
          <a href="#mcp-connect" className="editorial-link">
            MCP API
          </a>
        </div>

        <div className="nav-icon-group">
          <a href="#cities" className="icon-circle-btn" title="Top Cities">
            <Heart size={16} />
          </a>
          <button
            className="icon-circle-btn"
            onClick={() => launchDemo()}
            title="Open Genie Cart & Chat"
          >
            <ShoppingBag size={16} />
          </button>
          <button
            className="icon-circle-btn"
            onClick={() => (signedInUser ? onBackToApp() : setShowAuthModal(true))}
            title={signedInUser ? `Signed in as ${signedInUser.name}` : 'Sign In / Sign Up'}
            style={
              signedInUser
                ? { background: '#6da344', color: '#fff', borderColor: '#6da344' }
                : undefined
            }
          >
            <User size={16} />
          </button>
        </div>
      </nav>

      <section id="discover" className="editorial-hero">
        <div>
          <h1 className="stacked-headline">
            <span className="headline-super">SUPER</span>
            <span className="headline-script">Delicious</span>
            <span className="headline-fresh">FRESH FOOD</span>
          </h1>

          <p className="hero-desc">{dish.description}</p>

          <div className="hero-cta-row">
            <button
              className="btn btn-primary btn-lg"
              onClick={() => launchDemo()}
              disabled={loading}
            >
              {signedInUser ? 'Open Genie Chat' : loading ? 'Opening...' : 'Order your Food'}
              <ArrowDownRight size={16} />
            </button>
            <a
              href="#services"
              className="btn btn-soft btn-lg"
              style={{ textDecoration: 'none' }}
            >
              How It Works
            </a>
          </div>

          <div className="meta-strip">
            <span>6 Cities</span>
            <span>·</span>
            <span>120 Restaurants</span>
            <span>·</span>
            <span>3,000 Dishes</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#548330',
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              Sign In / Register
            </button>
          </div>
        </div>

        <div className="plate-stage">
          <div className="plate-carousel-wrap">
            <button
              className="carousel-arrow prev"
              aria-label="Previous dish"
              onClick={() =>
                setDishIdx((i) => (i - 1 + FEATURED_DISHES.length) % FEATURED_DISHES.length)
              }
            >
              <ChevronLeft size={18} />
            </button>

            <div className="plate-circle">
              <div className="plate-inner">
                <img src={dish.image} alt={dish.name} />
              </div>
            </div>

            <button
              className="carousel-arrow next"
              aria-label="Next dish"
              onClick={() => setDishIdx((i) => (i + 1) % FEATURED_DISHES.length)}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="floating-dish-card">
            <div>
              <div className="dish-card-title">{dish.name}</div>
              <div className="dish-card-desc">{dish.description}</div>
            </div>
            <div className="dish-card-action">
              <button
                className="plus-circle-btn"
                title={`Ask Genie for ${dish.name}`}
                onClick={() => launchDemo(dish.prompt)}
              >
                <Plus size={16} />
              </button>
              <span className="dish-price-tag">₹{dish.price}</span>
            </div>
          </div>
        </div>
      </section>
      </div>

      <section id="services" className="editorial-section">
        <div className="section-inner">
          <div className="section-kicker">How It Works</div>
          <h2 className="section-title">Fresh food ordering with code-enforced safety</h2>

          <div className="feature-grid">
            <div className="feature-card">
              <ShieldCheck size={22} color="#548330" />
              <h4>Diet & Allergen Guardrails</h4>
              <p>
                Every item is checked in backend code against your Veg, Jain, Eggetarian, or
                Non-Veg profile and allergen list before it can ever enter your cart.
              </p>
            </div>
            <div className="feature-card">
              <Wrench size={22} color="#548330" />
              <h4>Two-Step Order Confirmation</h4>
              <p>
                <code>preview_order</code> generates a short-lived <code>confirmation_id</code>{' '}
                required by <code>place_order</code>, with extra confirmation above ₹2,000.
              </p>
            </div>
            <div className="feature-card">
              <Package size={22} color="#548330" />
              <h4>Live Kitchen Simulator</h4>
              <p>
                Calculates real delivery ETA from prep time and distance, blocks closed kitchens,
                and pushes live <code>PLACED → DELIVERED</code> updates into chat.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="cities" className="editorial-section tinted">
        <div className="section-inner">
          <div className="section-kicker">Top Cities</div>
          <h2 className="section-title">120 curated kitchens across 6 Indian cities</h2>
          <div className="cities-row">
            {CITIES.map((c) => (
              <span key={c} className="city-badge">
                {c}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section id="mcp-connect" className="editorial-section">
        <div className="section-inner">
          <div className="mcp-box">
            <div>
              <div className="section-kicker">MCP Streamable HTTP</div>
              <h3 style={{ margin: '0 0 8px', fontSize: 21 }}>
                Order from Claude Desktop, Cursor, or MCP Inspector
              </h3>
              <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#4e5648' }}>
                Generate an isolated user bearer token via <code>POST /api/eval/token</code> and
                connect to <code>{mcpUrl}</code>.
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

# MCP Endpoint
${mcpUrl}`}
            </div>
          </div>
        </div>
      </section>

      {showAuthModal && (
        <div className="modal-backdrop" onClick={() => setShowAuthModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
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

            <form onSubmit={submitAuth}>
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

              <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In (Demo Pre-filled)'
                    : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      )}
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
