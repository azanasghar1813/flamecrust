import { cartService } from '../services/cartService.js';
import { orderCreationService } from '../services/orderCreationService.js';
import { sendSuccess, sendError } from '../utils/responseHandler.js';
import { cashierSessionRepository } from '../repositories/cashierSessionRepository.js';

const resolveCartContext = (req, res) => {
  const userId = req.user?.userId || req.headers['x-user-id'];
  const branchId = req.headers['x-branch-id'] || 'DEFAULT_BRANCH';

  if (!userId) {
    sendError(res, 400, 'Authenticated user identity is required.');
    return null;
  }

  const sessionId = cashierSessionRepository.resolveOperationalShiftId(req.headers['x-cashier-session-id'], userId);
  const terminalId = String(req.headers['x-terminal-id'] || 'DEFAULT_DEVICE').trim();
  const cartKey = `${sessionId}::${userId}::${terminalId}`;
  return { sessionId, cartKey, userId, branchId };
};

export const cartController = {
  getCart: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const cart = cartService.getOrCreateCart(ctx.cartKey, ctx.userId, ctx.branchId, {
        order_type: req.query.order_type || 'DINE_IN'
      });
      sendSuccess(res, cart, 'Cart retrieved successfully.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  addItem: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.addItem(ctx.cartKey, ctx.userId, ctx.branchId, req.body);
      sendSuccess(res, updatedCart, 'Item added to cart.');
    } catch (error) {
      console.error("[CART ERROR]", error.message);
      sendError(res, 400, error.message);
    }
  },

  updateItemQuantity: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.updateItemQuantity(
        ctx.cartKey,
        req.params.cartItemId,
        Number(req.body.quantity),
        ctx.userId
      );
      sendSuccess(res, updatedCart, 'Cart item quantity updated.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  updateItemDetails: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.updateItemDetails(ctx.cartKey, req.params.cartItemId, req.body || {}, ctx.userId);
      sendSuccess(res, updatedCart, 'Cart item updated.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  duplicateItem: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.duplicateItem(ctx.cartKey, req.params.cartItemId, ctx.userId);
      sendSuccess(res, updatedCart, 'Cart item duplicated.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  removeItem: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.removeItem(ctx.cartKey, req.params.cartItemId, ctx.userId);
      sendSuccess(res, updatedCart, 'Cart item removed.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  setNotes: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.setNotes(ctx.cartKey, {
        notes: req.body.notes,
        kitchen_notes: req.body.kitchen_notes
      });
      sendSuccess(res, updatedCart, 'Cart notes updated.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  setMeta: (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;

    try {
      const updatedCart = cartService.setCartMeta(ctx.cartKey, {
        order_type: req.body.order_type,
        customer_id: req.body.customer_id,
        table_id: req.body.table_id,
        waiter_id: req.body.waiter_id,
        waiter_name_snapshot: req.body.waiter_name_snapshot,
        rider_id: req.body.rider_id,
        rider_name_snapshot: req.body.rider_name_snapshot,
        is_vip: req.body.is_vip
      });
      sendSuccess(res, updatedCart, 'Cart metadata updated.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  clearCart: (req, res) => {
    const userId = req.user?.userId || req.headers['x-user-id'];
    if (!userId) {
      return sendSuccess(res, { items: [] }, 'Cart cleared.');
    }
    const sessionId = cashierSessionRepository.resolveOperationalShiftId(req.headers['x-cashier-session-id'], userId);
    const terminalId = String(req.headers['x-terminal-id'] || 'DEFAULT_DEVICE').trim();
    const cartKey = `${sessionId}::${userId}::${terminalId}`;

    try {
      const clearedCart = cartService.clearCart(cartKey, userId);
      sendSuccess(res, clearedCart, 'Cart cleared.');
    } catch (error) {
      sendError(res, 400, error.message);
    }
  },

  checkout: async (req, res) => {
    const ctx = resolveCartContext(req, res);
    if (!ctx) return;
    const idempotencyKey = req.headers['idempotency-key'];
    if (!idempotencyKey) return sendError(res, 400, 'Idempotency-Key header is required.');

    try {
      const order = await orderCreationService.checkoutCart(
        ctx.sessionId,
        ctx.userId,
        { ...(req.body || {}), cartKey: ctx.cartKey },
        idempotencyKey
      );
      sendSuccess(res, order, `Order ${order.order_number} created successfully.`, 201);
    } catch (error) {
      sendError(res, 400, error.message);
    }
  }
};
