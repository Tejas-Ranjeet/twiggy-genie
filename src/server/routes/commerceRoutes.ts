import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { analyzeUserPatterns } from '../services/userPatternAnalyzer.js';
import { getPersonalizedRecommendations } from '../services/recommender.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getOrder,
  getUserOrderMemory,
  listOrders,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartItemQuantity,
  viewCart,
} from '../services/commerce.js';

export const commerceRouter = Router();

commerceRouter.use(requireAuth);

commerceRouter.get('/restaurants', (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      veg_only: q.veg_only === 'true',
      open_only: q.open_only === 'true',
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

commerceRouter.get('/restaurants/:id/menu', (req: AuthenticatedRequest, res) => {
  try {
    const includeUnsafe = req.query.include_unsafe === 'true';
    const result = getMenu(req.user!, String(req.params.id), { include_unsafe: includeUnsafe });
    res.json(result);
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

commerceRouter.get('/profile/insights', (req: AuthenticatedRequest, res) => {
  res.json(analyzeUserPatterns(req.user!));
});

commerceRouter.get('/recommendations', (req: AuthenticatedRequest, res) => {
  const search = searchRestaurants(req.user!, { open_only: true, limit: 25 });
  const recommendations = getPersonalizedRecommendations(req.user!, search.restaurants, 8);
  res.json({ recommendations });
});

commerceRouter.get('/cart', (req: AuthenticatedRequest, res) => {
  res.json(viewCart(req.user!));
});

commerceRouter.post('/cart/items', (req: AuthenticatedRequest, res) => {
  try {
    const { dish_id, quantity, replace_cart } = req.body || {};
    if (!dish_id) {
      res.status(400).json({ error: 'dish_id is required' });
      return;
    }
    const result = addToCart(req.user!, String(dish_id), quantity ?? 1, {
      replace_cart_on_new_restaurant: Boolean(replace_cart),
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

commerceRouter.patch('/cart/items/:dishId', (req: AuthenticatedRequest, res) => {
  try {
    const qty = Number(req.body?.quantity);
    if (!Number.isInteger(qty) || qty < 0) {
      res.status(400).json({ error: 'quantity must be a non-negative integer' });
      return;
    }
    const cart = setCartItemQuantity(req.user!, String(req.params.dishId), qty);
    res.json(cart);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

commerceRouter.delete('/cart', (req: AuthenticatedRequest, res) => {
  res.json(clearCart(req.user!));
});

commerceRouter.post('/orders/preview', (req: AuthenticatedRequest, res) => {
  try {
    const preview = previewOrder(req.user!);
    res.json(preview);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

commerceRouter.post('/orders', (req: AuthenticatedRequest, res) => {
  try {
    const { confirmation_id, confirm_high_value } = req.body || {};
    const order = placeOrder(req.user!, confirmation_id, { confirm_high_value });
    res.status(201).json(order);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

commerceRouter.get('/orders', (req: AuthenticatedRequest, res) => {
  res.json({ orders: listOrders(req.user!), memory: getUserOrderMemory(req.user!) });
});

commerceRouter.get('/orders/:id', (req: AuthenticatedRequest, res) => {
  try {
    res.json(getOrder(req.user!, String(req.params.id)));
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

commerceRouter.get('/profile/insights', (req: AuthenticatedRequest, res) => {
  res.json(analyzeUserPatterns(req.user!));
});

commerceRouter.get('/recommendations', (req: AuthenticatedRequest, res) => {
  const search = searchRestaurants(req.user!, { open_only: true, limit: 25 });
  const recommendations = getPersonalizedRecommendations(req.user!, search.restaurants, 8);
  res.json({ recommendations });
});

commerceRouter.post('/orders/:id/cancel', (req: AuthenticatedRequest, res) => {
  try {
    res.json(cancelOrder(req.user!, String(req.params.id)));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// G3: Live order tracking SSE endpoint
commerceRouter.get('/orders/:id/stream', (req: AuthenticatedRequest, res) => {
  try {
    const order = getOrder(req.user!, String(req.params.id));
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent = (data: unknown) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent(order);

    const listener = (updatedOrder: unknown) => {
      sendEvent(updatedOrder);
    };
    const eventName = `order:${order.id}`;
    orderEvents.on(eventName, listener);

    req.on('close', () => {
      orderEvents.off(eventName, listener);
    });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

commerceRouter.get('/profile/insights', (req: AuthenticatedRequest, res) => {
  res.json(analyzeUserPatterns(req.user!));
});

commerceRouter.get('/recommendations', (req: AuthenticatedRequest, res) => {
  const search = searchRestaurants(req.user!, { open_only: true, limit: 25 });
  const recommendations = getPersonalizedRecommendations(req.user!, search.restaurants, 8);
  res.json({ recommendations });
});
