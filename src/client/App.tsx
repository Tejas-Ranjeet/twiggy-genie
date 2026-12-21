import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bike,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Layers,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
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
    kitchen: 'The Healthy Kitchen',
    rating: '4.6 (1.2k)',
    eta: '30–35 min',
    delivery: 'Free Delivery',
    description:
      'Discover the best restaurants, explore diverse cuisines, and get your favourite food delivered fast.',
    price: 260,
    image: '/images/dish-salad.jpg',
    prompt: 'Order a healthy vegetarian salad bowl under 300 with no peanuts',
  },
  {
    name: 'Mysore Masala Dosa',
    kitchen: 'Chaat Hub 1',
    rating: '4.7 (1.8k)',
    eta: '20–25 min',
    delivery: 'Free Delivery',
    description:
      'Crispy golden fermented crepe with spiced potato masala, fresh coconut chutney, and hot sambar.',
    price: 240,
    image: '/images/dish-dosa.jpg',
    prompt: 'Order something spicy South Indian like masala dosa under 300',
  },
  {
    name: 'Hyderabadi Veg Biryani',
    kitchen: 'Royal Corner 4',
    rating: '4.5 (2.1k)',
    eta: '25–30 min',
    delivery: 'Free Delivery',
    description:
      'Fragrant basmati rice slow-cooked with saffron, mint, whole spices, and cool cucumber raita.',
    price: 295,
    image: '/images/dish-biryani.jpg',
    prompt: 'Order a veg biryani under 320 arriving quickly',
  },
];

const CUISINE_TILES = [
  { label: 'All', icon: '🥗' },
  { label: 'North Indian', icon: '🍛' },
  { label: 'South Indian', icon: '🥞' },
  { label: 'Chinese', icon: '🍜' },
  { label: 'Biryani', icon: '🍲' },
  { label: 'Street Food', icon: '🌮' },
  { label: 'Healthy', icon: '🥑' },
  { label: 'Seafood', icon: '🍤' },
  { label: 'Desserts', icon: '🧁' },
];

const RESTAURANT_IMAGES = [
  '/images/rest-1.jpg',
  '/images/rest-2.jpg',
  '/images/rest-3.jpg',
  '/images/rest-4.jpg',
];

interface FeaturedRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  price_band: number;
}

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
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showMcpModal, setShowMcpModal] = useState(false);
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
      body: JSON.stringify({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      }),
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
    <div className="tg-landing">
      <div className="tg-hero-bg">
        <nav className="tg-nav">
          <button
            type="button"
            className="wordmark"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <span>twiggy</span>
            <span className="wordmark-script">genie</span>
          </button>

          <div className="tg-nav-links">
            <a href="#home" className="tg-nav-link active">
              Home
            </a>
            <a href="#cities" className="tg-nav-link">
              Restaurants
            </a>
            <a href="#how-it-works" className="tg-nav-link">
              How It Works
            </a>
            <a
              href="#mcp"
              className="tg-nav-link"
              onClick={(e) => {
                e.preventDefault();
                setShowMcpModal(true);
              }}
            >
              MCP API
            </a>
            <a href="#highlights" className="tg-nav-link">
              Developer
            </a>
            <a href="#why" className="tg-nav-link">
              About
            </a>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="btn" onClick={() => launchDemo()} disabled={loading}>
              <Sparkles size={14} color="#4f8f29" /> Try Genie
            </button>
            <button
              className="btn btn-primary"
              onClick={() => (signedInUser ? onBackToApp() : setShowAuthModal(true))}
            >
              <User size={14} /> {signedInUser ? signedInUser.name : 'Login / Sign Up'}
            </button>
          </div>
        </nav>

        <section id="home" className="tg-hero">
          <div>
            <div className="hero-badge">
              <Sparkles size={13} /> GenAI + MCP Powered
            </div>
            <h1 className="hero-brand-title" style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 6 }}>
              <span>
                Twiggy <span style={{ color: '#4f8f29' }}>Genie</span>
              </span>
              <svg width="26" height="26" viewBox="0 0 26 26" fill="none" style={{ marginTop: -4 }}>
                <path d="M5 10L2 4M13 8L15 2M19 14L25 11" stroke="#4f8f29" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </h1>
            <h2 className="hero-sub-title">Order Food from Any AI Assistant</h2>
            <p className="hero-copy">
              Your AI food ordering agent, powered by MCP. Tell Genie what you want — cuisine,
              budget, dietary needs — and get it ordered safely, every time.
            </p>

            <ul className="hero-checks">
              <li>
                <CheckCircle2 size={17} color="#4f8f29" /> Natural language ordering
              </li>
              <li>
                <CheckCircle2 size={17} color="#4f8f29" /> Diet, allergen &amp; budget-aware
              </li>
              <li>
                <CheckCircle2 size={17} color="#4f8f29" /> Built on Model Context Protocol (MCP)
              </li>
            </ul>

            <div className="hero-cta-group">
              <button
                className="btn btn-primary btn-lg"
                onClick={() => launchDemo()}
                disabled={loading}
              >
                {signedInUser ? 'Open Genie Chat' : loading ? 'Opening...' : 'Try Genie Now'}{' '}
                <ArrowRight size={16} />
              </button>
              <button className="btn btn-lg" onClick={() => setShowMcpModal(true)}>
                <Code2 size={16} /> Explore MCP API
              </button>
            </div>
          </div>

          <div className="mockup-window">
            <div className="mockup-header">
              <div className="mockup-avatar">
                <Sparkles size={15} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>Twiggy Genie</div>
                <div style={{ fontSize: 11, color: '#6e7867' }}>● AI Food Agent</div>
              </div>
            </div>

            <div className="mockup-body">
              <div className="mockup-chat">
                <div className="mock-user-msg">
                  Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm
                  vegetarian.
                </div>

                <div className="mock-bot-msg">
                  <div style={{ fontWeight: 600, color: '#161b13', marginBottom: 4 }}>
                    Found great options for you!
                  </div>
                  I've picked 2 vegetarian dishes under ₹300, no peanuts, and can be delivered in
                  ~28 mins. Would you like to add these to your cart?
                </div>

                <div className="mock-dish-row">
                  <img src="/images/dish-dosa.jpg" alt="Paneer Tikka Bowl" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 12 }}>Paneer Tikka Bowl</div>
                    <div style={{ fontSize: 10.5, color: '#6e7867' }}>
                      Punjabi · Veg · Medium Spicy
                    </div>
                  </div>
                  <strong style={{ fontSize: 12 }}>₹249</strong>
                  <span className="mock-check-box">
                    <Check size={11} />
                  </span>
                </div>

                <div className="mock-dish-row">
                  <img src="/images/dish-biryani.jpg" alt="Veg Hakka Noodles" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 12 }}>Veg Hakka Noodles</div>
                    <div style={{ fontSize: 10.5, color: '#6e7867' }}>Chinese · Veg · Spicy</div>
                  </div>
                  <strong style={{ fontSize: 12 }}>₹199</strong>
                  <span className="mock-check-box">
                    <Check size={11} />
                  </span>
                </div>

                <div className="mockup-actions">
                  <button
                    className="btn"
                    style={{ padding: '5px 10px', fontSize: 11 }}
                    onClick={() => launchDemo()}
                  >
                    Edit
                  </button>
                  <button
                    className="btn"
                    style={{ padding: '5px 10px', fontSize: 11 }}
                    onClick={() => launchDemo()}
                  >
                    View Cart (2)
                  </button>
                  <button
                    className="btn btn-primary"
                    style={{ padding: '5px 12px', fontSize: 11, marginLeft: 'auto' }}
                    onClick={() =>
                      launchDemo(
                        'Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian'
                      )
                    }
                  >
                    Place Order
                  </button>
                </div>
              </div>

              <div className="mockup-cart">
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontWeight: 700,
                      marginBottom: 10,
                    }}
                  >
                    <span>Your Cart (2)</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img
                        src="/images/dish-dosa.jpg"
                        alt=""
                        style={{ width: 26, height: 26, borderRadius: 6, objectFit: 'cover' }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 11 }}>Paneer Tikka Bowl</div>
                        <div style={{ color: '#6e7867', fontSize: 10 }}>₹249 × 1</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img
                        src="/images/dish-biryani.jpg"
                        alt=""
                        style={{ width: 26, height: 26, borderRadius: 6, objectFit: 'cover' }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 11 }}>Veg Hakka Noodles</div>
                        <div style={{ color: '#6e7867', fontSize: 10 }}>₹199 × 1</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      borderTop: '1px solid #e1e8d8',
                      paddingTop: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6e7867' }}>
                      <span>Subtotal</span>
                      <span>₹448</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6e7867' }}>
                      <span>Delivery</span>
                      <span>₹40</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 12.5 }}>
                      <span>Total</span>
                      <span>₹488</span>
                    </div>
                  </div>
                  <button
                    className="btn btn-primary"
                    style={{ width: '100%', marginTop: 10, padding: '7px', fontSize: 11.5 }}
                    onClick={() => launchDemo()}
                  >
                    Place Order
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Works with your favourite AI assistants */}
      <div className="ecosystem-bar">
        <div className="ecosystem-inner">
          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#485242' }}>
            Works with your favourite AI assistants
          </span>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span className="ai-pill-card">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#161b13" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9" />
                <path d="M8.5 9.5L15.5 14.5M15.5 9.5L8.5 14.5M12 6.5V17.5" />
              </svg>
              ChatGPT
            </span>
            <span className="ai-pill-card">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round">
                <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" />
              </svg>
              Claude
            </span>
            <span className="ai-pill-card">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="#3b82f6">
                <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2L12 2z" />
              </svg>
              Gemini
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, color: '#6e7867' }}>via</span>
            <span className="ai-pill-card" style={{ borderColor: '#cce2b6', background: '#f4f8ee' }}>
              <Link2 size={15} color="#4f8f29" /> MCP{' '}
              <span style={{ fontWeight: 500, color: '#6e7867', fontSize: 11.5 }}>
                Model Context Protocol
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* How Twiggy Genie Works */}
      <section id="how-it-works" className="tg-section tg-section-center">
        <h2 className="tg-h2">
          How <em>Twiggy Genie</em> Works
        </h2>
        <p className="tg-sub">Natural language → MCP tools → Real food, delivered.</p>

        <div className="steps-5">
          <div className="step-box">
            <div className="step-icon-tile">
              <MessageSquare size={22} />
            </div>
            <h4>You Ask</h4>
            <p>Tell Genie what you want in natural language.</p>
          </div>
          <ArrowRight size={18} color="#9ca3af" className="step-arrow" style={{ marginTop: 18 }} />
          <div className="step-box">
            <div className="step-icon-tile">
              <Cpu size={22} />
            </div>
            <h4>Genie Thinks</h4>
            <p>Understands your intent, checks your profile (diet, allergens, budget).</p>
          </div>
          <ArrowRight size={18} color="#9ca3af" className="step-arrow" style={{ marginTop: 18 }} />
          <div className="step-box">
            <div className="step-icon-tile">
              <Layers size={22} />
            </div>
            <h4>Uses MCP Tools</h4>
            <p>Searches restaurants, gets menu, adds to cart and previews order.</p>
          </div>
          <ArrowRight size={18} color="#9ca3af" className="step-arrow" style={{ marginTop: 18 }} />
          <div className="step-box">
            <div className="step-icon-tile">
              <ShieldCheck size={22} />
            </div>
            <h4>Safety Checks</h4>
            <p>Ensures no allergens, respects your diet, and budget limits.</p>
          </div>
          <ArrowRight size={18} color="#9ca3af" className="step-arrow" style={{ marginTop: 18 }} />
          <div className="step-box">
            <div className="step-icon-tile">
              <Bike size={22} />
            </div>
            <h4>Food is Ordered</h4>
            <p>You confirm, and we place the order and track it live.</p>
          </div>
        </div>
      </section>

      {/* Why Twiggy Genie? */}
      <section id="why" className="tg-section" style={{ paddingTop: 12 }}>
        <div className="why-split">
          <div>
            <h2 className="tg-h2" style={{ marginBottom: 22 }}>
              Why <em>Twiggy Genie</em>?
            </h2>
            <div className="why-list">
              <div className="why-item">
                <CheckCircle2 size={18} color="#4f8f29" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <h4>MCP-Native Integration</h4>
                  <p>Order from any MCP-capable AI assistant.</p>
                </div>
              </div>
              <div className="why-item">
                <CheckCircle2 size={18} color="#4f8f29" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <h4>Personalized &amp; Safe</h4>
                  <p>Respects your diet, allergens and budget.</p>
                </div>
              </div>
              <div className="why-item">
                <CheckCircle2 size={18} color="#4f8f29" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <h4>Multi-turn &amp; Flexible</h4>
                  <p>Edit, add, remove or swap items naturally.</p>
                </div>
              </div>
              <div className="why-item">
                <CheckCircle2 size={18} color="#4f8f29" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <h4>Transparent &amp; Reliable</h4>
                  <p>See tool calls, cart preview and live order status.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="device-showcase">
            <div className="laptop-wrap">
              <div className="laptop-frame">
                <div className="laptop-grid">
                  <div style={{ padding: 10, borderRight: '1px solid #e1e8d8', background: '#fafcf8' }}>
                    <div className="wordmark" style={{ fontSize: 13, marginBottom: 12 }}>
                      <span>twiggy</span>
                      <span className="wordmark-script" style={{ fontSize: 16 }}>
                        genie
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, color: '#485242' }}>
                      <strong style={{ color: '#3d731e' }}>Chat with Genie</strong>
                      <span>Restaurants</span>
                      <span>Orders</span>
                      <span>Cart (4)</span>
                      <span>Profile</span>
                    </div>
                  </div>

                  <div style={{ padding: 10, borderRight: '1px solid #e1e8d8', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontWeight: 700, borderBottom: '1px solid #e1e8d8', paddingBottom: 5 }}>
                      Genie Chat <span style={{ color: '#6e7867', fontWeight: 500 }}>· AI Food Agent</span>
                    </div>
                    <div style={{ alignSelf: 'flex-end', background: '#eaf4df', padding: '6px 8px', borderRadius: 8 }}>
                      Make it two and swap the paneer for something less spicy.
                    </div>
                    <div style={{ background: '#f8faf5', border: '1px solid #e1e8d8', padding: '7px 8px', borderRadius: 8 }}>
                      <strong>Sure! Updated your cart:</strong>
                      <div>• 2 × Veg Hakka Noodles (Spicy)</div>
                      <div>• 2 × Veg Korma Bowl (Mild)</div>
                      <div style={{ marginTop: 4, fontWeight: 700 }}>Total: ₹796</div>
                      <div>Shall I place the order?</div>
                    </div>
                  </div>

                  <div style={{ padding: 10 }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Your Cart (4)</div>
                    <div style={{ marginBottom: 6 }}>
                      <div style={{ fontWeight: 600 }}>Veg Hakka Noodles</div>
                      <div style={{ color: '#6e7867' }}>₹199 × 2 = ₹398</div>
                    </div>
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontWeight: 600 }}>Veg Korma Bowl</div>
                      <div style={{ color: '#6e7867' }}>₹199 × 2 = ₹398</div>
                    </div>
                    <div style={{ borderTop: '1px solid #e1e8d8', paddingTop: 6, fontWeight: 700 }}>
                      Total: ₹796
                    </div>
                  </div>
                </div>
              </div>
              <div className="laptop-base" />
            </div>

            <div className="phone-frame">
              <div className="phone-notch" />
              <div style={{ fontWeight: 700, marginBottom: 10 }}>Order #TG12847</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} color="#4f8f29" /> <span>Placed</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} color="#4f8f29" /> <span>Accepted</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} color="#4f8f29" /> <span>Preparing</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#3d731e' }}>
                  <CheckCircle2 size={14} color="#4f8f29" /> <span>Out for Delivery</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#9ca3af' }}>
                  <CheckCircle2 size={14} color="#d1d5db" /> <span>Delivered</span>
                </div>
              </div>
              <div
                style={{
                  marginTop: 12,
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: '#eaf4df',
                  textAlign: 'center',
                  fontWeight: 700,
                  color: '#3d731e',
                }}
              >
                ETA ~ 17 min
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Project Highlights */}
      <section id="highlights" className="tg-section" style={{ paddingTop: 12 }}>
        <h2 className="tg-h2" style={{ marginBottom: 20 }}>
          Project Highlights
        </h2>
        <div className="highlights-grid">
          <div className="highlight-card">
            <Store size={22} color="#4f8f29" />
            <h4>Complete Commerce API</h4>
            <p>Restaurants, menus, carts, orders and a live status simulator.</p>
          </div>
          <div className="highlight-card">
            <Link2 size={22} color="#4f8f29" />
            <h4>Twiggy MCP Server</h4>
            <p>Remote (Streamable HTTP), per-user auth, 8 typed tool functions.</p>
          </div>
          <div className="highlight-card">
            <Bot size={22} color="#4f8f29" />
            <h4>Genie Web Agent</h4>
            <p>Conversational ordering with visible tool calls and cart preview.</p>
          </div>
          <div className="highlight-card">
            <BarChart3 size={22} color="#4f8f29" />
            <h4>Evaluations &amp; Guardrails</h4>
            <p>25+ intent tests, constraint checks (diet, allergens, budget), and metrics.</p>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="tg-section" style={{ paddingTop: 8, paddingBottom: 36 }}>
        <div className="cta-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <img src="/images/dish-salad.jpg" alt="Fresh bowl" className="cta-bowl-img" />
            <div>
              <h2 className="tg-h2" style={{ marginBottom: 4 }}>
                Try <em>Twiggy Genie</em> Today
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: '#485242' }}>
                Experience the future of food ordering — conversational, safe and powered by MCP.
              </p>
            </div>
          </div>
          <button
            className="btn btn-primary btn-lg"
            onClick={() => launchDemo()}
            disabled={loading}
          >
            <Sparkles size={15} /> Start Ordering <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* Serving 6 Cities */}
      <div id="cities" className="cities-strip">
        <div className="cities-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
            <MapPin size={18} color="#4f8f29" /> Serving 6 Cities
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            {CITIES.map((c) => (
              <span key={c} className="city-pill-item">
                <MapPin size={13} color="#6e7867" /> {c}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="tg-footer">
        <div className="wordmark" style={{ fontSize: 20 }}>
          <span>twiggy</span>
          <span className="wordmark-script" style={{ fontSize: 25 }}>
            genie
          </span>
        </div>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', fontSize: 13, color: '#485242' }}>
          <a href="#home" style={{ color: 'inherit', textDecoration: 'none' }}>
            Home
          </a>
          <a href="#cities" style={{ color: 'inherit', textDecoration: 'none' }}>
            Restaurants
          </a>
          <a href="#how-it-works" style={{ color: 'inherit', textDecoration: 'none' }}>
            How It Works
          </a>
          <a
            href="#mcp"
            style={{ color: 'inherit', textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              setShowMcpModal(true);
            }}
          >
            MCP API
          </a>
          <a href="#highlights" style={{ color: 'inherit', textDecoration: 'none' }}>
            Developer
          </a>
          <a href="#why" style={{ color: 'inherit', textDecoration: 'none' }}>
            About
          </a>
        </div>
        <a
          href="https://github.com/Tejas-Ranjeet/twiggy-genie"
          target="_blank"
          rel="noreferrer"
          className="btn"
          style={{ textDecoration: 'none', padding: '6px 12px', fontSize: 12 }}
        >
          GitHub
        </a>
      </footer>

      {showMcpModal && (
        <div className="modal-backdrop" onClick={() => setShowMcpModal(false)}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, fontSize: 18 }}>Connect Any MCP Client</h3>
            <p style={{ fontSize: 13, color: '#485242', marginTop: 0 }}>
              Mint an isolated Bearer token via <code>POST /api/eval/token</code> and connect
              Claude Desktop, Cursor, or MCP Inspector to <code>{mcpUrl}</code>.
            </p>
            <div className="code-box" style={{ marginBottom: 12 }}>
              {`curl -X POST ${origin}/api/eval/token \\\n  -H "Content-Type: application/json" \\\n  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'\n\n# MCP Endpoint\n${mcpUrl}`}
            </div>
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
                  <Copy size={14} /> {copied ? 'Copied!' : 'Copy Token'}
                </button>
              )}
              <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setShowMcpModal(false)}>
                Close
              </button>
            </div>
            {evalToken && (
              <div className="code-box" style={{ marginTop: 10 }}>
                {`Authorization: Bearer ${evalToken}`}
              </div>
            )}
          </div>
        </div>
      )}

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
