import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bike,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Code2,
  Compass,
  Copy,
  Cpu,
  Github,
  History,
  Layers,
  Link2,
  Linkedin,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Store,
  Terminal,
  Trash2,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Wrench,
  Youtube,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChat } from './api';
import { MASCOT } from './mascots';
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

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="md-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Markdown table (handles ASCII hyphen, en-dash, em-dash, non-breaking hyphen)
    if (
      line.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s\-–—‑:|]+\|?$/.test(lines[i + 1].trim()) &&
      lines[i + 1].includes('|') &&
      /[\-–—‑]/.test(lines[i + 1])
    ) {
      const headers = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(
          lines[i]
            .trim()
            .split('|')
            .slice(1, -1)
            .map((c) => c.trim())
        );
        i++;
      }
      blocks.push(
        <div key={`tbl_${blocks.length}`} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInlineMarkdown(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInlineMarkdown(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <div key={`h_${blocks.length}`} style={{ fontWeight: 700, fontSize: 14.5, color: '#161b13', marginTop: 2 }}>
          {renderInlineMarkdown(headingMatch[1])}
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    if (/^[-•*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-•*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-•*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul_${blocks.length}`}>
          {items.map((it, ii) => (
            <li key={ii}>{renderInlineMarkdown(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('|') &&
      !/^[-•*]\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p_${blocks.length}`}>
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInlineMarkdown(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="md-content">{blocks}</div>;
}

function getStatusMascot(status: string): string {
  if (status === 'OUT_FOR_DELIVERY') return MASCOT.onTheWay;
  if (status === 'DELIVERED') return MASCOT.delivered;
  if (status === 'CANCELLED') return MASCOT.error;
  return MASCOT.orderPlaced;
}

function getActiveToolMascot(toolTrace?: ToolTraceItem[]): { img: string; label: string } {
  const last = toolTrace?.[toolTrace.length - 1];
  if (!last) return { img: MASCOT.thinking, label: 'Thinking...' };
  if (last.tool === 'search_restaurants' || last.tool === 'get_menu') {
    return { img: MASCOT.searching, label: 'Searching Restaurants...' };
  }
  if (last.tool === 'add_to_cart' || last.tool === 'view_cart') {
    return { img: MASCOT.addingToCart, label: 'Adding to Cart...' };
  }
  if (last.tool === 'place_order') {
    return { img: MASCOT.orderPlaced, label: 'Order Placed!' };
  }
  return { img: MASCOT.thinking, label: 'Thinking...' };
}

function useRoute() {
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (to: string, replace = false) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== to) {
      if (replace) window.history.replaceState({}, '', to);
      else window.history.pushState({}, '', to);
    }
    setPath(to);
    window.scrollTo({ top: 0 });
  };

  return { path, navigate };
}

export default function App() {
  const { path, navigate } = useRoute();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [sessions, setSessions] = useState<
    { id: string; title: string; message_count: number; updated_at: string }[]
  >([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [sideTab, setSideTab] = useState<'cart' | 'orders'>('cart');
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED'>('ALL');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceTts, setVoiceTts] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'auto' | 'en-IN' | 'hi-IN'>('auto');
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const voiceTtsRef = useRef(false);
  const continuousVoiceRef = useRef(false);
  const sendingRef = useRef(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopAllSpeech = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    voiceTtsRef.current = voiceTts;
    if (!voiceTts) {
      continuousVoiceRef.current = false;
      setContinuousVoice(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      stopAllSpeech();
    }
  }, [voiceTts]);

  useEffect(() => {
    sendingRef.current = sending;
  }, [sending]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const refreshSessions = async () => {
    const data = await api.getChatSessions();
    setSessions(data.sessions || []);
  };

  const loadWorkspace = async () => {
    const [prof, cartData, ordersData, histData, sessData] = await Promise.all([
      api.getProfile(),
      api.getCart(),
      api.getOrders(),
      api.getChatHistory(),
      api.getChatSessions(),
    ]);
    setUser(prof.user);
    setCart(cartData);
    setOrders(ordersData.orders);
    setSessions(sessData.sessions || []);
    setActiveSessionId(histData.session_id || null);
    setMessages(
      histData.messages.map((m, idx) => ({
        id: `hist_${idx}`,
        role: m.role,
        content: m.content,
      }))
    );
  };

  useEffect(() => {
    if (path === '/orders') setSideTab('orders');
    if (path === '/chat') setSideTab('cart');
  }, [path]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSidebarExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const resumeContinuousListening = () => {
    if (!continuousVoiceRef.current || sendingRef.current) return;
    setTimeout(() => {
      if (continuousVoiceRef.current && !sendingRef.current && !activeAudioRef.current) {
        startListening();
      }
    }, 280);
  };

  const speakWithBrowserFallback = (clean: string, targetLang: 'en-IN' | 'hi-IN') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resumeContinuousListening();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = targetLang;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase() && /neerja|swara|prabhat|madhur|natural|google/i.test(v.name)) ||
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
    if (preferred) utter.voice = preferred;
    utter.onend = () => resumeContinuousListening();
    utter.onerror = () => resumeContinuousListening();
    window.speechSynthesis.speak(utter);
  };

  const speakText = async (text: string, force = false) => {
    if (!force && !voiceTtsRef.current) return;
    stopAllSpeech();
    const clean = text
      .replace(/\|[^\n]*\|/g, ' ')
      .replace(/[#*_`~>-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 480);
    if (!clean) {
      resumeContinuousListening();
      return;
    }

    const fallbackLang: 'en-IN' | 'hi-IN' =
      voiceLang === 'hi-IN' || (voiceLang === 'auto' && /[\u0900-\u097F]/.test(clean)) ? 'hi-IN' : 'en-IN';

    try {
      const token = getStoredToken();
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: clean, lang: voiceLang, gender: 'female' }),
      });
      if (!res.ok) throw new Error('TTS HTTP error');
      const blob = await res.blob();
      if (!voiceTtsRef.current && !force) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      activeAudioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        resumeContinuousListening();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        resumeContinuousListening();
      };
      await audio.play();
    } catch {
      speakWithBrowserFallback(clean, fallbackLang);
    }
  };

  const handleSend = async (textOverride?: string, fromVoice = false) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setInput('');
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
          setOrders((prev) =>
            prev.some((o) => o.id === newOrder.id)
              ? prev.map((o) => (o.id === newOrder.id ? newOrder : o))
              : [newOrder, ...prev]
          );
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
          if (res.tool_trace.some((t) => ['place_order', 'cancel_order', 'track_order'].includes(t.tool))) {
            api.getOrders().then((d) => setOrders(d.orders)).catch(() => {});
          }
          speakText(res.reply, fromVoice);
          refreshSessions().catch(() => {});
        },
        onError: (msg) => {
          setErrorBanner(msg);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: `Error: ${msg}`, streaming: false } : m
            )
          );
        },
      }, activeSessionId);
    } catch (err: any) {
      setErrorBanner(err.message);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId ? { ...m, content: `Error: ${err.message}`, streaming: false } : m
        )
      );
    } finally {
      setSending(false);
      requestAnimationFrame(() => {
        chatInputRef.current?.focus();
      });
    }
  };

  const startListening = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorBanner('Voice input requires Chrome or Edge.');
      continuousVoiceRef.current = false;
      setContinuousVoice(false);
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {}
    }
    stopAllSpeech();

    const rec = new SpeechRec();
    // en-IN recognizes English cleanly and Romanized Hinglish without converting English into Devanagari;
    // hi-IN is used when the user explicitly selects Hindi mode.
    rec.lang = voiceLang === 'hi-IN' ? 'hi-IN' : 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    let sentFinal = false;
    let fatalError = false;

    rec.onresult = (e: any) => {
      let interim = '';
      let finalText = '';
      for (let i = e.resultIndex || 0; i < (e.results?.length || 0); i++) {
        const res = e.results[i];
        const t = res?.[0]?.transcript || '';
        if (res.isFinal) finalText += t;
        else interim += t;
      }
      if (interim) {
        setInput(interim);
      }
      if (finalText.trim() && !sentFinal) {
        sentFinal = true;
        setListening(false);
        try {
          rec.stop();
        } catch {}
        handleSend(finalText.trim(), true);
      }
    };
    rec.onerror = (ev: any) => {
      setListening(false);
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        fatalError = true;
        continuousVoiceRef.current = false;
        setContinuousVoice(false);
        setErrorBanner('Microphone permission denied. Please allow mic access in your browser.');
      } else if (ev?.error === 'aborted') {
        fatalError = true;
      }
    };
    rec.onend = () => {
      setListening(false);
      if (continuousVoiceRef.current && !sentFinal && !fatalError && !sendingRef.current && !activeAudioRef.current) {
        setTimeout(() => {
          if (continuousVoiceRef.current && !sendingRef.current && !activeAudioRef.current) {
            startListening();
          }
        }, 250);
      } else {
        requestAnimationFrame(() => chatInputRef.current?.focus());
      }
    };
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening || continuousVoiceRef.current) {
      continuousVoiceRef.current = false;
      setContinuousVoice(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {}
      }
      stopAllSpeech();
      setListening(false);
      return;
    }
    continuousVoiceRef.current = true;
    setContinuousVoice(true);
    setVoiceTts(true);
    voiceTtsRef.current = true;
    startListening();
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
    navigate('/home');
  };

  if (authLoading) {
    return (
      <div className="tg-landing" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <Loader2 size={28} color="#4f8f29" />
      </div>
    );
  }

  if (path.startsWith('/group/')) {
    const code = path.slice('/group/'.length).split('/')[0].toUpperCase();
    return (
      <GroupOrderPage
        code={code}
        signedInUser={user}
        onBack={() => navigate(user ? '/chat' : '/home')}
        onSynced={async (newCart) => {
          setCart(newCart);
          setSideTab('cart');
          navigate('/chat');
        }}
      />
    );
  }

  // Protected routes redirect to /login if signed out
  const isProtected =
    path === '/chat' ||
    path === '/orders' ||
    path === '/profile' ||
    path === '/profile/food-twin' ||
    path === '/what-if' ||
    path === '/missions';
  if (isProtected && !user) {
    return (
      <AuthSetupPage
        initialMode="login"
        onBack={() => navigate('/home')}
        onModeChange={(m) => navigate(m === 'login' ? '/login' : '/signup', true)}
        onSuccess={async () => {
          await loadWorkspace();
          navigate(path);
        }}
      />
    );
  }

  if (path === '/login' || path === '/signup') {
    return (
      <AuthSetupPage
        initialMode={path === '/signup' ? 'signup' : 'login'}
        onBack={() => navigate('/home')}
        onModeChange={(m) => navigate(m === 'login' ? '/login' : '/signup', true)}
        onSuccess={async () => {
          await loadWorkspace();
          navigate('/chat');
        }}
      />
    );
  }

  if (path === '/' || path === '/home' || !user) {
    return (
      <LandingView
        signedInUser={user}
        onBackToApp={() => navigate('/chat')}
        onOpenAuth={(mode) => navigate(mode === 'signup' ? '/signup' : '/login')}
        onSuccess={async () => {
          await loadWorkspace();
          navigate('/chat');
        }}
        onQuickOrderPrompt={(prompt) => {
          setInput(prompt);
        }}
      />
    );
  }

  return (
    <>
      <div
        className={`ws-shell ${sidebarExpanded ? 'sidebar-expanded' : ''}`}
        style={{ ['--ws-sidebar-width' as any]: sidebarExpanded ? '236px' : '76px' }}
      >
      {/* Left Fixed-Size Expandable Sidebar */}
      <aside className="ws-rail">
        <div
          className="ws-rail-resizer"
          onClick={() => setSidebarExpanded((v) => !v)}
          title={sidebarExpanded ? 'Click to collapse sidebar' : 'Click to expand sidebar'}
        />
        <div className="ws-rail-top">
          {sidebarExpanded ? (
            <button
              type="button"
              className="ws-rail-logo"
              style={{ width: '100%', padding: '0 12px', gap: 8, display: 'inline-flex', justifyContent: 'flex-start' }}
              onClick={() => navigate('/home')}
              title="Twiggy Genie Home"
            >
              <img src="/images/mascot/happy.png" alt="Twiggy Genie" />
              <span style={{ fontWeight: 800, fontSize: 14, color: '#162411', whiteSpace: 'nowrap' }}>
                Twiggy<span style={{ color: '#4f8f29' }}>Genie</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="ws-rail-logo ws-rail-logo-swap"
              data-label="Toggle sidebar  Ctrl+Shift+S"
              onClick={() => setSidebarExpanded(true)}
              aria-label="Expand sidebar"
            >
              <img src="/images/mascot/happy.png" alt="Twiggy Genie" />
              <span className="ws-rail-swap-icon">
                <PanelLeftOpen size={18} />
              </span>
            </button>
          )}
        </div>

        <nav className="ws-rail-nav">
          <button
            className={`ws-rail-btn ${path === '/chat' ? 'active' : ''}`}
            data-label="Chat with Genie"
            title="Chat with Genie"
            onClick={() => {
              setSideTab('cart');
              navigate('/chat');
            }}
          >
            <MessageSquare size={18} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">Chat with Genie</span>
          </button>

          <button
            className={`ws-rail-btn ${path === '/orders' ? 'active' : ''}`}
            data-label="Order History"
            title="Order History"
            onClick={() => navigate('/orders')}
          >
            <Package size={18} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">Order History</span>
            {orders.length > 0 && <span className="ws-rail-badge">{orders.length}</span>}
          </button>

          <button
            className="ws-rail-btn"
            data-label="Chat History"
            title="Chat History"
            onClick={() => setShowHistory(true)}
          >
            <History size={18} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">Chat History</span>
            {sessions.filter((s) => s.message_count > 0).length > 0 && (
              <span className="ws-rail-badge">
                {sessions.filter((s) => s.message_count > 0).length}
              </span>
            )}
          </button>

          <button
            className="ws-rail-btn"
            data-label="New Chat"
            title="New Chat"
            onClick={async () => {
              const created = await api.createChatSession();
              setActiveSessionId(created.session_id);
              setMessages([]);
              await refreshSessions();
              navigate('/chat');
            }}
          >
            <SquarePen size={18} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">New Chat</span>
          </button>

          <button
            className="ws-rail-btn"
            data-label="Group Order"
            title="Group Order"
            onClick={async () => {
              const g = await api.createGroupOrder(cart?.restaurant_id || undefined);
              navigate(g.share_path);
            }}
          >
            <Link2 size={18} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">Group Order</span>
          </button>
        </nav>

        <div className="ws-rail-footer">
          <button
            className="ws-rail-btn"
            style={sidebarExpanded ? { height: 36 } : { width: 38, height: 36 }}
            data-label="Log out"
            title="Log out"
            onClick={handleLogout}
          >
            <LogOut size={17} style={{ flexShrink: 0 }} />
            <span className="ws-rail-label">Log out</span>
          </button>

          <button
            className="ws-rail-user"
            title={`${user.name} · ${user.city} (${user.diet})`}
            onClick={() => navigate('/profile')}
          >
            <span className="ws-rail-avatar">{user.name.charAt(0).toUpperCase()}</span>
            {sidebarExpanded && (
              <div style={{ minWidth: 0, textAlign: 'left' }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#161b13', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user.name}
                </div>
                <div style={{ fontSize: 11, color: '#6e7867' }}>
                  {user.city} · {user.diet}
                </div>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Center Pane: Profile, Food Twin, What-If, Missions, Order History, or Genie Chat */}
      <section className="ws-center">
        {path === '/profile' || path === '/profile/food-twin' ? (
          <ProfilePage
            user={user}
            orders={orders}
            initialTab={path === '/profile/food-twin' ? 'twin' : 'overview'}
            onNavigate={(to) => navigate(to)}
            onReorder={(prompt) => {
              navigate('/chat');
              handleSend(prompt);
            }}
            onSaved={(u) => {
              setUser(u);
            }}
          />
        ) : path === '/what-if' ? (
          <WhatIfView
            user={user}
            cart={cart}
            onCartUpdated={(c) => {
              setCart(c);
              setSideTab('cart');
            }}
            onNavigate={(to) => navigate(to)}
          />
        ) : path === '/missions' ? (
          <MissionsView
            user={user}
            onExplore={(prompt) => {
              navigate('/chat');
              handleSend(prompt);
            }}
          />
        ) : path === '/orders' ? (
          <>
            <div className="ws-center-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img src={MASCOT.orderPlaced} alt="Orders" className="mascot-avatar-sm" />
                <div>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>Order History</span>
                  <span style={{ color: '#6e7867', fontSize: 13, marginLeft: 8 }}>
                    · Live tracking & past orders
                  </span>
                </div>
              </div>
              <button
                className="btn btn-primary"
                style={{ padding: '7px 14px', fontSize: 12.5 }}
                onClick={() => navigate('/chat')}
              >
                <MessageSquare size={14} /> Order with Genie
              </button>
            </div>

            <div className="orders-page">
              {(() => {
                const activeCount = orders.filter(
                  (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
                ).length;
                const deliveredCount = orders.filter((o) => o.status === 'DELIVERED').length;
                const totalSpent = orders
                  .filter((o) => o.status !== 'CANCELLED')
                  .reduce((sum, o) => sum + o.total, 0);
                const sorted = [...orders].sort(
                  (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                );
                const filtered = sorted.filter((o) => {
                  if (orderFilter === 'ACTIVE') {
                    return o.status !== 'DELIVERED' && o.status !== 'CANCELLED';
                  }
                  if (orderFilter === 'DELIVERED') return o.status === 'DELIVERED';
                  if (orderFilter === 'CANCELLED') return o.status === 'CANCELLED';
                  return true;
                });
                const steps = [
                  { key: 'PLACED', label: 'Placed' },
                  { key: 'ACCEPTED', label: 'Accepted' },
                  { key: 'PREPARING', label: 'Preparing' },
                  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
                  { key: 'DELIVERED', label: 'Delivered' },
                ];

                return (
                  <>
                    <div className="orders-stats-row">
                      <div className="orders-stat-card">
                        <div className="orders-stat-label">Total Orders</div>
                        <div className="orders-stat-value">{orders.length}</div>
                      </div>
                      <div className="orders-stat-card">
                        <div className="orders-stat-label">Active Now</div>
                        <div className="orders-stat-value" style={{ color: 'var(--green-dark)' }}>
                          {activeCount}
                        </div>
                      </div>
                      <div className="orders-stat-card">
                        <div className="orders-stat-label">Delivered</div>
                        <div className="orders-stat-value">{deliveredCount}</div>
                      </div>
                      <div className="orders-stat-card">
                        <div className="orders-stat-label">Total Spent</div>
                        <div className="orders-stat-value">₹{totalSpent}</div>
                      </div>
                    </div>

                    <div className="orders-filter-row">
                      {(
                        [
                          ['ALL', `All (${orders.length})`],
                          ['ACTIVE', `Active (${activeCount})`],
                          ['DELIVERED', `Delivered (${deliveredCount})`],
                          [
                            'CANCELLED',
                            `Cancelled (${orders.filter((o) => o.status === 'CANCELLED').length})`,
                          ],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          className={`orders-filter-pill ${orderFilter === key ? 'active' : ''}`}
                          onClick={() => setOrderFilter(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {filtered.length === 0 ? (
                      <div className="card" style={{ textAlign: 'center', padding: '36px 20px', color: '#6e7867' }}>
                        <img
                          src={MASCOT.nothingYet}
                          alt="No orders"
                          style={{ width: 96, height: 'auto', marginBottom: 10 }}
                        />
                        <div style={{ fontWeight: 700, fontSize: 15, color: '#161b13', marginBottom: 4 }}>
                          No orders in this view
                        </div>
                        <div style={{ fontSize: 13, marginBottom: 14 }}>
                          Ask Genie to find something delicious in {user.city}.
                        </div>
                        <button className="btn btn-primary" onClick={() => navigate('/chat')}>
                          Start an Order
                        </button>
                      </div>
                    ) : (
                      filtered.map((ord) => {
                        const stepIdx = steps.findIndex((s) => s.key === ord.status);
                        return (
                          <div key={ord.id} className="order-history-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                <img
                                  src={getStatusMascot(ord.status)}
                                  alt={ord.status}
                                  className="order-mascot-thumb"
                                />
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    <span style={{ fontWeight: 800, fontSize: 15 }}>{ord.restaurant_name}</span>
                                    <span className={`status-badge status-${ord.status}`}>{ord.status}</span>
                                  </div>
                                  <div style={{ fontSize: 12, color: '#6e7867', marginTop: 2 }}>
                                    {ord.id} · {new Date(ord.created_at).toLocaleString()} · {ord.delivery_address}
                                  </div>
                                </div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 800, fontSize: 16 }}>₹{ord.total}</div>
                                <div style={{ fontSize: 11.5, color: '#6e7867' }}>
                                  ETA {ord.estimated_eta_minutes} mins
                                </div>
                              </div>
                            </div>

                            {ord.status !== 'CANCELLED' && (
                              <div className="order-stepper">
                                {steps.map((st, idx) => {
                                  const isDone = stepIdx > idx || ord.status === 'DELIVERED';
                                  const isCurrent = stepIdx === idx && ord.status !== 'DELIVERED';
                                  return (
                                    <div
                                      key={st.key}
                                      className={`order-step ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
                                    >
                                      <span className="order-step-dot" />
                                      <span>{st.label}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                              {ord.items.map((item) => (
                                <div
                                  key={`${ord.id}_${item.dish_id}`}
                                  style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}
                                >
                                  <span>
                                    <strong>{item.quantity}×</strong> {item.dish_name}
                                  </span>
                                  <span style={{ color: '#4c5746', fontWeight: 600 }}>₹{item.line_total}</span>
                                </div>
                              ))}
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#6e7867', paddingTop: 4 }}>
                                <span>Subtotal ₹{ord.subtotal} · Delivery {ord.delivery_fee === 0 ? 'FREE' : `₹${ord.delivery_fee}`}</span>
                              </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                              <button
                                className="btn"
                                style={{ padding: '6px 12px', fontSize: 12.5 }}
                                onClick={() => {
                                  const summary = ord.items
                                    .map((i) => `${i.quantity}x ${i.dish_name}`)
                                    .join(', ');
                                  navigate('/chat');
                                  sendMessage(`Reorder from ${ord.restaurant_name}: ${summary}`);
                                }}
                              >
                                Reorder with Genie
                              </button>
                              {ord.status !== 'DELIVERED' && ord.status !== 'CANCELLED' && (
                                <button
                                  className="btn btn-danger"
                                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                                  onClick={async () => {
                                    const updated = await api.cancelOrder(ord.id);
                                    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
                                  }}
                                >
                                  Cancel Order
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </div>
          </>
        ) : (
          <>
        <div className="ws-center-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={MASCOT.happy} alt="Genie" className="mascot-avatar-sm" />
            <div>
              <span style={{ fontWeight: 800, fontSize: 15 }}>Genie Chat</span>
              <span style={{ color: '#6e7867', fontSize: 13, marginLeft: 8 }}>· AI Food Agent</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="pill">
              <MapPin size={12} /> {user.city}
            </span>
            <span className="pill accent">Diet: {user.diet}</span>
            <span className="pill">Budget: ₹{user.default_budget}</span>
            <button
              type="button"
              className={`pill ${voiceTts ? 'accent' : ''}`}
              style={{ cursor: 'pointer' }}
              title={voiceTts ? 'Voice readback On (click to mute)' : 'Voice readback Off (click to enable)'}
              onClick={() => setVoiceTts((v) => !v)}
            >
              {voiceTts ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{voiceTts ? 'Voice On' : 'Voice Off'}</span>
            </button>
            {voiceTts && (
              <button
                type="button"
                className="pill"
                style={{ cursor: 'pointer' }}
                title="Switch Indian voice mode (Auto EN/Hinglish, Indian English, or Hindi)"
                onClick={() =>
                  setVoiceLang((prev) => (prev === 'auto' ? 'en-IN' : prev === 'en-IN' ? 'hi-IN' : 'auto'))
                }
              >
                <span>
                  {voiceLang === 'auto'
                    ? 'Auto (EN / Hinglish)'
                    : voiceLang === 'en-IN'
                      ? 'Neerja (EN)'
                      : 'Swara (HI)'}
                </span>
              </button>
            )}
          </div>
        </div>

        {errorBanner && (
          <div
            style={{
              background: '#fef2f2',
              borderBottom: '1px solid #fecaca',
              padding: '8px 20px',
              fontSize: 13,
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img
                src={MASCOT.error}
                alt="Error"
                style={{ width: 28, height: 28, objectFit: 'contain' }}
              />
              <span>{errorBanner}</span>
            </div>
            <button
              style={{ background: 'none', border: 'none', color: '#b91c1c', fontWeight: 600 }}
              onClick={() => setErrorBanner(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="chat-messages">
          {messages.length === 0 && (
            <div style={{ margin: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, width: '100%' }}>
              <div className="empty-state" style={{ margin: 0 }}>
                <img
                  src={MASCOT.welcome}
                  alt="Twiggy Genie mascot"
                  className="mascot-float"
                  style={{ width: 120, height: 'auto', marginBottom: 8 }}
                />
                <div
                  style={{
                    fontFamily: "'Caveat', cursive",
                    fontSize: 32,
                    color: '#3d731e',
                    marginBottom: 4,
                  }}
                >
                  Fresh &amp; Ready, {user.name}!
                </div>
                <p style={{ margin: 0, color: '#485242', fontSize: 14 }}>
                  Tell me what you're craving in <strong>{user.city}</strong>. Your{' '}
                  <strong>{user.diet}</strong> diet
                  {user.allergens.length > 0 ? ` and ${user.allergens.join(', ')} allergy` : ''}{' '}
                  guardrails are active on every order.
                </p>
              </div>

              <div className="start-suggestions-wrap">
                <div className="start-suggestions-title">Try asking Genie...</div>
                <div className="start-suggestions-row">
                  {[
                    { icon: '🔥', label: 'Order a veg thali under ₹300', prompt: 'Order a veg thali under ₹300' },
                    { icon: '🌿', label: 'Something light for dinner', prompt: 'Something light for dinner' },
                    { icon: '⭐', label: 'Top-rated biryani near me', prompt: 'Top-rated biryani near me' },
                    { icon: '🎲', label: 'Surprise me', prompt: 'Surprise me' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      className="start-suggestion-chip"
                      onClick={() => handleSend(item.prompt)}
                      disabled={sending}
                    >
                      <span>{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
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

              {m.role === 'assistant' ? (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <img
                    src={MASCOT.happy}
                    alt="Genie"
                    className="mascot-avatar-sm"
                  />
                  {m.streaming && !m.content ? (
                    (() => {
                      const state = getActiveToolMascot(m.toolTrace);
                      return (
                        <div className="mascot-status-pill">
                          <img src={state.img} alt={state.label} />
                          <span>{state.label}</span>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="msg-bubble">
                      <FormattedMessage content={m.content} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="msg-bubble">{m.content}</div>
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        <form
          className="ws-pill-input-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <div className="ws-pill-input">
            <Sparkles size={17} color="#4f8f29" style={{ flexShrink: 0 }} />
            <input
              ref={chatInputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? 'Listening... speak in English or Hinglish'
                  : 'Ask for a dish, cuisine, or budget in English or Hinglish...'
              }
              readOnly={sending}
            />
            <button
              type="button"
              style={{
                background: continuousVoice ? '#eef6e3' : 'none',
                border: 'none',
                borderRadius: 999,
                color: listening ? '#b91c1c' : continuousVoice ? '#4f8f29' : '#6e7867',
                padding: 6,
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
              onClick={toggleVoiceInput}
              title={continuousVoice ? 'Continuous voice chat active (click to stop)' : 'Start continuous voice chat (Hindi & English)'}
            >
              {continuousVoice ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <button
              type="submit"
              className="ws-send-circle"
              disabled={sending || !input.trim()}
              aria-label="Send"
            >
              {sending ? <Loader2 size={16} /> : <Send size={15} />}
            </button>
          </div>
        </form>
          </>
        )}
      </section>

      {/* Right Cart & Orders Panel */}
      <aside className="ws-right">
        <div className="side-tabs" style={{ marginBottom: 12 }}>
          <button
            className={`side-tab ${sideTab === 'cart' ? 'active' : ''}`}
            onClick={() => setSideTab('cart')}
          >
            Your Cart ({cart?.item_count || 0})
          </button>
          <button
            className={`side-tab ${sideTab === 'orders' ? 'active' : ''}`}
            onClick={() => setSideTab('orders')}
          >
            Orders ({orders.length})
          </button>
        </div>

        <div className="side-content" style={{ background: 'transparent', padding: 0 }}>
            {sideTab === 'cart' ? (
              !cart || cart.items.length === 0 ? (
                <div className="card" style={{ color: '#6e7867', fontSize: 13, textAlign: 'center', padding: '24px 16px' }}>
                  <img
                    src={MASCOT.emptyCart}
                    alt="Cart is empty"
                    style={{ width: 92, height: 'auto', marginBottom: 8 }}
                  />
                  <div style={{ fontWeight: 700, color: '#161b13', marginBottom: 4 }}>Cart is Empty</div>
                  <div>Ask Genie to search restaurants and add items.</div>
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
              <div className="card" style={{ color: '#6e7867', fontSize: 13, textAlign: 'center', padding: '24px 16px' }}>
                <img
                  src={MASCOT.nothingYet}
                  alt="No orders yet"
                  style={{ width: 92, height: 'auto', marginBottom: 8 }}
                />
                <div style={{ fontWeight: 700, color: '#161b13', marginBottom: 4 }}>Nothing Yet</div>
                <div>Start ordering to track live status here.</div>
              </div>
            ) : (
              <>
                {path !== '/orders' && (
                  <button
                    className="btn"
                    style={{ width: '100%', fontSize: 12, padding: '7px 10px' }}
                    onClick={() => navigate('/orders')}
                  >
                    Open Full Order History →
                  </button>
                )}
                {orders.map((ord) => (
                  <div key={ord.id} className="card">
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                      <img
                        src={getStatusMascot(ord.status)}
                        alt={ord.status}
                        className="order-mascot-thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 2,
                            gap: 4,
                          }}
                        >
                          <strong style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {ord.id}
                          </strong>
                          <span className={`status-badge status-${ord.status}`}>{ord.status}</span>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{ord.restaurant_name}</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#6e7867', margin: '0 0 10px' }}>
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
                ))}
              </>
            )}
          </div>
        </aside>
      </div>

      {showHistory && (
        <div className="modal-backdrop" onClick={() => setShowHistory(false)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>Chat History</h3>
              <button
                className="btn btn-primary"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={async () => {
                  const created = await api.createChatSession();
                  setActiveSessionId(created.session_id);
                  setMessages([]);
                  await refreshSessions();
                  setShowHistory(false);
                }}
              >
                + New Chat
              </button>
            </div>

            {sessions.filter((s) => s.message_count > 0).length === 0 ? (
              <p style={{ fontSize: 13, color: '#6e7867' }}>No past conversations yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sessions
                  .filter((s) => s.message_count > 0)
                  .map((s) => (
                    <div
                      key={s.id}
                      className="card"
                      style={{
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        cursor: 'pointer',
                        borderColor: s.id === activeSessionId ? '#4f8f29' : undefined,
                        background: s.id === activeSessionId ? '#f4f9ee' : undefined,
                      }}
                      onClick={async () => {
                        const hist = await api.getChatHistory(s.id);
                        setActiveSessionId(hist.session_id);
                        setMessages(
                          hist.messages.map((m, idx) => ({
                            id: `${s.id}_${idx}`,
                            role: m.role,
                            content: m.content,
                          }))
                        );
                        setShowHistory(false);
                        navigate('/chat');
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 13,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {s.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#6e7867' }}>
                          {s.message_count} messages · {new Date(s.updated_at).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: '5px 8px', fontSize: 11 }}
                        title="Delete chat"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.deleteChatSession(s.id);
                          await refreshSessions();
                          if (s.id === activeSessionId) {
                            const next = await api.getChatHistory();
                            setActiveSessionId(next.session_id);
                            setMessages(
                              next.messages.map((m, idx) => ({
                                id: `next_${idx}`,
                                role: m.role,
                                content: m.content,
                              }))
                            );
                          }
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button className="btn" onClick={() => setShowHistory(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function LandingView({
  signedInUser,
  onBackToApp,
  onOpenAuth,
  onSuccess,
  onQuickOrderPrompt,
}: {
  signedInUser: UserProfile | null;
  onBackToApp: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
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
            <img
              src="/images/logo-twiggy-genie.png"
              alt="Twiggy Genie"
              style={{ height: 38, width: 'auto', display: 'block' }}
            />
          </button>

          <div className="tg-nav-links">
            <a href="#home" className="tg-nav-link active">
              Home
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
            <a href="#why" className="tg-nav-link">
              About
            </a>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {signedInUser ? (
              <button
                className="btn btn-glossy btn-pill"
                onClick={onBackToApp}
              >
                <User size={14} /> {signedInUser.name}
              </button>
            ) : (
              <button
                type="button"
                className="tg-login-pill-btn"
                onClick={() => onOpenAuth('login')}
                aria-label="Login"
              >
                <span className="tg-login-pill-circle" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M12 5a7 7 0 1 0 0 14"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <g className="tg-login-arrow">
                      <path
                        d="M19 12H10m0 0l3.2-3.2M10 12l3.2 3.2"
                        stroke="#ffffff"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  </svg>
                </span>
                <span className="tg-login-pill-text">LOGIN</span>
              </button>
            )}
          </div>
        </nav>

        <section id="home" className="tg-hero">
          <div style={{ maxWidth: 445 }}>
            <h1 className="hero-brand-title" style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 6, color: '#4f8f29' }}>
              <span>Twiggy Genie</span>
              <svg width="26" height="26" viewBox="0 0 26 26" fill="none" style={{ marginTop: -4 }}>
                <path d="M5 10L2 4M13 8L15 2M19 14L25 11" stroke="#4f8f29" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </h1>
            <h2 className="hero-sub-title" style={{ fontSize: 26, position: 'relative', display: 'inline-block' }}>
              Order Food from Any AI Assistant
              <svg viewBox="0 0 320 10" fill="none" style={{ display: 'block', width: '78%', height: 8, marginTop: 2 }}>
                <path d="M2 7C95 2 225 2 318 6" stroke="#85bc5e" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </h2>
            <p className="hero-copy">
              Your AI food ordering agent, powered by MCP. Tell Genie what you want — cuisine,
              budget, dietary needs — and get it ordered safely, every time.
            </p>

            <ul className="hero-checks">
              <li>
                <span className="check-dot-solid"><Check size={12} strokeWidth={3} /></span>
                Natural language ordering
              </li>
              <li>
                <span className="check-dot-solid"><Check size={12} strokeWidth={3} /></span>
                Diet, allergen &amp; budget-aware
              </li>
              <li>
                <span className="check-dot-solid"><Check size={12} strokeWidth={3} /></span>
                <span>
                  Built on Model Context Protocol <strong style={{ color: '#4f8f29' }}>(MCP)</strong>
                </span>
              </li>
            </ul>

            <div className="hero-cta-group">
              <button
                className="btn btn-glossy btn-lg"
                onClick={() => launchDemo()}
                disabled={loading}
              >
                {signedInUser ? 'Open Genie Chat' : loading ? 'Opening...' : 'Open Genie Chat'}{' '}
                <ArrowRight size={16} />
              </button>
              <button className="btn btn-lg" onClick={() => setShowMcpModal(true)}>
                <Code2 size={16} /> Explore MCP API
              </button>
            </div>
          </div>

          <div aria-hidden="true" />
        </section>
      </div>

      {/* Works with your favourite AI assistants */}
      <div className="ecosystem-bar">
        <div className="ecosystem-inner">
          <span className="eco-label">
            Works with your
            <br />
            favourite AI assistants
          </span>

          <div className="eco-divider" />

          <div className="ai-brand-row">
            <img
              src="/images/logo-chatgpt.png"
              alt="ChatGPT"
              style={{ height: 30, width: 'auto', objectFit: 'contain', mixBlendMode: 'multiply' }}
            />
            <img
              src="/images/logo-claude.png"
              alt="Claude"
              style={{ height: 26, width: 'auto', objectFit: 'contain', mixBlendMode: 'multiply' }}
            />
            <img
              src="/images/logo-gemini.png"
              alt="Gemini"
              style={{ height: 28, width: 'auto', objectFit: 'contain', mixBlendMode: 'multiply' }}
            />
          </div>

          <div className="eco-divider" />

          <div className="eco-mcp-group">
            <span style={{ fontSize: 13.5, color: '#6e7867', fontWeight: 500 }}>via</span>
            <svg width="30" height="30" viewBox="0 0 28 28" fill="none" stroke="#4f8f29" strokeWidth="2.1" strokeLinejoin="round">
              <polygon points="14 2 26 14 14 26 2 14 14 2" />
              <polygon points="14 7 21 14 14 21 7 14 14 7" />
              <polygon points="14 11 17 14 14 17 11 14 14 11" />
            </svg>
            <span style={{ fontSize: 17, fontWeight: 800, color: '#161b13' }}>MCP</span>
            <span style={{ fontSize: 12.5, color: '#6e7867', fontWeight: 500 }}>
              Model Context Protocol
            </span>
          </div>
        </div>
      </div>

      {/* How Twiggy Genie Works */}
      <section id="how-it-works" className="how-showcase-wrap">
        {/* Soft corner pastel green waves */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 700"
          preserveAspectRatio="none"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}
        >
          <path d="M1120 0 C1230 90 1320 120 1440 90 L1440 0 Z" fill="#cde8ab" opacity="0.55" />
          <path d="M0 540 C160 560 280 650 420 700 L0 700 Z" fill="#cde8ab" opacity="0.55" />
          <path d="M1240 700 C1310 610 1360 560 1440 530 L1440 700 Z" fill="#cde8ab" opacity="0.45" />
        </svg>

        <div className="how-showcase-inner">
          {/* Top Centered Heading */}
          <div className="how-showcase-top">
            <h2 className="how-big-title">
              How{' '}
              <span style={{ color: '#4f8f29', position: 'relative', display: 'inline-block' }}>
                Twiggy Genie
                <svg
                  aria-hidden="true"
                  width="22"
                  height="22"
                  viewBox="0 0 26 26"
                  fill="none"
                  style={{ position: 'absolute', right: -18, top: -12 }}
                >
                  <path d="M5 12L2 5M13 9L15 2M19 15L25 12" stroke="#4f8f29" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </span>{' '}
              Works
            </h2>

            <div className="how-title-rule" />

            <p className="how-left-sub">
              From a simple message to real food at your door — in 5 smart steps.
            </p>
          </div>

          {/* Alternating Left & Right Zigzag Steps */}
          <div className="how-zigzag-wrap">
            <svg
              aria-hidden="true"
              className="how-zigzag-svg"
              viewBox="0 0 120 500"
              preserveAspectRatio="none"
              fill="none"
            >
              <path
                d="M22 28 C22 80, 98 85, 98 138 C98 190, 22 195, 22 250 C22 305, 98 310, 98 362 C98 415, 22 420, 22 472"
                stroke="#4f8f29"
                strokeWidth="2.4"
                strokeDasharray="6 6"
                strokeLinecap="round"
              />
            </svg>

            {[
              {
                num: '01',
                icon: <MessageSquare size={25} strokeWidth={2} />,
                title: 'Tell Genie',
                desc: 'Tell Genie what you want in natural language.',
                side: 'left' as const,
              },
              {
                num: '02',
                icon: <SlidersHorizontal size={25} strokeWidth={2} />,
                title: 'Genie Understands',
                desc: 'Understands your intent and checks your profile (diet, allergies, budget).',
                side: 'right' as const,
              },
              {
                num: '03',
                icon: <Store size={25} strokeWidth={2} />,
                title: 'Finds Your Food',
                desc: 'Searches nearby restaurants, gets menus, and prepares the best options using MCP tools.',
                side: 'left' as const,
              },
              {
                num: '04',
                icon: <ShieldCheck size={25} strokeWidth={2} />,
                title: 'Smart Safety Checks',
                desc: 'Ensures no allergens, respects your diet, and checks budget limits before ordering.',
                side: 'right' as const,
              },
              {
                num: '05',
                icon: <Bike size={25} strokeWidth={2} />,
                title: 'Confirm & Track',
                desc: 'You confirm, we place the order, and you track it live till delivery.',
                side: 'left' as const,
              },
            ].map((s) => {
              const card = (
                <div className="how-pill-card">
                  <div className="how-card-icon">{s.icon}</div>
                  <span className="how-card-num">{s.num}</span>
                  <div className="how-card-body">
                    <h4>{s.title}</h4>
                    <p>{s.desc}</p>
                  </div>
                </div>
              );

              return (
                <div key={s.num} className="how-zigzag-row">
                  {s.side === 'left' ? card : <div className="how-zigzag-spacer" />}

                  <div className={`how-center-pin ${s.side === 'left' ? 'pin-left' : 'pin-right'}`} aria-hidden="true">
                    <svg width="26" height="32" viewBox="0 0 28 34" fill="none">
                      <path
                        d="M14 1C7.37 1 2 6.37 2 13c0 8.25 12 20 12 20s12-11.75 12-20c0-6.63-5.37-12-12-12z"
                        fill="#4f8f29"
                      />
                      <circle cx="14" cy="13" r="4.5" fill="#ffffff" />
                    </svg>
                  </div>

                  {s.side === 'right' ? card : <div className="how-zigzag-spacer" />}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why Twiggy Genie? (Horizontal strip) */}
      <section id="why" className="tg-section" style={{ paddingTop: 12, paddingBottom: 18 }}>
        <div className="why-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
            <h2 className="tg-h2" style={{ margin: 0 }}>
              Why <em>Twiggy Genie</em>?
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, flex: 1 }}>
              <div className="why-item">
                <span className="check-dot-solid" style={{ marginTop: 2 }}><Check size={12} strokeWidth={3} /></span>
                <div>
                  <h4>MCP-Native Integration</h4>
                  <p>Order from any MCP-capable AI assistant.</p>
                </div>
              </div>
              <div className="why-item">
                <span className="check-dot-solid" style={{ marginTop: 2 }}><Check size={12} strokeWidth={3} /></span>
                <div>
                  <h4>Personalized &amp; Safe</h4>
                  <p>Respects your diet, allergens and budget.</p>
                </div>
              </div>
              <div className="why-item">
                <span className="check-dot-solid" style={{ marginTop: 2 }}><Check size={12} strokeWidth={3} /></span>
                <div>
                  <h4>Multi-turn &amp; Flexible</h4>
                  <p>Edit, add, remove or swap items naturally.</p>
                </div>
              </div>
              <div className="why-item">
                <span className="check-dot-solid" style={{ marginTop: 2 }}><Check size={12} strokeWidth={3} /></span>
                <div>
                  <h4>Transparent &amp; Reliable</h4>
                  <p>See tool calls, cart preview and live status.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Laptop + Phone + Project Highlights (Exact match) */}
      <section id="highlights" className="tg-section" style={{ paddingTop: 20 }}>
        <div className="laptop-phone-highlights">
          <div className="device-showcase" style={{ alignItems: 'flex-end', gap: 18 }}>
            <div className="laptop-wrap">
              <div className="laptop-frame">
                <div className="laptop-grid">
                  <div style={{ padding: 10, borderRight: '1px solid #e1e8d8', background: '#fafcf8' }}>
                    <div className="wordmark" style={{ marginBottom: 12 }}>
                      <img
                        src="/images/logo-twiggy-genie.png"
                        alt="Twiggy Genie"
                        style={{ height: 20, width: 'auto', display: 'block' }}
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="laptop-nav-item active">
                        <MessageSquare size={11} /> Chat with Genie
                      </div>
                      <div className="laptop-nav-item">
                        <Store size={11} /> Restaurants
                      </div>
                      <div className="laptop-nav-item">
                        <Package size={11} /> Orders
                      </div>
                      <div className="laptop-nav-item" style={{ justifyContent: 'space-between' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <ShoppingBag size={11} /> Cart
                        </span>
                        <span style={{ background: '#4f8f29', color: '#fff', borderRadius: 999, fontSize: 9, padding: '1px 5px', fontWeight: 700 }}>
                          2
                        </span>
                      </div>
                      <div className="laptop-nav-item">
                        <User size={11} /> Profile
                      </div>
                    </div>
                  </div>

                  <div style={{ padding: 10, borderRight: '1px solid #e1e8d8', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, borderBottom: '1px solid #e1e8d8', paddingBottom: 5 }}>
                        <span style={{ width: 18, height: 18, borderRadius: 999, background: '#4f8f29', color: '#fff', display: 'grid', placeItems: 'center' }}>
                          <Sparkles size={10} />
                        </span>
                        Genie Chat <span style={{ color: '#6e7867', fontWeight: 500, fontSize: 10 }}>· AI Food Agent</span>
                      </div>
                      <div style={{ alignSelf: 'flex-end', background: '#eaf4df', padding: '6px 8px', borderRadius: 8, maxWidth: '90%' }}>
                        Make it two and swap the paneer for something less spicy.
                      </div>
                      <div style={{ background: '#f8faf5', border: '1px solid #e1e8d8', padding: '7px 8px', borderRadius: 8 }}>
                        <strong>Sure! Updated your cart:</strong>
                        <div>• 2 × Veg Hakka Noodles (Spicy)</div>
                        <div>• 2 × Veg Korma Bowl (Mild)</div>
                        <div style={{ marginTop: 4, fontWeight: 700 }}>Total: ₹796</div>
                        <div style={{ marginBottom: 6 }}>Shall I place the order?</div>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <span style={{ padding: '3px 7px', border: '1px solid #c9d4bc', borderRadius: 5, fontSize: 9.5, background: '#fff', fontWeight: 600 }}>
                            Edit Cart
                          </span>
                          <span style={{ padding: '3px 8px', background: '#4f8f29', color: '#fff', borderRadius: 5, fontSize: 9.5, fontWeight: 700 }}>
                            Place Order
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid #dce5d1', borderRadius: 999, padding: '4px 6px 4px 10px', background: '#ffffff' }}>
                      <span style={{ flex: 1, fontSize: 10, color: '#9ca3af' }}>Type a message...</span>
                      <Mic size={11} color="#6e7867" />
                      <span style={{ width: 18, height: 18, borderRadius: 999, background: '#4f8f29', color: '#fff', display: 'grid', placeItems: 'center' }}>
                        <Send size={9} />
                      </span>
                    </div>
                  </div>

                  <div style={{ padding: 10, background: '#fcfdfb' }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Your Cart (4)</div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                      <img src="/images/dish-biryani.jpg" alt="" style={{ width: 24, height: 24, borderRadius: 5, objectFit: 'cover', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 9.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Veg Hakka Noodles</div>
                        <div style={{ color: '#6e7867', fontSize: 9 }}>₹199 × 2</div>
                      </div>
                      <strong style={{ fontSize: 9.5 }}>₹398</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
                      <img src="/images/dish-dosa.jpg" alt="" style={{ width: 24, height: 24, borderRadius: 5, objectFit: 'cover', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 9.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Veg Korma Bowl</div>
                        <div style={{ color: '#6e7867', fontSize: 9 }}>₹199 × 2</div>
                      </div>
                      <strong style={{ fontSize: 9.5 }}>₹398</strong>
                    </div>
                    <div style={{ borderTop: '1px solid #e1e8d8', paddingTop: 6, fontWeight: 800, display: 'flex', justifyContent: 'space-between' }}>
                      <span>Total</span>
                      <span>₹796</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="laptop-base" />
            </div>

            <div className="phone-frame" style={{ position: 'relative' }}>
              <svg width="22" height="22" viewBox="0 0 26 26" fill="none" style={{ position: 'absolute', top: -18, right: -14 }}>
                <path d="M5 10L2 4M13 8L15 2M19 14L25 11" stroke="#4f8f29" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
              <div className="phone-notch" />
              <div style={{ fontWeight: 800, fontSize: 11.5, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#4f8f29' }}>←</span> Order #TG12847
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {[
                  { label: 'Placed', time: '11:42 AM', done: true, current: false },
                  { label: 'Accepted', time: '11:44 AM', done: true, current: false },
                  { label: 'Preparing', time: '11:48 AM', done: true, current: false },
                  { label: 'Out for Delivery', time: '12:05 PM', done: true, current: true },
                  { label: 'Delivered', time: '', done: false, current: false },
                ].map((s, idx, arr) => (
                  <div key={s.label} className={`timeline-step ${s.current ? 'current' : ''}`}>
                    {idx < arr.length - 1 && <div className="timeline-line" />}
                    <span className={`timeline-dot ${s.done ? '' : 'pending'}`}>
                      {s.done && <Check size={9} strokeWidth={3} />}
                    </span>
                    <div>
                      <div style={{ fontWeight: s.current ? 700 : 600, fontSize: 10.5, color: s.current ? '#2f6114' : s.done ? '#161b13' : '#9ca3af' }}>
                        {s.label}
                      </div>
                      {s.time && <div style={{ fontSize: 9, color: '#6e7867' }}>{s.time}</div>}
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  marginTop: 10,
                  padding: '6px 8px',
                  borderRadius: 10,
                  background: '#eaf4df',
                  border: '1px solid #cce2b6',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontWeight: 800,
                  color: '#2f6114',
                }}
              >
                <Bike size={14} color="#4f8f29" /> ETA ~ 17 min
              </div>
            </div>
          </div>

          <div>
            <h2 className="tg-h2" style={{ fontSize: 22, marginBottom: 14 }}>
              Project Highlights
            </h2>
            <div className="highlights-stack">
              <div className="highlight-row-card">
                <div className="highlight-icon-box" style={{ flexShrink: 0 }}><Store size={20} /></div>
                <div>
                  <h4>Commerce API</h4>
                  <p>Restaurants, menus, carts, orders &amp; order lifecycle simulator.</p>
                </div>
              </div>
              <div className="highlight-row-card">
                <div className="highlight-icon-box" style={{ flexShrink: 0 }}><Link2 size={20} /></div>
                <div>
                  <h4>MCP Server</h4>
                  <p>Remote (Streamable HTTP), per-user auth, 8 tool functions.</p>
                </div>
              </div>
              <div className="highlight-row-card">
                <div className="highlight-icon-box" style={{ flexShrink: 0 }}><Bot size={20} /></div>
                <div>
                  <h4>Genie Web Agent</h4>
                  <p>Conversational ordering with tool calls, cart preview and multi-turn edits.</p>
                </div>
              </div>
              <div className="highlight-row-card">
                <div className="highlight-icon-box" style={{ flexShrink: 0 }}><ShieldCheck size={20} /></div>
                <div>
                  <h4>Safety &amp; Evaluations</h4>
                  <p>Guardrails for diet, allergens, budget &amp; 25+ automated evals with metrics.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="tg-section" style={{ paddingTop: 8, paddingBottom: 36 }}>
        <div className="cta-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <img src="/images/dish-biryani.jpg" alt="Fresh bowl" className="cta-bowl-img" />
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
            className="btn btn-glossy btn-lg"
            onClick={() => launchDemo()}
            disabled={loading}
          >
            <Sparkles size={15} /> Start Ordering <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="tg-footer" style={{ borderTop: '1px solid #e1e8d8' }}>
        <div className="wordmark">
          <img
            src="/images/logo-twiggy-genie.png"
            alt="Twiggy Genie"
            style={{ height: 32, width: 'auto', display: 'block' }}
          />
        </div>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', fontSize: 13, color: '#485242' }}>
          <a href="#home" style={{ color: 'inherit', textDecoration: 'none' }}>Home</a>
          <a href="#how-it-works" style={{ color: 'inherit', textDecoration: 'none' }}>How It Works</a>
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
          <a href="#why" style={{ color: 'inherit', textDecoration: 'none' }}>About</a>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', color: '#161b13' }}>
          <a href="https://github.com/Tejas-Ranjeet/twiggy-genie" target="_blank" rel="noreferrer" style={{ color: 'inherit' }} aria-label="GitHub">
            <Github size={18} />
          </a>
          <a href="https://www.linkedin.com" target="_blank" rel="noreferrer" style={{ color: 'inherit' }} aria-label="LinkedIn">
            <Linkedin size={18} />
          </a>
          <a href="https://www.youtube.com" target="_blank" rel="noreferrer" style={{ color: 'inherit' }} aria-label="YouTube">
            <Youtube size={18} />
          </a>
        </div>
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

function AuthSetupPage({
  initialMode,
  onBack,
  onModeChange,
  onSuccess,
}: {
  initialMode: 'login' | 'signup';
  onBack: () => void;
  onModeChange: (mode: 'login' | 'signup') => void;
  onSuccess: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);
  const [email, setEmail] = useState(initialMode === 'login' ? 'demo@twiggy.in' : '');
  const [password, setPassword] = useState(initialMode === 'login' ? 'demo1234' : '');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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

  const quickDemo = async () => {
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

  return (
    <div className="auth-fullpage">
      <div className="auth-mascot-side">
        <button
          type="button"
          className="wordmark"
          onClick={onBack}
          style={{ marginBottom: 20 }}
        >
          <img
            src="/images/logo-twiggy-genie.png"
            alt="Twiggy Genie"
            style={{ height: 48, width: 'auto', display: 'block' }}
          />
        </button>

        <img
          src={MASCOT.welcome}
          alt="Twiggy Genie Mascot"
          className="auth-mascot-img mascot-float"
        />

        <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 800 }}>
          Safe, Personalized Ordering
        </h2>
        <p style={{ margin: 0, fontSize: 13.5, color: '#485242', maxWidth: 340 }}>
          Set your diet, allergens, city, and budget once. Twiggy Genie enforces them in backend
          code on every single order.
        </p>
      </div>

      <div className="auth-form-side">
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'none',
            border: 'none',
            color: '#4f8f29',
            fontWeight: 600,
            fontSize: 13,
            alignSelf: 'flex-start',
            padding: 0,
            marginBottom: 16,
          }}
        >
          ← Back to Home
        </button>

        <h1 style={{ margin: '0 0 4px', fontSize: 26, fontWeight: 800 }}>
          {mode === 'login' ? 'Welcome back' : 'Create Account & Setup Profile'}
        </h1>
        <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#6e7867' }}>
          {mode === 'login'
            ? 'Sign in to continue ordering with Twiggy Genie.'
            : 'Fill in your dietary preferences and delivery details to protect every order.'}
        </p>

        <div className="auth-tabs" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              onModeChange('login');
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setMode('signup');
              onModeChange('signup');
              setError(null);
              if (email === 'demo@twiggy.in') {
                setEmail('');
                setPassword('');
              }
            }}
          >
            Setup Profile (Sign Up)
          </button>
        </div>

        {error && (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              padding: '9px 12px',
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={submit}>
          {mode === 'signup' && (
            <div className="field">
              <label>Full Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tejas Ranjeet"
                required
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: mode === 'signup' ? '1fr 1fr' : '1fr', gap: 12 }}>
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div className="field">
              <label>Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>
          </div>

          {mode === 'signup' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
                  <label>Diet Preference</label>
                  <select value={diet} onChange={(e) => setDiet(e.target.value as DietType)}>
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain (No Onion/Garlic)</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 12 }}>
                <div className="field">
                  <label>Delivery Address</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, Area, Landmark"
                    required
                  />
                </div>
                <div className="field">
                  <label>Default Budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="field">
                <label>Allergens to Block Automatically</label>
                <AllergenPicker allergens={allergens} onChange={setAllergens} />
              </div>
            </>
          )}

          {mode === 'login' ? (
            <button
              type="submit"
              className="tg-login-pill-btn"
              style={{ display: 'flex', width: '100%', maxWidth: 230, margin: '8px auto 0', padding: '6px 16px' }}
              disabled={loading}
            >
              <span className="tg-login-pill-circle" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 5a7 7 0 1 0 0 14"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <g className="tg-login-arrow">
                    <path
                      d="M19 12H10m0 0l3.2-3.2M10 12l3.2 3.2"
                      stroke="#ffffff"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                </svg>
              </span>
              <span className="tg-login-pill-text">{loading ? 'LOGGING IN...' : 'LOGIN'}</span>
            </button>
          ) : (
            <button
              className="btn btn-glossy btn-lg"
              style={{ width: '100%', marginTop: 6 }}
              disabled={loading}
            >
              {loading ? 'Please wait...' : 'Save Profile & Start Ordering'}
            </button>
          )}
        </form>

        <div
          style={{
            marginTop: 16,
            paddingTop: 16,
            borderTop: '1px solid #e1e8d8',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12.5, color: '#6e7867' }}>
            Want to explore immediately?
          </span>
          <button
            type="button"
            className="btn btn-try-outline btn-pill"
            style={{ padding: '8px 16px', fontSize: 13, fontWeight: 600, gap: 7 }}
            onClick={quickDemo}
            disabled={loading}
          >
            <User size={14} color="#3b6e19" /> Continue with Demo Account <ArrowRight size={13} color="#4f8f29" />
          </button>
        </div>
      </div>
    </div>
  );
}

function GroupOrderPage({
  code,
  signedInUser,
  onBack,
  onSynced,
}: {
  code: string;
  signedInUser: UserProfile | null;
  onBack: () => void;
  onSynced: (cart: CartSummary) => Promise<void>;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getGroupOrder>> | null>(null);
  const [friendName, setFriendName] = useState(signedInUser?.name || '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try {
      setError(null);
      setData(await api.getGroupOrder(code));
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [code]);

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/group/${code}` : `/group/${code}`;

  return (
    <div style={{ minHeight: '100vh', background: '#f6f8f3', padding: '20px 24px 48px' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto' }}>
        <div
          className="topbar"
          style={{ margin: '0 0 20px', borderRadius: 20 }}
        >
          <button type="button" className="wordmark" onClick={onBack}>
            <img src="/images/logo-twiggy-genie.png" alt="Twiggy Genie" style={{ height: 34, width: 'auto' }} />
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="pill accent">Group #{code}</span>
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              <Copy size={14} /> {copied ? 'Link Copied!' : 'Copy Share Link'}
            </button>
            <button className="btn" onClick={onBack}>
              ← Back
            </button>
          </div>
        </div>

        {error && (
          <div className="card" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#b91c1c', marginBottom: 14 }}>
            {error}
          </div>
        )}
        {notice && (
          <div className="card" style={{ borderColor: '#c5deac', background: '#eaf4df', color: '#2f6114', marginBottom: 14 }}>
            {notice}
          </div>
        )}

        {data && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 0.85fr', gap: 20, alignItems: 'start' }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{data.restaurant_name}</h2>
                  <div style={{ fontSize: 12.5, color: '#6e7867' }}>
                    Share this link with friends so they can add their dishes below.
                  </div>
                </div>
                <input
                  value={friendName}
                  onChange={(e) => setFriendName(e.target.value)}
                  placeholder="Your name (e.g. Rahul)"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid #c9d4bc',
                    fontSize: 13,
                    minWidth: 180,
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.menu.map((dish) => (
                  <div key={dish.id} className="cart-item-row">
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{dish.name}</div>
                      <div style={{ fontSize: 12, color: '#6e7867' }}>
                        {dish.veg_type} {dish.jain_friendly ? '· Jain' : ''} · Spice {dish.spice_level}/5
                        {dish.allergens.length > 0 ? ` · Contains: ${dish.allergens.join(', ')}` : ''}
                      </div>
                    </div>
                    <strong style={{ fontSize: 14 }}>₹{dish.price}</strong>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={async () => {
                        await api.addGroupOrderItem(code, {
                          added_by: friendName.trim() || 'Friend',
                          dish_id: dish.id,
                          quantity: 1,
                        });
                        setNotice(`Added ${dish.name} as ${friendName.trim() || 'Friend'}!`);
                        await load();
                      }}
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>
                Group Cart ({data.items.reduce((s, i) => s + i.quantity, 0)})
              </h3>
              {data.items.length === 0 ? (
                <p style={{ fontSize: 13, color: '#6e7867', margin: 0 }}>
                  No items yet. Add a dish from the menu!
                </p>
              ) : (
                <>
                  {data.items.map((item, idx) => (
                    <div key={`${item.dish_id}_${item.added_by}_${idx}`} className="cart-item-row">
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.dish_name}</div>
                        <div style={{ fontSize: 11.5, color: '#6e7867' }}>
                          Added by <strong>{item.added_by}</strong> · Qty {item.quantity}
                        </div>
                      </div>
                      <strong style={{ fontSize: 13.5 }}>₹{item.unit_price * item.quantity}</strong>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, marginTop: 12, paddingTop: 10, borderTop: '1px solid #e1e8d8' }}>
                    <span>Group Subtotal</span>
                    <span>₹{data.subtotal}</span>
                  </div>
                  {signedInUser && (
                    <button
                      className="btn btn-glossy"
                      style={{ width: '100%', marginTop: 12 }}
                      onClick={async () => {
                        const res = await api.syncGroupOrder(code);
                        if (res.skipped.length > 0) {
                          setNotice(
                            `Synced safe items to your cart. Blocked ${res.skipped.length} item(s) due to your diet/allergen guardrails.`
                          );
                        }
                        await onSynced(res.cart);
                      }}
                    >
                      Sync to My Cart &amp; Checkout
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AllergenPicker({
  allergens,
  onChange,
}: {
  allergens: string[];
  onChange: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const [custom, setCustom] = useState('');
  const extraAllergens = allergens.filter((a) => !ALLERGENS.includes(a));

  const addCustom = () => {
    const items = custom
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/\s+/g, '_'))
      .filter(Boolean);
    if (items.length === 0) return;
    onChange((prev) => Array.from(new Set([...prev, ...items])));
    setCustom('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
        {ALLERGENS.map((a) => {
          const active = allergens.includes(a);
          return (
            <button
              type="button"
              key={a}
              className={`chip ${active ? 'selected' : ''}`}
              onClick={() =>
                onChange((prev) => (active ? prev.filter((x) => x !== a) : [...prev, a]))
              }
            >
              {a.replace('_', ' ')}
            </button>
          );
        })}
        {extraAllergens.map((a) => (
          <button
            type="button"
            key={a}
            className="chip selected"
            title="Click to remove"
            onClick={() => onChange((prev) => prev.filter((x) => x !== a))}
          >
            {a.replace(/_/g, ' ')} ×
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 7 }}>
        <input
          type="text"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Other allergen (e.g. sesame, mustard, mushroom)"
          style={{ flex: 1, padding: '7px 11px', fontSize: 13 }}
        />
        <button
          type="button"
          className="btn"
          style={{ padding: '7px 12px', fontSize: 12.5 }}
          onClick={addCustom}
        >
          + Add
        </button>
      </div>
    </div>
  );
}

function ProfilePage({
  user,
  orders,
  initialTab = 'overview',
  onNavigate,
  onReorder,
  onSaved,
}: {
  user: UserProfile;
  orders: Order[];
  initialTab?: 'overview' | 'details' | 'twin';
  onNavigate: (path: string) => void;
  onReorder: (prompt: string) => void;
  onSaved: (u: UserProfile) => void;
}) {
  const [tab, setTab] = useState<'overview' | 'details' | 'twin'>(initialTab);
  const [twin, setTwin] = useState<any>(null);
  const [twinLoading, setTwinLoading] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'twin') return;
    setTwinLoading(true);
    api
      .getFoodTwin()
      .then(setTwin)
      .catch(() => {})
      .finally(() => setTwinLoading(false));
  }, [tab, orders.length]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`twiggy_avatar_${user.id}`);
    } catch {
      return null;
    }
  });
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const nonCancelled = orders.filter((o) => o.status !== 'CANCELLED');
  const deliveredCount = orders.filter((o) => o.status === 'DELIVERED').length;
  const favMap = new Map<string, { name: string; count: number; lastTotal: number }>();
  for (const o of nonCancelled) {
    const prev = favMap.get(o.restaurant_id) || { name: o.restaurant_name, count: 0, lastTotal: o.total };
    prev.count += 1;
    favMap.set(o.restaurant_id, prev);
  }
  const favoriteRestaurants = [...favMap.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3);
  const recentOrder = [...orders].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )[0];

  const dietLabel =
    diet === 'veg'
      ? 'Vegetarian'
      : diet === 'jain'
        ? 'Jain'
        : diet === 'eggetarian'
          ? 'Eggetarian'
          : 'Non-Veg';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      onSaved(res.user);
      setSavedMsg('Profile & guardrails updated!');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (dataUrl) {
        setAvatarUrl(dataUrl);
        try {
          localStorage.setItem(`twiggy_avatar_${user.id}`, dataUrl);
        } catch {
          // ignore storage quota errors
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <div className="ws-center-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={MASCOT.preferences} alt="My Profile" className="mascot-avatar-sm" />
          <div>
            <span style={{ fontWeight: 800, fontSize: 15 }}>My Profile</span>
            <span style={{ color: '#6e7867', fontSize: 13, marginLeft: 8 }}>
              · Account, preferences &amp; guardrails
            </span>
          </div>
        </div>
      </div>

      <div className="prof-center-scroll">
        <div className="prof-main">

        {/* Hero Banner */}
        <div className="prof-hero">
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div className="prof-avatar-wrap">
              <div className="prof-avatar">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={user.name} />
                ) : (
                  user.name.charAt(0).toUpperCase()
                )}
              </div>
              <button
                type="button"
                className="prof-avatar-cam"
                onClick={() => avatarInputRef.current?.click()}
                title="Change profile picture"
                aria-label="Change profile picture"
              >
                <Camera size={13} />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleAvatarChange}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, lineHeight: 1.15 }}>{user.name}</h2>
              <div style={{ fontSize: 13.5, color: '#485242', lineHeight: 1.3 }}>{user.email}</div>
            </div>
          </div>
          <img
            src={MASCOT.orderPlaced}
            alt="Twiggy Genie"
            style={{ width: 112, height: 'auto', flexShrink: 0 }}
          />
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="prof-tabs">
          <button className={`prof-tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
            Overview
          </button>
          <button className={`prof-tab ${tab === 'twin' ? 'active' : ''}`} onClick={() => setTab('twin')}>
            <Sparkles size={14} /> My Food Twin
          </button>
          <button className={`prof-tab ${tab === 'details' ? 'active' : ''}`} onClick={() => setTab('details')}>
            Profile Details
          </button>
          <button className="prof-tab" onClick={() => onNavigate('/orders')}>
            Order History
          </button>
        </div>

        {savedMsg && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: '#eef7e3',
              border: '1px solid #c5deac',
              color: '#2f6114',
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            {savedMsg}
          </div>
        )}

        {tab === 'twin' ? (
          twinLoading && !twin ? (
            <div className="prof-card" style={{ textAlign: 'center', padding: 36, color: '#6e7867' }}>
              <Loader2 size={24} color="#4f8f29" />
              <div style={{ marginTop: 8 }}>Analyzing your Food Twin...</div>
            </div>
          ) : twin ? (
            <>
              <div className="prof-card" style={{ background: 'linear-gradient(135deg, #f7fcf2 0%, #eaf6de 100%)', borderColor: '#cfe5b8' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span className="prof-pref-pill">Confidence {twin.confidence}%</span>
                      <span style={{ fontSize: 11.5, color: '#6e7867' }}>
                        Updated {new Date(twin.data_freshness).toLocaleTimeString()}
                      </span>
                    </div>
                    <h3 style={{ margin: '4px 0', fontSize: 21, fontWeight: 800, color: '#1b380c' }}>
                      {twin.personality_title}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13.5, color: '#425239', maxWidth: 620 }}>
                      {twin.personality_description}
                    </p>
                  </div>
                  <button
                    className="btn"
                    style={{ borderRadius: 999, padding: '6px 14px', fontSize: 12.5 }}
                    disabled={twinLoading}
                    onClick={async () => {
                      setTwinLoading(true);
                      try {
                        setTwin(await api.refreshFoodTwin());
                      } finally {
                        setTwinLoading(false);
                      }
                    }}
                  >
                    <RefreshCw size={13} /> {twinLoading ? 'Refreshing...' : 'Refresh Twin'}
                  </button>
                </div>
              </div>

              <div className="prof-kpis">
                <div className="prof-kpi-card">
                  <div>
                    <div style={{ fontSize: 11.5, color: '#6e7867', fontWeight: 600 }}>Favourite Cuisine</div>
                    <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                      {twin.cuisine_personality.preferred_cuisine || 'Exploring'}
                    </div>
                  </div>
                </div>
                <div className="prof-kpi-card">
                  <div>
                    <div style={{ fontSize: 11.5, color: '#6e7867', fontWeight: 600 }}>Taste &amp; Spice</div>
                    <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                      {twin.taste_personality.spice_label}
                      {twin.taste_personality.spice_mean ? ` (${twin.taste_personality.spice_mean}/5)` : ''}
                    </div>
                  </div>
                </div>
                <div className="prof-kpi-card">
                  <div>
                    <div style={{ fontSize: 11.5, color: '#6e7867', fontWeight: 600 }}>Avg Spend</div>
                    <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                      {twin.spending_personality.avg_spend > 0
                        ? `₹${twin.spending_personality.avg_spend}`
                        : `₹${twin.spending_personality.default_budget} cap`}
                    </div>
                  </div>
                </div>
                <div className="prof-kpi-card">
                  <div>
                    <div style={{ fontSize: 11.5, color: '#6e7867', fontWeight: 600 }}>Discovery Progress</div>
                    <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                      {twin.discovery_personality.cuisines_tried}/{twin.discovery_personality.total_city_cuisines} cuisines
                    </div>
                  </div>
                </div>
              </div>

              <div className="prof-grid-2">
                <div className="prof-card">
                  <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800 }}>Cuisine Affinity Distribution</h3>
                  {twin.cuisine_personality.distribution.length === 0 ? (
                    <p style={{ fontSize: 13, color: '#6e7867', margin: 0 }}>
                      Complete an order to unlock your cuisine affinity breakdown.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {twin.cuisine_personality.distribution.map((c: any) => (
                        <div key={c.cuisine} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                          <span style={{ width: 110, fontWeight: 600 }}>{c.cuisine}</span>
                          <div className="twin-bar-track">
                            <div className="twin-bar-fill" style={{ width: `${Math.round(c.score * 100)}%` }} />
                          </div>
                          <span style={{ width: 38, textAlign: 'right', fontWeight: 700, color: '#2f6114' }}>
                            {Math.round(c.score * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {twin.cuisine_personality.unexplored_cuisines.length > 0 && (
                    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#6e7867', marginBottom: 6 }}>
                        Unexplored Cuisines in {user.city}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {twin.cuisine_personality.unexplored_cuisines.map((c: string) => (
                          <button
                            key={c}
                            className="chip"
                            onClick={() => onReorder(`Show me ${c} options in ${user.city}`)}
                          >
                            + {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="prof-card">
                  <h3 style={{ margin: '0 0 10px', fontSize: 15.5, fontWeight: 800 }}>Suggested Next Discovery</h3>
                  {twin.discovery_personality.suggested_next_discovery ? (
                    <div style={{ padding: 12, borderRadius: 12, background: '#f8fcf4', border: '1px solid #dcedca', marginBottom: 14 }}>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                        {twin.discovery_personality.suggested_next_discovery.dish_name}
                      </div>
                      <div style={{ fontSize: 12.5, color: '#4c5746', margin: '3px 0 10px' }}>
                        {twin.discovery_personality.suggested_next_discovery.restaurant_name} ({twin.discovery_personality.suggested_next_discovery.cuisine}) · ₹{twin.discovery_personality.suggested_next_discovery.price} · ~{twin.discovery_personality.suggested_next_discovery.eta_minutes} mins
                      </div>
                      <button
                        className="btn btn-primary"
                        style={{ padding: '6px 14px', fontSize: 12.5 }}
                        onClick={() =>
                          onReorder(
                            `Show me ${twin.discovery_personality.suggested_next_discovery.dish_name} from ${twin.discovery_personality.suggested_next_discovery.restaurant_name}`
                          )
                        }
                      >
                        Explore with Genie →
                      </button>
                    </div>
                  ) : null}

                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#6e7867', marginBottom: 6 }}>
                    Why Your Food Twin Inferred This
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: '#485242', display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {twin.inference_explanations.map((ex: string, i: number) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          ) : null
        ) : tab === 'overview' ? (
          <>
            {/* 4 KPI Cards */}
            <div className="prof-kpis">
              <div className="prof-kpi-card">
                <div className="prof-kpi-icon" style={{ background: '#eaf5df', color: '#4f8f29' }}>
                  <ShoppingBag size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{orders.length}</div>
                  <div style={{ fontSize: 12, color: '#6e7867' }}>Total Orders</div>
                </div>
              </div>
              <div className="prof-kpi-card">
                <div className="prof-kpi-icon" style={{ background: '#fef6e0', color: '#d97706' }}>
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{deliveredCount}</div>
                  <div style={{ fontSize: 12, color: '#6e7867' }}>Delivered Orders</div>
                </div>
              </div>
              <div className="prof-kpi-card">
                <div className="prof-kpi-icon" style={{ background: '#fdecee', color: '#dc2626' }}>
                  <Store size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{favMap.size}</div>
                  <div style={{ fontSize: 12, color: '#6e7867' }}>Favourite Spots</div>
                </div>
              </div>
              <div className="prof-kpi-card">
                <div className="prof-kpi-icon" style={{ background: '#eaf5df', color: '#2f6114' }}>
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>₹{user.default_budget}</div>
                  <div style={{ fontSize: 12, color: '#6e7867' }}>Default Budget</div>
                </div>
              </div>
            </div>

            {/* Quick Actions + Your Preferences */}
            <div className="prof-grid-2">
              <div className="prof-card">
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Quick Actions</h3>
                <div className="prof-quick-grid">
                  <button
                    className="prof-quick-btn"
                    onClick={() => {
                      if (recentOrder) {
                        const summary = recentOrder.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ');
                        onReorder(`Reorder from ${recentOrder.restaurant_name}: ${summary}`);
                      } else {
                        onNavigate('/chat');
                      }
                    }}
                  >
                    <span>Reorder Previous Order</span>
                    <ArrowRight size={15} color="#4f8f29" />
                  </button>
                  <button className="prof-quick-btn" onClick={() => onNavigate('/orders')}>
                    <span>View Order History</span>
                    <ArrowRight size={15} color="#4f8f29" />
                  </button>
                  <button className="prof-quick-btn" onClick={() => setTab('details')}>
                    <span>Update Address</span>
                    <ArrowRight size={15} color="#4f8f29" />
                  </button>
                  <button className="prof-quick-btn" onClick={() => setTab('details')}>
                    <span>Update Preferences</span>
                    <ArrowRight size={15} color="#4f8f29" />
                  </button>
                </div>
              </div>

              <div className="prof-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Your Preferences</h3>
                  <button className="btn" style={{ padding: '5px 12px', fontSize: 12, borderRadius: 999 }} onClick={() => setTab('details')}>
                    <Pencil size={12} /> Edit
                  </button>
                </div>
                <div className="prof-pref-row">
                  <span style={{ color: '#6e7867' }}>Diet Type</span>
                  <span className="prof-pref-pill">{dietLabel}</span>
                </div>
                <div className="prof-pref-row">
                  <span style={{ color: '#6e7867' }}>Delivery City</span>
                  <span className="prof-pref-pill">{user.city} · {user.address}</span>
                </div>
                <div className="prof-pref-row">
                  <span style={{ color: '#6e7867' }}>Allergies Blocked</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {user.allergens.length > 0 ? (
                      user.allergens.map((a) => (
                        <span key={a} className="prof-pref-pill">
                          No {a}
                        </span>
                      ))
                    ) : (
                      <span className="prof-pref-pill">None</span>
                    )}
                  </div>
                </div>
                <div className="prof-pref-row">
                  <span style={{ color: '#6e7867' }}>Default Budget</span>
                  <span className="prof-pref-pill">₹{user.default_budget}</span>
                </div>
              </div>
            </div>

            {/* Favourite Restaurants + Recent Order */}
            <div className="prof-grid-2">
              <div className="prof-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Favourite Restaurants</h3>
                  <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('/orders')}>
                    View All →
                  </button>
                </div>
                {favoriteRestaurants.length === 0 ? (
                  <div style={{ fontSize: 13, color: '#6e7867', padding: '12px 0' }}>
                    Place an order with Genie to build your favourite restaurants list.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {favoriteRestaurants.map(([restId, info]) => (
                      <div
                        key={restId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: '1px solid var(--border)',
                          background: '#fafcf8',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{info.name}</div>
                          <div style={{ fontSize: 12, color: '#6e7867' }}>
                            Ordered {info.count} time{info.count > 1 ? 's' : ''}
                          </div>
                        </div>
                        <button
                          className="btn"
                          style={{ padding: '5px 10px', fontSize: 12 }}
                          onClick={() => onReorder(`Order my usual from ${info.name}`)}
                        >
                          Order Again
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="prof-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Recent Order</h3>
                  <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('/orders')}>
                    View All →
                  </button>
                </div>
                {!recentOrder ? (
                  <div style={{ fontSize: 13, color: '#6e7867', padding: '12px 0' }}>
                    No recent orders yet. Start a conversation with Genie!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {recentOrder.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
                        </div>
                        <div style={{ fontSize: 12.5, color: '#6e7867', marginTop: 2 }}>
                          {recentOrder.restaurant_name} · {new Date(recentOrder.created_at).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 16 }}>₹{recentOrder.total}</div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={`status-badge status-${recentOrder.status}`}>{recentOrder.status}</span>
                      <button
                        className="btn"
                        style={{ padding: '6px 14px', fontSize: 12.5, borderRadius: 999 }}
                        onClick={() => {
                          const summary = recentOrder.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ');
                          onReorder(`Reorder from ${recentOrder.restaurant_name}: ${summary}`);
                        }}
                      >
                        ↻ Reorder
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="prof-card" style={{ maxWidth: 680 }}>
            <h3 style={{ margin: '0 0 14px', fontSize: 17, fontWeight: 800 }}>
              {tab === 'details'
                ? 'Edit Profile Details'
                : tab === 'addresses'
                  ? 'Edit Delivery City & Address'
                  : 'Edit Diet, Budget & Allergen Guardrails'}
            </h3>
            <form onSubmit={save}>
              <div className="field">
                <label>Full Name</label>
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 12 }}>
                <div className="field">
                  <label>Delivery Address</label>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Default Budget (₹)</label>
                  <input type="number" min={50} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
                </div>
              </div>
              <div className="field">
                <label>Allergens to Block Automatically</label>
                <AllergenPicker allergens={allergens} onChange={setAllergens} />
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <button type="button" className="btn" onClick={() => setTab('overview')}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-glossy btn-lg" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </form>
          </div>
        )}
        </div>
      </div>
    </>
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

function WhatIfView({
  user,
  cart,
  onCartUpdated,
  onNavigate,
}: {
  user: UserProfile;
  cart: CartSummary | null;
  onCartUpdated: (c: CartSummary) => void;
  onNavigate: (path: string) => void;
}) {
  const [scenario, setScenario] = useState<string>('budget_change');
  const [priority, setPriority] = useState<string>('best_match');
  const [budget, setBudget] = useState<number>(user.default_budget + 100);
  const [groupSize, setGroupSize] = useState<number>(4);
  const [query, setQuery] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const runSim = async (overrideScenario?: string) => {
    const activeScenario = overrideScenario || scenario;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await api.runWhatIf({
        scenario_type: activeScenario,
        priority,
        new_budget: budget,
        group_size: groupSize,
        query: query.trim() || undefined,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSim('budget_change');
  }, []);

  const applyOption = async (opt: any) => {
    const hasDifferentRest = cart?.restaurant_id && cart.restaurant_id !== opt.restaurant_id && cart.items.length > 0;
    const msg = hasDifferentRest
      ? `Replace your current ${cart?.restaurant_name} cart with "${opt.dish_name}" from ${opt.restaurant_name} (₹${opt.unit_price})?`
      : `Add "${opt.dish_name}" from ${opt.restaurant_name} (₹${opt.unit_price}) to your cart?`;
    if (!window.confirm(msg)) return;
    try {
      const res = await api.addToCart(opt.dish_id, 1, Boolean(hasDifferentRest));
      onCartUpdated(res.cart);
      setStatusMsg(`Added ${opt.dish_name} from ${opt.restaurant_name} to your cart!`);
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  return (
    <>
      <div className="ws-center-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SlidersHorizontal size={18} color="#4f8f29" />
          <div>
            <span style={{ fontWeight: 800, fontSize: 15 }}>Explore What If?</span>
            <span style={{ color: '#6e7867', fontSize: 13, marginLeft: 8 }}>
              · Read-only counterfactual simulator (cart untouched)
            </span>
          </div>
        </div>
        <button className="btn" style={{ padding: '6px 12px', fontSize: 12.5 }} onClick={() => onNavigate('/chat')}>
          Back to Chat
        </button>
      </div>

      <div className="orders-page">
        <div className="prof-card">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {(
              [
                ['budget_change', 'Budget Change'],
                ['restaurant_comparison', 'Compare Restaurants'],
                ['delivery_speed', 'Fastest Delivery'],
                ['cart_optimization', 'Cheaper Cart'],
                ['group_order', 'Group Split'],
                ['preference_change', 'Less Spicy'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={`orders-filter-pill ${scenario === k ? 'active' : ''}`}
                onClick={() => {
                  setScenario(k);
                  runSim(k);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="field" style={{ margin: 0, minWidth: 160, flex: 1 }}>
              <label>Dish / Keyword (optional)</label>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. biryani, dosa, paneer" />
            </div>
            {scenario === 'budget_change' && (
              <div className="field" style={{ margin: 0, width: 130 }}>
                <label>New Budget (₹)</label>
                <input type="number" min={50} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
              </div>
            )}
            {scenario === 'group_order' && (
              <div className="field" style={{ margin: 0, width: 120 }}>
                <label>Group Size</label>
                <input type="number" min={2} max={20} value={groupSize} onChange={(e) => setGroupSize(Number(e.target.value))} />
              </div>
            )}
            <div className="field" style={{ margin: 0, width: 165 }}>
              <label>Optimize For</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="best_match">Best Personal Match</option>
                <option value="lowest_cost">Lowest Cost</option>
                <option value="fastest_delivery">Fastest Delivery</option>
                <option value="highest_rating">Highest Rating</option>
                <option value="best_value">Best Value</option>
              </select>
            </div>
            <button className="btn btn-primary" onClick={() => runSim()} disabled={loading}>
              {loading ? 'Simulating...' : 'Simulate'}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div style={{ padding: '10px 14px', borderRadius: 12, background: '#eef7e3', border: '1px solid #c5deac', color: '#2f6114', fontSize: 13, fontWeight: 600 }}>
            {statusMsg}
          </div>
        )}

        {result && (
          <>
            <div className="prof-card" style={{ background: '#f6faf1', borderColor: '#d7e8c4' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#4f8f29', marginBottom: 4 }}>
                BASELINE · {result.baseline.label}
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: '#161b13' }}>
                Total ₹{result.baseline.total}
                {result.baseline.eta_minutes ? ` · ~${result.baseline.eta_minutes} mins ETA` : ''}
              </div>
              <div style={{ fontSize: 13, color: '#485242', marginTop: 4 }}>{result.trade_off_summary}</div>
            </div>

            <div className="whatif-grid">
              {result.alternatives.map((opt: any, idx: number) => (
                <div key={opt.dish_id} className={`whatif-card ${idx === 0 ? 'best' : ''}`}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <span className="prof-pref-pill">Match {opt.match_score}/100</span>
                      {opt.savings_vs_baseline > 0 && (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#2f6114' }}>
                          Save ₹{opt.savings_vs_baseline}
                        </span>
                      )}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>{opt.dish_name}</div>
                    <div style={{ fontSize: 12.5, color: '#6e7867', marginBottom: 8 }}>
                      {opt.restaurant_name} ({opt.cuisine}) · ⭐ {opt.rating}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      ₹{opt.total_cost}{' '}
                      <span style={{ fontWeight: 500, color: '#6e7867', fontSize: 12 }}>
                        (Item ₹{opt.unit_price} + {opt.delivery_fee === 0 ? 'FREE' : `₹${opt.delivery_fee}`} del) · ~{opt.eta_minutes} mins
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: '#485242', margin: '8px 0 0' }}>{opt.explanation}</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button className="btn btn-primary" style={{ flex: 1, fontSize: 12, padding: '7px 10px' }} onClick={() => applyOption(opt)}>
                      Apply This Option
                    </button>
                    <button className="btn" style={{ fontSize: 12, padding: '7px 10px' }} onClick={() => setStatusMsg('Kept your original selection.')}>
                      Keep Original
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function MissionsView({
  user,
  onExplore,
}: {
  user: UserProfile;
  onExplore: (prompt: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getMissions());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const claim = async (id: string) => {
    try {
      const res = await api.claimMission(id);
      setMsg(`Badge unlocked: ${res.achievement.badge_name}!`);
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <>
      <div className="ws-center-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Trophy size={18} color="#4f8f29" />
          <div>
            <span style={{ fontWeight: 800, fontSize: 15 }}>Your Food Adventure</span>
            <span style={{ color: '#6e7867', fontSize: 13, marginLeft: 8 }}>
              · Personalized discovery challenges in {user.city}
            </span>
          </div>
        </div>
        <button className="btn btn-primary" style={{ padding: '6px 14px', fontSize: 12.5 }} onClick={() => onExplore('Suggest a dish to help complete my active food mission')}>
          <Compass size={14} /> Explore with Genie
        </button>
      </div>

      <div className="orders-page">
        {msg && (
          <div style={{ padding: '10px 14px', borderRadius: 12, background: '#eef7e3', border: '1px solid #c5deac', color: '#2f6114', fontWeight: 700, fontSize: 13 }}>
            {msg}
          </div>
        )}

        {loading || !data ? (
          <div className="prof-card" style={{ textAlign: 'center', padding: 36, color: '#6e7867' }}>
            <Loader2 size={24} color="#4f8f29" />
          </div>
        ) : (
          <>
            <div className="orders-stats-row">
              <div className="orders-stat-card">
                <div className="orders-stat-label">Active Missions</div>
                <div className="orders-stat-value">{data.stats.active_count}</div>
              </div>
              <div className="orders-stat-card">
                <div className="orders-stat-label">Ready to Claim</div>
                <div className="orders-stat-value" style={{ color: 'var(--green-dark)' }}>{data.completed.length}</div>
              </div>
              <div className="orders-stat-card">
                <div className="orders-stat-label">Badges Earned</div>
                <div className="orders-stat-value">{data.achievements.length}</div>
              </div>
              <div className="orders-stat-card">
                <div className="orders-stat-label">Completed Total</div>
                <div className="orders-stat-value">{data.stats.total_completed}</div>
              </div>
            </div>

            {data.achievements.length > 0 && (
              <div className="prof-card">
                <h3 style={{ margin: '0 0 10px', fontSize: 15.5, fontWeight: 800 }}>Earned Achievement Badges</h3>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {data.achievements.map((a: any) => (
                    <div key={a.id} className="badge-pill-card">
                      <Trophy size={15} color="#4f8f29" />
                      <span>{a.badge_name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.completed.length > 0 && (
              <div className="prof-card" style={{ borderColor: '#88c456', background: '#f9fdf4' }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 15.5, fontWeight: 800 }}>Completed — Claim Your Badge!</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {data.completed.map((m: any) => (
                    <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>{m.title}</div>
                        <div style={{ fontSize: 12.5, color: '#485242' }}>{m.description}</div>
                      </div>
                      <button className="btn btn-primary" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={() => claim(m.id)}>
                        Claim "{m.badge_name}"
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="whatif-grid">
              {data.active.map((m: any) => {
                const pct = Math.round((m.progress / Math.max(1, m.target_count)) * 100);
                return (
                  <div key={m.id} className="whatif-card">
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span className="prof-pref-pill">{m.category}</span>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#6e7867' }}>{m.difficulty}</span>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 15 }}>{m.title}</div>
                      <p style={{ fontSize: 12.5, color: '#485242', margin: '4px 0 8px' }}>{m.description}</p>
                      <div className="mission-progress">
                        <div className="mission-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#6e7867' }}>
                        <span>Progress: {m.progress} / {m.target_count}</span>
                        <span>Badge: {m.badge_name}</span>
                      </div>
                    </div>
                    <button
                      className="btn"
                      style={{ width: '100%', fontSize: 12.5, marginTop: 6 }}
                      onClick={() => onExplore(`Help me complete the "${m.title}" food mission: ${m.description}`)}
                    >
                      Find Qualifying Dishes →
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </>
  );
}
