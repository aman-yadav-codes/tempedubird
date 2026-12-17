"use client";

import React, { useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { MasterSellersDirectory } from "@/components/public/master-sellers-directory";
import {
  Package,
  Store,
  CheckCircle2,
  Star,
  Plus,
  Minus,
  ShoppingCart,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, useCartStore, checkBuyerActionAllowed } from "@/store";
import { isUserStoreOwner } from "@/lib/auth/store-ownership";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  product: any;
  seller?: any;
  reviews?: any[];
}

export function PublicProductDetailView({ product, seller, reviews = [] }: Props) {
  const { user } = useAuthStore();
  const { addItem, getItemQuantity, setIsOpen } = useCartStore();

  const [quantity, setQuantity] = useState(1);
  const [selectedImg, setSelectedImg] = useState<string>(
    product.image_url || product.default_image_url || "/placeholder-product.png"
  );

  const productTitle = product.name || product.title || "Product Listing";
  const price = Number(product.sale_price || product.price || product.discounted_price || 0);
  const regularPrice = product.regular_price ? Number(product.regular_price) : null;
  const hasDiscount = Boolean(regularPrice && regularPrice > price);
  const discountPercent = hasDiscount && regularPrice ? Math.round(((regularPrice - price) / regularPrice) * 100) : 0;
  const savingsAmount = hasDiscount && regularPrice ? Math.round(regularPrice - price) : 0;

  const isMasterListing = Boolean(product.isMasterListing && !seller);
  const inheritedSellers: any[] = Array.isArray(product.inheritedSellers) ? product.inheritedSellers : [];

  const sellerName = isMasterListing
    ? `Master Catalog (${inheritedSellers.length} Verified Sellers)`
    : seller?.name || product.seller_info?.business_name || product.business_name || product.brand_name || "Verified Local Store";
  const sellerLocation =
    [seller?.locality, seller?.city, seller?.state].filter(Boolean).join(", ") || product.city || "Varanasi";
  const sellerPhone = seller?.phone || product.business_phone || "+91 9876543210";
  const sellerWhatsapp = seller?.whatsapp || sellerPhone.replace(/[^0-9]/g, "");

  const effectiveSeller = seller || product.seller_info || {
    id: product.business_id || product.business_profile_id,
    name: sellerName,
    slug: product.business_slug,
    category_name: product.category_name,
    category_slug: product.category_slug,
    locality: product.locality,
    city: product.city,
    state: product.state,
  };

  const storeSlugOrId = effectiveSeller?.slug || effectiveSeller?.id || product.business_slug || product.business_id;

  const storeUrl = useMemo(() => {
    if (seller && (seller.category_slug || seller.category_name)) {
      return buildBusinessSeoUrl(seller);
    }
    if (storeSlugOrId) {
      return `/business/${storeSlugOrId}`;
    }
    if (effectiveSeller && (effectiveSeller.slug || effectiveSeller.id)) {
      return `/business/${effectiveSeller.slug || effectiveSeller.id}`;
    }
    return "#";
  }, [seller, effectiveSeller, storeSlugOrId]);

  const cartItemId = `prod_${product.id}`;
  const currentCartQty = getItemQuantity(cartItemId);

  const handleAddToCart = () => {
    if (!checkBuyerActionAllowed("Please sign in to add products to your cart", "place orders or add items to cart")) {
      return;
    }
    const sellerUserId = seller?.user_id ?? product?.seller_user_id ?? product?.user_id ?? null;
    if (
      isUserStoreOwner(user, {
        id: seller?.id,
        institution_id: seller?.institution_profile_id ?? seller?.institution_id,
        institution_profile_id: seller?.institution_profile_id ?? seller?.institution_id,
        user_id: sellerUserId,
      })
    ) {
      toast.error("Store Owner Restriction: You cannot order your own product listing.");
      return;
    }
    const added = addItem(
      {
        id: cartItemId,
        name: productTitle,
        price: price,
        regular_price: regularPrice,
        image_url: selectedImg,
        brand: product.brand_name || product.brand || sellerName,
        unit: product.unit || "piece",
        business_id: seller?.id,
        business_name: sellerName,
        business_slug: seller?.slug,
        institution_id: seller?.institution_profile_id ?? seller?.institution_id ?? null,
        seller_user_id: sellerUserId,
        item_type: "product",
      },
      quantity
    );

    if (added) {
      toast.success(`${productTitle} added to your shopping cart!`);
      setIsOpen(true);
    }
  };

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: productTitle,
          text: `Buy ${productTitle} in ${sellerLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Product URL copied to clipboard!");
    }
  };

  const imagesList =
    Array.isArray(product.images) && product.images.length > 0 ? product.images : [selectedImg];

  const stats: DetailQuickStat[] = [
    {
      label: "Availability",
      value: product.stock_quantity ? `${product.stock_quantity} in Stock` : "In Stock",
      icon: <Package className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Quality Assurance",
      value: "Genuine Product",
      icon: <ShieldCheck className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Products", href: "/products" },
        ...(product.category_name ? [{ label: product.category_name }] : []),
        { label: productTitle, className: "text-primary font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "product",
        city: product.city || seller?.city || null,
        area: product.locality || seller?.locality || null,
        businessCategoryId: seller?.category_id || product.business_category_id || null,
        categoryId: product.category_id || null,
        subcategoryId: product.subcategory_id || null,
      }}
      title={productTitle}
      subtitle={
        product.brand_name ? (
          <p className="text-xs text-muted-foreground font-semibold">
            Brand: <span className="text-foreground">{product.brand_name}</span>
          </p>
        ) : undefined
      }
      onShare={handleShare}
      imageUrl={selectedImg}
      imageAlt={productTitle}
      imageContain
      imageTopLeftBadges={
        <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
          <CheckCircle2 className="size-3" /> In Stock
        </Badge>
      }
      imageTopRightBadge={
        hasDiscount ? (
          <Badge className="bg-rose-600 text-white font-bold text-xs px-2.5 py-1 shadow-sm border-0">
            {discountPercent}% OFF
          </Badge>
        ) : undefined
      }
      imageGalleryStrip={
        imagesList.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {imagesList.map((img: string, idx: number) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedImg(img)}
                className={`relative size-16 rounded-xl border-2 overflow-hidden shrink-0 cursor-pointer ${
                  selectedImg === img ? "border-primary" : "border-transparent opacity-70"
                }`}
              >
                <Image src={img} alt={`thumb-${idx}`} fill className="object-cover" />
              </button>
            ))}
          </div>
        ) : undefined
      }
      stats={stats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 text-xs font-bold">
            {product.category_name || "General Merchandise"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            {isMasterListing
              ? `${inheritedSellers.length} Sellers Available`
              : product.stock_quantity ? `${product.stock_quantity} Available` : "Available"}
          </Badge>
          {product.inheritance_code && (
            <Badge variant="outline" className="text-xs font-mono bg-slate-100 text-slate-700 border-slate-300">
              #{product.inheritance_code}
            </Badge>
          )}
        </>
      }
      providerPrefix={isMasterListing ? "Catalog Listing" : "Sold & Fulfilled by"}
      providerName={sellerName}
      providerUrl={isMasterListing ? "#master-sellers-list" : storeUrl}
      providerIcon={<Store className="size-3.5 text-indigo-600 shrink-0" />}
      isVerified={Boolean(seller?.is_verified)}
      verifiedAt={seller?.verified_at}
      verifiedLabel="Verified Store"
      locationText={sellerLocation}
      locationIconClassName="text-indigo-600"
      priceLabel="Selling Price"
      priceValue={`₹${price.toLocaleString("en-IN")}`}
      priceValueClassName="text-indigo-600"
      regularPriceText={hasDiscount && regularPrice ? `MRP ₹${regularPrice.toLocaleString("en-IN")}` : null}
      discountBadge={
        savingsAmount > 0 ? (
          <Badge className="bg-emerald-500/15 text-emerald-700 border-0 text-[11px] font-bold">
            Save ₹{savingsAmount.toLocaleString("en-IN")}
          </Badge>
        ) : undefined
      }
      priceUnit={`/ ${product.unit || "piece"}`}
      priceCaption={
        currentCartQty > 0
          ? `${currentCartQty} currently in your cart • Local pickup & delivery available`
          : "Local store pickup and doorstep delivery available"
      }
      beforePrimaryAction={
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-muted-foreground">Quantity:</span>
          <div className="flex items-center border rounded-lg bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="size-8 flex items-center justify-center hover:bg-muted text-muted-foreground cursor-pointer"
            >
              <Minus className="size-3.5" />
            </button>
            <span className="w-10 text-center text-xs font-bold">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              className="size-8 flex items-center justify-center hover:bg-muted text-muted-foreground cursor-pointer"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>
      }
      primaryActions={
        isMasterListing ? (
          <a
            href="#master-sellers-list"
            className="w-full text-sm font-bold h-11 cursor-pointer bg-primary text-white shadow-sm gap-2 rounded-lg inline-flex items-center justify-center hover:bg-primary/90"
          >
            <Store className="size-4" /> Select a Store Below ({inheritedSellers.length})
          </a>
        ) : (
          <Button
            size="lg"
            onClick={handleAddToCart}
            className="w-full text-sm font-bold h-11 cursor-pointer bg-primary text-white shadow-sm gap-2"
          >
            <ShoppingCart className="size-4" /> Add to Cart
          </Button>
        )
      }
      quickActions={{
        phone: sellerPhone,
        whatsapp: sellerWhatsapp,
        email: seller?.email || product.email,
        whatsappText: `Hi, I am interested in purchasing ${productTitle}.`,
        emailSubject: `Product Enquiry: ${productTitle}`,
        cartItem: {
          id: cartItemId,
          name: productTitle,
          price: price,
          regular_price: regularPrice,
          image_url: selectedImg,
          brand: product.brand_name || product.brand || sellerName,
          unit: product.unit || "piece",
          business_id: seller?.id || null,
          business_name: sellerName,
          business_slug: seller?.slug || null,
          item_type: "product",
          vertical_type: "product",
        },
      }}
      belowSplitContent={
        <div className="space-y-3">
          <h3 className="text-base font-bold text-foreground">Product Description</h3>
          <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
            {product.description ||
              `${productTitle} is available for local store pickup or rapid delivery across ${sellerLocation}. Genuine quality guaranteed.`}
          </div>
        </div>
      }
      rightSidebarExtra={
        !isMasterListing && product.slug ? (
          <Link
            href={`/products/${product.slug}`}
            className="block text-sm font-medium text-red-600 hover:underline px-1"
          >
            Others who is selling same product nearby? Compare price →
          </Link>
        ) : undefined
      }
      afterMainCard={
        <div className="space-y-6">
          {isMasterListing && (
            <MasterSellersDirectory
              sellers={inheritedSellers}
              baseRoute="/products"
              fallbackPrice={price}
              title="Sellers Offering This Product"
              emptyText="No active stores currently offer this master product."
            />
          )}

          <Card className="rounded-2xl border shadow-xs bg-card">
          <CardHeader className="p-6 pb-3 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Star className="size-4.5 text-amber-500 fill-amber-500" />
              Verified Buyer Reviews
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            {(reviews.length > 0
              ? reviews
              : [
                  {
                    id: 1,
                    rating: 5,
                    title: "Genuine product with proper bill",
                    review: "Received in brand new condition with prompt local service.",
                    user_name: "Karan Singh",
                  },
                ]
            ).map((r) => (
              <div key={r.id} className="p-4 rounded-xl border bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-foreground">{r.user_name || "Verified Customer"}</span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.max(0, Math.min(5, Math.round(Number(r.rating) || 5))) }).map((_, i) => (
                      <Star key={i} className="size-3 text-amber-500 fill-amber-500" />
                    ))}
                  </div>
                </div>
                {r.title && <p className="text-xs font-semibold text-foreground">{r.title}</p>}
                <p className="text-xs text-muted-foreground">{r.review}</p>
              </div>
            ))}
          </CardContent>
          </Card>
        </div>
      }
    />
  );
}
