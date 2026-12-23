import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getUserById } from '../auth.js';
import {
  addToCart,
  cancelOrder,
  getMenu,
  getOrder,
  placeOrder,
  previewOrder,
  searchRestaurants,
  viewCart,
} from '../services/commerce.js';

export function createTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  const getFreshUser = () => {
    const user = getUserById(userId);
    if (!user) {
      throw new Error('Authenticated user not found.');
    }
    return user;
  };

  const okResult = (data: unknown) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
  });

  const errResult = (err: unknown) => ({
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      },
    ],
  });

  server.tool(
    'search_restaurants',
    'Search restaurants and matching safe dishes in the user city. Automatically filters dishes by the user diet and allergen profile, and computes delivery ETA = prep_minutes + travel time.',
    {
      city: z.string().optional().describe('City name (defaults to user profile city)'),
      cuisine: z.string().optional().describe('Cuisine filter, e.g. South Indian, Biryani, Chinese'),
      query: z.string().optional().describe('Search keyword for restaurant or dish name'),
      min_rating: z.number().optional().describe('Minimum restaurant rating (e.g. 4.0)'),
      max_price: z.number().optional().describe('Maximum dish price in INR'),
      max_eta_minutes: z.number().optional().describe('Maximum delivery ETA in minutes'),
      veg_only: z.boolean().optional().describe('Only vegetarian dishes'),
      open_only: z.boolean().optional().describe('Only currently open restaurants'),
      min_spice: z.number().int().min(1).max(5).optional().describe('Minimum spice level (1-5)'),
      max_spice: z.number().int().min(1).max(5).optional().describe('Maximum spice level (1-5)'),
      limit: z.number().int().min(1).max(30).optional().describe('Max restaurants to return'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const result = searchRestaurants(user, { ...args, limit: args.limit ?? 5 });
        const compact = {
          total_found: result.total_found,
          restaurants: result.restaurants.map((r) => ({
            id: r.id,
            name: r.name,
            cuisine: r.cuisine,
            rating: r.rating,
            is_open: r.is_open,
            eta_minutes: r.eta_minutes,
            description: r.description,
            matching_dishes: (r.matching_dishes || []).slice(0, 3).map((d) => ({
              id: d.id,
              name: d.name,
              veg_type: d.veg_type,
              jain_friendly: d.jain_friendly,
              spice_level: d.spice_level,
              allergens: d.allergens,
              price: d.price,
              eta_minutes: d.eta_minutes,
              match_score: d.match_score,
              match_reasons: d.match_reasons,
            })),
          })),
        };
        return okResult(compact);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'get_menu',
    'Get the menu of a specific restaurant by ID (e.g. R001). By default returns only dishes safe for the user diet and allergen profile.',
    {
      restaurant_id: z.string().describe('Restaurant ID, e.g. R001'),
      max_price: z.number().optional().describe('Optional max price filter in INR'),
      min_spice: z.number().int().min(1).max(5).optional().describe('Optional min spice level (1-5)'),
      max_spice: z.number().int().min(1).max(5).optional().describe('Optional max spice level (1-5)'),
      include_unsafe: z
        .boolean()
        .optional()
        .describe('If true, include dishes that violate diet/allergens (marked with flags) for transparency'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const result = getMenu(user, args.restaurant_id, {
          include_unsafe: args.include_unsafe,
          max_price: args.max_price,
          min_spice: args.min_spice,
          max_spice: args.max_spice,
        });
        const compact = {
          restaurant: {
            id: result.restaurant.id,
            name: result.restaurant.name,
            cuisine: result.restaurant.cuisine,
            rating: result.restaurant.rating,
            is_open: result.restaurant.is_open,
            eta_minutes: result.restaurant.eta_minutes,
            description: result.restaurant.description,
          },
          dishes: result.dishes.slice(0, 15).map((d) => ({
            id: d.id,
            name: d.name,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            spice_level: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            eta_minutes: d.eta_minutes,
          })),
        };
        return okResult(compact);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'add_to_cart',
    'Add a dish to the user cart (or set quantity=0 to remove). Enforces diet, allergen, open-restaurant, and single-restaurant cart guardrails in code.',
    {
      dish_id: z.string().describe('Dish ID, e.g. D0001'),
      quantity: z.number().int().min(0).max(50).default(1).describe('Quantity to add (0 removes item)'),
      replace_cart: z
        .boolean()
        .optional()
        .describe('Set true ONLY if the user explicitly agreed to replace items from a different restaurant in their current cart'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const result = addToCart(user, args.dish_id, args.quantity, {
          replace_cart_on_new_restaurant: Boolean(args.replace_cart),
        });
        return okResult(result);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'view_cart',
    'View the current user cart, item totals, delivery fee, and estimated delivery ETA.',
    {},
    async () => {
      try {
        const user = getFreshUser();
        const cart = viewCart(user);
        return okResult(cart);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'preview_order',
    'Preview the current cart and generate a short-lived, single-use confirmation_id required by place_order. Flags orders above ₹2,000 for explicit re-confirmation.',
    {},
    async () => {
      try {
        const user = getFreshUser();
        const preview = previewOrder(user);
        return okResult(preview);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'place_order',
    'Place an order using a valid, unexpired confirmation_id from preview_order. Never succeeds without confirmation_id. Orders above ₹2,000 also require confirm_high_value: true.',
    {
      confirmation_id: z.string().describe('Confirmation ID returned by preview_order'),
      confirm_high_value: z
        .boolean()
        .optional()
        .describe('Required true when order total exceeds ₹2,000 after asking user again'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const order = placeOrder(user, args.confirmation_id, {
          confirm_high_value: args.confirm_high_value,
        });
        return okResult(order);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'track_order',
    'Track the live status of an order belonging to the authenticated user.',
    {
      order_id: z.string().describe('Order ID, e.g. ORD-1A2B3C4D'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const order = getOrder(user, args.order_id);
        return okResult(order);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    'cancel_order',
    'Cancel an active order belonging to the authenticated user (if not already delivered).',
    {
      order_id: z.string().describe('Order ID to cancel'),
    },
    async (args) => {
      try {
        const user = getFreshUser();
        const order = cancelOrder(user, args.order_id);
        return okResult(order);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
