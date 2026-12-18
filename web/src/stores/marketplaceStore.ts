import { create } from 'zustand';

export const MAX_COMPARE_PRODUCTS = 3;

interface MarketplaceState {
  compareIds: string[];
  compareLimitMessage: string | null;
  toggleCompareId: (productId: string) => void;
  removeCompareId: (productId: string) => void;
  clearCompare: () => void;
  clearCompareMessage: () => void;
}

export const useMarketplaceStore = create<MarketplaceState>((set, get) => ({
  compareIds: [],
  compareLimitMessage: null,

  toggleCompareId: (productId) => {
    const current = get().compareIds;
    if (current.includes(productId)) {
      set({
        compareIds: current.filter((id) => id !== productId),
        compareLimitMessage: null,
      });
      return;
    }

    if (current.length >= MAX_COMPARE_PRODUCTS) {
      set({
        compareLimitMessage: `You can compare a maximum of ${MAX_COMPARE_PRODUCTS} products at a time.`,
      });
      return;
    }

    set({
      compareIds: [...current, productId],
      compareLimitMessage: null,
    });
  },

  removeCompareId: (productId) =>
    set((state) => ({
      compareIds: state.compareIds.filter((id) => id !== productId),
      compareLimitMessage: null,
    })),

  clearCompare: () => set({ compareIds: [], compareLimitMessage: null }),
  clearCompareMessage: () => set({ compareLimitMessage: null }),
}));
