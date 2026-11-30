import { createFileRoute, useCanGoBack, useRouter } from "@tanstack/react-router";

import { ProductDetailView } from "@/components/site/ProductDetailView";
import { SiteLayout } from "@/components/site/SiteLayout";
import { effectivePrice, productImage, productQuery } from "@/lib/catalog";
import { breadcrumbSchema, canonicalUrl, seoHead } from "@/lib/seo";
import { imageSrc } from "@/lib/upload";

export const Route = createFileRoute("/products/$slug")({
  staticData: { sitemap: true },
  loader: async ({ params, context }) => ({
    product: await context.queryClient.ensureQueryData(productQuery(params.slug)),
  }),
  head: ({ params, loaderData }) => {
    const path = `/products/${params.slug}`;
    const product = loaderData?.product ?? null;

    if (!product) {
      return seoHead({
        title: "Product not available | Zucur Mart",
        description: "This listing may have been removed from the wholesale catalogue.",
        path,
        noindex: true,
      });
    }

    const price = effectivePrice(product);
    const description =
      product.description ??
      `Buy ${product.name} (SKU: ${product.sku}) in bulk at wholesale rates from Zucur Mart, Surat. Minimum order quantity: ${product.moq} units.`;
    const primaryImage = imageSrc(productImage(product));
    const base = seoHead({
      title: `${product.name} | Zucur Mart Wholesale`,
      description,
      path,
      image: primaryImage,
      type: "product",
    });

    return {
      ...base,
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Product",
            name: product.name,
            sku: product.sku,
            description,
            ...(primaryImage ? { image: primaryImage } : {}),
            ...(product.category ? { category: product.category.name } : {}),
            brand: { "@type": "Brand", name: "Zucur Mart" },
            ...(price != null
              ? {
                  offers: {
                    "@type": "Offer",
                    priceCurrency: "INR",
                    price,
                    url: canonicalUrl(path),
                    availability:
                      product.stock_status === "available"
                        ? "https://schema.org/InStock"
                        : "https://schema.org/OutOfStock",
                    eligibleQuantity: {
                      "@type": "QuantitativeValue",
                      minValue: product.moq,
                      unitCode: "C62",
                    },
                  },
                }
              : {}),
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify(
            breadcrumbSchema([
              { name: "Home", path: "/" },
              { name: "Products", path: "/products" },
              ...(product.category
                ? [{ name: product.category.name, path: `/categories/${product.category.slug}` }]
                : []),
              { name: product.name, path },
            ]),
          ),
        },
      ],
    };
  },
  component: ProductDetailPage,
});

function ProductDetailPage() {
  const { slug } = Route.useParams();
  const router = useRouter();
  const canGoBack = useCanGoBack();

  function handleBack() {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/products" });
  }

  return (
    <SiteLayout>
      <ProductDetailView slug={slug} onBack={handleBack} />
    </SiteLayout>
  );
}
