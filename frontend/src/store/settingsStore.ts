import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface SettingsState {
  restaurantName: string
  tagline: string
  deliveryTagline: string
  phoneNumber: string
  address: string
  trn: string
  
  taxRate: number
  serviceChargeRate: number
  deliveryChargeRate: number
  currencySymbol: string
  receiptFooter: string
  logoBase64: string | null
  uiZoom: number
  
  updateSettings: (settings: Partial<SettingsState>) => void
  fetchLogoBase64: () => Promise<void>
  setUiZoom: (zoom: number) => Promise<void>
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      restaurantName: "Flame Crust",
      tagline: "Let's Hangout...",
      deliveryTagline: "Free Home Delivery",
      phoneNumber: "0300-7614172, 0326-7611172",
      address: "Main Multan Road, Pull Thinghi, Opposite Saqib Mobile Shop, Near Punjab Pharmacy",
      trn: "",
      
      taxRate: 0,
      serviceChargeRate: 0,
      deliveryChargeRate: 0,
      currencySymbol: "Rs",
      receiptFooter: "Let's Hangout... | Free Home Delivery\nThank you for dining with us!",
      logoBase64: null,
      uiZoom: 1,
      
      updateSettings: (settings) => set((state) => ({ ...state, ...settings })),
      setUiZoom: async (zoom: number) => {
        const clamped = Math.round(Math.min(1.3, Math.max(0.65, Number(zoom) || 1)) * 100) / 100;
        if (window.electronAPI?.setZoomFactor) {
          const saved = await window.electronAPI.setZoomFactor(clamped);
          set({ uiZoom: saved });
        } else {
          document.documentElement.style.zoom = String(clamped);
          set({ uiZoom: clamped });
        }
      },
      fetchLogoBase64: async () => {
        const state = set;
        try {
          const response = await fetch(`${window.location.origin}/receipt_logo.png`);
          if (!response.ok) return;
          const blob = await response.blob();
          const reader = new FileReader();
          reader.onloadend = () => {
            if (reader.result && typeof reader.result === 'string') {
              set({ logoBase64: reader.result });
            }
          };
          reader.readAsDataURL(blob);
        } catch (e) {
          console.warn('Failed to load logo for printing', e);
        }
      }
    }),
    {
      name: 'settings-storage',
      version: 6,
      migrate: (persistedState: any, version: number) => {
        const next = { ...persistedState, taxRate: 0, serviceChargeRate: 0, currencySymbol: "Rs" }
        if (!version || version < 6) {
          next.restaurantName = "Flame Crust"
          next.tagline = "Let's Hangout..."
          next.deliveryTagline = "Free Home Delivery"
          next.address = "Main Multan Road, Pull Thinghi, Opposite Saqib Mobile Shop, Near Punjab Pharmacy"
          next.phoneNumber = "0300-7614172, 0326-7611172"
          next.receiptFooter = "Let's Hangout... | Free Home Delivery\nThank you for dining with us!"
          next.logoBase64 = null
          next.currencySymbol = "Rs"
          next.serviceChargeRate = 0
        }
        return next
      },
    }
  )
)
