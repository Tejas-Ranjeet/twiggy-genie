import type { CartSummary, Order, ToolTraceItem, UserProfile } from '../shared/types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProfile: () => apiFetch<{ user: UserProfile }>('/api/profile'),

  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getCart: () => apiFetch<CartSummary>('/api/cart'),

  setCartQuantity: (dishId: string, quantity: number) =>
    apiFetch<CartSummary>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => apiFetch<CartSummary>('/api/cart', { method: 'DELETE' }),

  previewOrder: () =>
    apiFetch<{
      confirmation_id: string;
      cart: CartSummary;
      requires_high_value_confirmation: boolean;
      warning?: string;
    }>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value?: boolean) =>
    apiFetch<Order>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  getOrders: () => apiFetch<{ orders: Order[] }>('/api/orders'),

  cancelOrder: (orderId: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }),

  getChatSessions: () =>
    apiFetch<{
      sessions: { id: string; title: string; message_count: number; updated_at: string }[];
    }>('/api/chat/sessions'),

  createChatSession: () =>
    apiFetch<{ session_id: string; messages: [] }>('/api/chat/sessions', { method: 'POST' }),

  deleteChatSession: (sessionId: string) =>
    apiFetch<{ ok: boolean }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),

  getChatHistory: (sessionId?: string) =>
    apiFetch<{
      session_id: string;
      messages: { role: 'user' | 'assistant'; content: string }[];
    }>(sessionId ? `/api/chat/history?session_id=${encodeURIComponent(sessionId)}` : '/api/chat/history'),

  clearChatHistory: () => apiFetch<{ ok: boolean; session_id: string }>('/api/chat/history', { method: 'DELETE' }),

  createGroupOrder: (restaurant_id?: string) =>
    apiFetch<{
      code: string;
      restaurant_id: string;
      restaurant_name: string;
      share_path: string;
    }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id }),
    }),

  getGroupOrder: (code: string) =>
    apiFetch<{
      code: string;
      restaurant_id: string;
      restaurant_name: string;
      subtotal: number;
      items: {
        added_by: string;
        dish_id: string;
        dish_name: string;
        unit_price: number;
        quantity: number;
        veg_type: string;
      }[];
      menu: {
        id: string;
        name: string;
        veg_type: string;
        jain_friendly: boolean;
        spice_level: number;
        allergens: string[];
        price: number;
        rating: number;
      }[];
    }>(`/api/groups/${encodeURIComponent(code)}`),

  addGroupOrderItem: (code: string, payload: { added_by: string; dish_id: string; quantity?: number }) =>
    apiFetch<{ code: string; items: any[]; subtotal: number }>(
      `/api/groups/${encodeURIComponent(code)}/items`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  syncGroupOrder: (code: string) =>
    apiFetch<{ cart: CartSummary; skipped: { dish_name: string; reason: string }[] }>(
      `/api/groups/${encodeURIComponent(code)}/sync`,
      { method: 'POST' }
    ),

  getFoodTwin: () => apiFetch<any>('/api/profile/food-twin'),

  refreshFoodTwin: () => apiFetch<any>('/api/profile/food-twin/refresh', { method: 'POST' }),

  runWhatIf: (payload: {
    scenario_type: string;
    query?: string;
    cuisine?: string;
    new_budget?: number;
    max_spice?: number;
    group_size?: number;
    priority?: string;
  }) =>
    apiFetch<any>('/api/what-if/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMissions: () => apiFetch<any>('/api/missions'),

  claimMission: (id: string) =>
    apiFetch<any>(`/api/missions/${encodeURIComponent(id)}/claim`, { method: 'POST' }),
};

export interface StreamHandlers {
  onToolStart: (item: { id: string; tool: string; args: Record<string, unknown> }) => void;
  onToolResult: (item: ToolTraceItem) => void;
  onToken: (text: string) => void;
  onCart: (cart: CartSummary) => void;
  onOrder: (order: Order) => void;
  onDone: (result: {
    reply: string;
    tool_trace: ToolTraceItem[];
    cart: CartSummary;
    placed_order: Order | null;
  }) => void;
  onError: (message: string) => void;
}

export async function streamChat(
  message: string,
  handlers: StreamHandlers,
  sessionId?: string | null
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, stream: true, session_id: sessionId || undefined }),
  });

  if (!res.ok || !res.body) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Chat failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const data = JSON.parse(dataStr);
      if (eventName === 'tool_start') handlers.onToolStart(data);
      else if (eventName === 'tool_result') handlers.onToolResult(data);
      else if (eventName === 'token') handlers.onToken(data.text || '');
      else if (eventName === 'cart') handlers.onCart(data);
      else if (eventName === 'order') handlers.onOrder(data);
      else if (eventName === 'done') handlers.onDone(data);
      else if (eventName === 'error') handlers.onError(data.error || 'Stream error');
    }
  }
}
