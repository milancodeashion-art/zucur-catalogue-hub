import { useEffect, useRef } from "react";
import { useCanGoBack, useMatch, useRouter, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { ProductDetailView } from "@/components/site/ProductDetailView";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { productsQuery } from "@/lib/catalog";

export function ProductPreviewOverlay() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const isDetailRoute = Boolean(useMatch({ from: "/products/$slug", shouldThrow: false }));
  const search = useSearch({ strict: false }) as { p?: unknown };
  const previewSlug =
    !isDetailRoute && typeof search.p === "string" && search.p.trim() ? search.p.trim() : null;

  const { data: products = [] } = useQuery(productsQuery);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!previewSlug) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [previewSlug]);

  useEffect(() => {
    if (!previewSlug) return;
    overlayRef.current?.scrollTo({ top: 0 });
  }, [previewSlug]);

  useEffect(() => {
    if (!previewSlug) return;
    const prevTitle = document.title;
    const match = products.find((item) => item.slug === previewSlug);
    if (match) {
      document.title = `${match.name} | Zucur Mart Wholesale`;
    }
    return () => {
      document.title = prevTitle;
    };
  }, [previewSlug, products]);

  if (!previewSlug) return null;

  function handleBack() {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({
      to: ".",
      search: (prev: Record<string, unknown>) => {
        const next = { ...prev };
        delete next["p"];
        return next;
      },
      resetScroll: false,
    } as never);
  }

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Product details"
      className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-background"
    >
      <SiteHeader />
      <main className="flex-1">
        <ProductDetailView slug={previewSlug} onBack={handleBack} />
      </main>
      <SiteFooter />
    </div>
  );
}
