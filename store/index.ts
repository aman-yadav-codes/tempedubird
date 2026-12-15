// store/index.ts
// Central export — import any store from "@/store"
//
// Examples:
//   import { useAuthStore } from "@/store"
//   import { useUIStore }   from "@/store"

export { useAuthStore, checkAuthOrPrompt, checkBuyerActionAllowed } from "./slices/auth.store";
export { useUIStore } from "./slices/ui.store";
export { useCartStore, type CartItem } from "./slices/cart.store";
