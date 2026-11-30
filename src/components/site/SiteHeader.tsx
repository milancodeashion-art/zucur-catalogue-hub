import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Menu, Phone, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { settingsQuery } from "@/lib/catalog";

const NAV = [
  { to: "/", label: "Home" },
  { to: "/categories", label: "Categories" },
  { to: "/products", label: "Products" },
  { to: "/bulk-order-inquiry", label: "Bulk Order Inquiry" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const navigate = useNavigate();
  const { data: settings } = useQuery(settingsQuery);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setOpen(false);
    void navigate({ to: "/products", search: term.trim() ? { q: term.trim() } : {} });
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card/95 backdrop-blur">
      <div className="hidden bg-navy text-navy-foreground md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-1.5 text-xs">
          <p className="text-navy-foreground/80">
            Wholesale only · Minimum order quantities apply · GST invoicing
          </p>
          <div className="flex items-center gap-4">
            {settings?.phone ? (
              <a href={`tel:${settings.phone}`} className="flex items-center gap-1.5 hover:text-gold">
                <Phone className="size-3" />
                {settings.phone}
              </a>
            ) : null}
            {settings?.business_hours ? (
              <span className="text-navy-foreground/70">{settings.business_hours}</span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <img
            src="/favicon.ico"
            alt="ZUCUR MART logo"
            className="h-12 w-auto object-contain"
          />
          <span className="leading-none">
            <span className="block font-display text-lg font-extrabold tracking-tight text-navy">
              ZUCUR MART
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              B2B Wholesale
            </span>
          </span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.to === "/" }}
              activeProps={{ className: "bg-secondary text-primary" }}
              className="rounded-md px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-secondary hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <form onSubmit={submitSearch} className="ml-auto hidden w-56 xl:block">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search products or SKU"
              className="h-9 pl-8"
              aria-label="Search products"
            />
          </div>
        </form>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="right"
            className="flex w-[85vw] max-w-xs flex-col gap-0 bg-card p-0"
          >
            <SheetHeader className="border-b border-border px-4 py-3.5 text-left">
              <div className="flex items-center gap-2.5 pr-6">
                <img
                  src="/favicon.ico"
                  alt="ZUCUR MART logo"
                  className="h-9 w-auto object-contain"
                />
                <div className="min-w-0 leading-none">
                  <SheetTitle className="font-display text-base font-extrabold tracking-tight text-navy">
                    ZUCUR MART
                  </SheetTitle>
                  <SheetDescription className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em]">
                    B2B Wholesale
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <div className="border-b border-border px-4 py-3">
              <form onSubmit={submitSearch}>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    placeholder="Search products or SKU"
                    className="h-10 pl-9 text-base sm:text-sm"
                    aria-label="Search products"
                  />
                </div>
              </form>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-3 py-3">
              <div className="grid gap-1">
                {NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    activeOptions={{ exact: item.to === "/" }}
                    activeProps={{ className: "bg-secondary text-primary font-semibold" }}
                    className="flex min-h-[44px] items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/85 transition-colors hover:bg-secondary hover:text-primary active:bg-secondary"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="size-4 text-muted-foreground/60" />
                  </Link>
                ))}
              </div>
            </nav>

            <div className="border-t border-border bg-muted/40 px-4 py-3.5 text-xs text-muted-foreground">
              {settings?.phone ? (
                <a
                  href={`tel:${settings.phone}`}
                  className="flex min-h-[40px] items-center gap-2 font-medium text-navy hover:text-primary"
                >
                  <Phone className="size-3.5 shrink-0 text-primary" />
                  <span>{settings.phone}</span>
                </a>
              ) : null}
              {settings?.business_hours ? (
                <p className="mt-1 text-[11px] text-muted-foreground">{settings.business_hours}</p>
              ) : null}
              <p className="mt-2 text-[11px] text-muted-foreground/80">
                Wholesale only · GST invoicing
              </p>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
