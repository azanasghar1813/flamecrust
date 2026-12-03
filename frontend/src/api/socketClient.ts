import { io, Socket } from 'socket.io-client';
import { useOrderStore, mapHistoryDetailToOrder } from '../store/orderStore';
import { configApi } from './configApi';
import { apiClient } from './client';
import { toast } from '../store/toastStore';

let socket: Socket | null = null;

export const initSocket = async () => {
  if (socket) return;
  
  try {
    const res = await configApi.getAllConfig() as any;
    const config = res?.data || res || {};
    const sync = config?.application?.sync || {};
    
    const mode = sync.device_role || localStorage.getItem('app_mode') || 'TERMINAL';
    
    // Connect to Hub:
    // - In Vite dev mode (:5173), target the backend port directly.
    // - If a local Terminal app (localhost) has a LAN hub_ip configured over HTTP, target that Hub.
    // - In all browser / LAN / HTTPS tunnel / Electron-served contexts, use same-origin (window.location.origin)
    //   so protocol (http/https) and port match the active server without Mixed-Content or wrong-port failures.
    let hubUrl = window.location.origin;
    if (typeof window !== 'undefined' && window.location.port === '5173') {
      hubUrl = `http://${window.location.hostname}:${sync.hub_port || 5000}`;
    } else if (
      mode === 'TERMINAL' &&
      sync.hub_ip &&
      typeof window !== 'undefined' &&
      window.location.protocol !== 'https:' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      hubUrl = `http://${sync.hub_ip}:${sync.hub_port || 5000}`;
    }
    
    socket = io(hubUrl, {
      auth: {
        token: 'DUBAI_FOOD_POS_LAN_SECRET_V1'
      },
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    
    socket.on('connect', () => {
      console.log('[Socket] Connected to Hub real-time feed:', hubUrl);
    });
    
    socket.on('disconnect', () => {
      console.log('[Socket] Disconnected from Hub real-time feed');
    });
    
    socket.on('order:upserted', (orderPayload) => {
      if (!orderPayload) return;
      console.log('[Socket] Order Upserted:', orderPayload.order_number);
      try {
        // Hydrate backend payload into frontend Order object
        // orderPayload is already populated with items, timeline, etc from orderUpsertService / orderService
        const frontendOrder = mapHistoryDetailToOrder(orderPayload, orderPayload);
        useOrderStore.getState().upsertOrder(frontendOrder);
      } catch (err) {
        console.error('[Socket] Failed to process incoming order push', err);
      }
    });

    socket.on('order:deleted', (orderId: string) => {
      if (!orderId) return;
      console.log('[Socket] Order Deleted:', orderId);
      useOrderStore.setState(s => ({ orders: s.orders.filter(o => o.id !== orderId) }));
    });

    socket.on('catalog:updated', async () => {
      if (mode === 'TERMINAL') {
        console.log('[Socket] Catalog updated on Hub. Refreshing menu...');
        try {
          const res: any = await apiClient.post('/internal/lan-catalog/pull');
          const ok = !!(res?.success ?? res?.data?.success);
          if (ok) {
            toast.success('Menu updated from Hub.');
            window.dispatchEvent(new Event('catalog-sync-complete'));
          } else {
            window.dispatchEvent(new Event('catalog-sync-complete'));
          }
        } catch (err: any) {
          // If internal pull endpoint is not present (e.g. direct Hub browser/tablet client),
          // still trigger UI catalog reload so POS fetches the latest menu.
          if (err?.response?.status === 404) {
            window.dispatchEvent(new Event('catalog-sync-complete'));
            toast.success('Menu updated from Hub.');
          } else {
            console.error('[Socket] Catalog pull failed', err);
            toast.error('Failed to sync menu from Hub.');
          }
        }
      }
    });

    socket.on('order:lock', ({ orderId, isLocked, lockedBy }: any) => {
      if (!orderId) return;
      if (isLocked) {
        useOrderStore.getState().lockOrder(orderId, lockedBy);
      } else {
        useOrderStore.getState().unlockOrder(orderId);
      }
    });

  } catch (err) {
    console.error('[Socket] Failed to initialize socket connection:', err);
  }
};

export const getSocket = () => socket;
