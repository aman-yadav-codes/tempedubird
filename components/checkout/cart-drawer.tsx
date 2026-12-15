"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore, useCartStore } from "@/store";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { CartConflictDialog } from "@/components/checkout/cart-conflict-dialog";
import {
  UnifiedActionDialog,
  UnifiedActionItem,
} from "@/components/checkout/unified-action-dialog";
import { isPlatformAdminRestrictedUser, isUserStoreOwner } from "@/lib/auth/store-ownership";

export function CartDrawer() {
  const {
    items,
    isOpen,
    setIsOpen,
    updateQuantity,
    removeItem,
    clearCart,
    getTotalCount,
    getTotalAmount,
  } = useCartStore();

  const { user } = useAuthStore();

  const ownStoreItemIds = new Set(
    items
      .filter((item) =>
        isUserStoreOwner(user, {
          institution_id: item.institution_id,
          institution_profile_id: item.institution_id,
          id: item.business_id,
          user_id: item.seller_user_id,
        })
      )
      .map((item) => item.id)
  );
  const hasOwnStoreItems = ownStoreItemIds.size > 0;
  const isPlatformAdmin = isPlatformAdminRestrictedUser(user);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const totalCount = getTotalCount();
  const totalAmount = getTotalAmount();

  const handleProceedToCheckout = () => {
    if (items.length === 0) {
      toast.error("Your cart is empty.");
      return;
    }
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (isPlatformAdmin) {
      toast.error("Platform Admin Restriction: Platform Admin accounts cannot place orders or bookings.");
      return;
    }
    if (hasOwnStoreItems) {
      toast.error("You cannot order items from your own store. Please remove your store items to proceed.");
      return;
    }
    setIsOpen(false);
    setCheckoutOpen(true);
  };

  const cartCheckoutItem: UnifiedActionItem | null =
    items.length > 0
      ? {
          id: items[0].id,
          name:
            items.length === 1
              ? items[0].name
              : `${items[0].name} (+${items.length - 1} more)`,
          verticalType:
            items[0].vertical_type === "professional"
              ? "service"
              : items[0].vertical_type || (items[0].item_type === "service" ? "service" : "product"),
          price: totalAmount,
          providerName: items[0].business_name || items[0].brand || "Merchant Store",
          businessId: items[0].business_id || null,
          institutionId: items[0].institution_id || null,
          professionalId: items[0].professional_id || null,
          sellerUserId: items[0].seller_user_id ? Number(items[0].seller_user_id) : null,
          cartItems: items.map((i) => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            price: Number(i.price) || 0,
            business_id: i.business_id || null,
            institution_id: i.institution_id || null,
          })),
        }
      : null;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-lg p-0 flex flex-col max-h-[90dvh] overflow-hidden rounded-2xl gap-0 border">
          {/* HEADER */}
          <div className="shrink-0 bg-gradient-to-r from-sky-600 to-indigo-700 text-white p-4 sm:p-5 pr-11">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-white/20 flex items-center justify-center text-white">
                  <ShoppingCart className="size-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Shopping Cart ({totalCount})
                  </h3>
                  <p className="text-[11px] text-white/80">
                    Review selected items before checkout
                  </p>
                </div>
              </div>

              {items.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={clearCart}
                  className="text-white/80 hover:text-white hover:bg-white/10 text-xs h-7 px-2"
                >
                  Clear All
                </Button>
              )}
            </div>
          </div>

          {/* CART ITEMS BODY */}
          <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-12 text-center space-y-4">
                <div className="size-16 rounded-2xl bg-muted mx-auto flex items-center justify-center text-muted-foreground">
                  <ShoppingBag className="size-8 opacity-40" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-foreground">Your Cart is Empty</h4>
                  <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                    Explore our catalog and click &quot;Add to Cart&quot; to add products.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => setIsOpen(false)}
                  className="text-xs font-bold"
                >
                  Start Shopping
                </Button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {isPlatformAdmin && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 flex items-start gap-2.5 text-xs">
                    <span className="font-bold shrink-0">Platform Admin Restriction:</span>
                    <span>
                      Platform Admin accounts cannot place orders or make bookings.
                    </span>
                  </div>
                )}

                {hasOwnStoreItems && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 flex items-start gap-2.5 text-xs">
                    <span className="font-bold shrink-0">Owner Restriction:</span>
                    <span>
                      Your cart contains items from your own store. Store owners cannot place orders on their own storefront.
                    </span>
                  </div>
                )}

                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border bg-card hover:bg-muted/30 transition-colors flex items-center gap-3"
                  >
                    <div className="relative size-16 rounded-lg bg-muted shrink-0 overflow-hidden border">
                      <Image
                        src={
                          item.image_url ||
                          "https://images.unsplash.com/photo-1581244277943-fe4a9c777189?w=300&auto=format&fit=crop&q=60"
                        }
                        alt={item.name}
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-foreground truncate">
                            {item.name}
                          </h4>
                          {ownStoreItemIds.has(item.id) && (
                            <Badge variant="outline" className="mt-1 text-[9px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30">
                              Your Store Item (Self-order restricted)
                            </Badge>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="text-muted-foreground hover:text-rose-600 transition-colors p-1"
                          title="Remove item"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>

                      {item.brand && (
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.brand}
                        </p>
                      )}

                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-baseline gap-1">
                          <span className="text-xs font-black text-foreground">
                            ₹{item.price}
                          </span>
                          {item.unit && (
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              / {item.unit}
                            </span>
                          )}
                          {item.regular_price && Number(item.regular_price) > Number(item.price) && (
                            <span className="text-[10px] text-muted-foreground line-through">
                              ₹{item.regular_price}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center border rounded-lg overflow-hidden bg-background shadow-2xs">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="size-6 flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <Minus className="size-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="size-6 flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <Plus className="size-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="mt-4 p-3.5 rounded-xl bg-muted/40 border space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Total Items</span>
                    <span className="font-semibold text-foreground">{totalCount} items</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Fulfillment</span>
                    <span className="font-semibold text-foreground">Pickup / Delivery</span>
                  </div>
                  <div className="pt-2 border-t flex items-center justify-between text-sm font-bold text-foreground">
                    <span>Total Amount</span>
                    <span className="text-base font-black text-sky-600">₹{totalAmount}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div className="shrink-0 p-4 border-t bg-muted/10 flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] text-muted-foreground block">Subtotal</span>
                <span className="text-base font-black text-sky-600">₹{totalAmount}</span>
              </div>
              <Button
                onClick={handleProceedToCheckout}
                disabled={hasOwnStoreItems || isPlatformAdmin}
                className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs h-9 px-4 gap-1.5 cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Proceed to Checkout ({totalCount}) <ArrowRight className="size-3.5" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Unified Checkout Modal for Cart Items */}
      <UnifiedActionDialog
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        item={cartCheckoutItem}
        onSuccess={() => {
          clearCart();
        }}
      />

      <AuthModalDialog
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        defaultTab="signin"
      />

      <CartConflictDialog />
    </>
  );
}
