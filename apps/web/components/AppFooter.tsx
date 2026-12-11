"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FooterLinkItem {
  label: string;
  href: string;
}

export interface FooterColumn {
  id: string;
  title: string;
  links: FooterLinkItem[];
}

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    id: "governance",
    title: "GOVERNANCE",
    links: [
      { label: "Privacy Charter", href: "/governance/privacy-charter" },
      { label: "Terms of Educational Use", href: "/governance/terms" },
      { label: "Zero-Sale Pledge", href: "/governance/zero-sale-pledge" },
    ],
  },
  {
    id: "data-lineage",
    title: "DATA LINEAGE",
    links: [
      { label: "Kaggle Genomic Hub", href: "/data-lineage?source=kaggle" },
      { label: "NCBI ClinVar Citations", href: "/data-lineage?source=clinvar" },
      { label: "Orphanet Database", href: "/data-lineage?source=orphanet" },
    ],
  },
  {
    id: "clinical-support",
    title: "CLINICAL SUPPORT",
    links: [
      { label: "Genetic Counseling", href: "/clinical-support/find-counselor" },
      { label: "Doctor Discussion Prep", href: "/clinical-support/discussion-prep" },
      { label: "Scientific FAQ", href: "/clinical-support/scientific-faq" },
    ],
  },
  {
    id: "academy-credentials",
    title: "ACADEMY & CREDENTIALS",
    links: [
      { label: "Academy Hub", href: "/academy" },
      { label: "Virtual Genetics Labs", href: "/academy/labs" },
      { label: "My Certificates & Progress", href: "/academy/my-courses" },
      { label: "Public Certificate Registry", href: "/verify-certificate" },
    ],
  },
];

interface InstitutionalFooterProps {
  className?: string;
  containerClassName?: string;
  showDocLibraryLink?: boolean;
  tagline?: string;
}

/**
 * Shared institutional multi-column footer rendered on the landing page,
 * public documentary library, and workspace/academy screens.
 */
export function InstitutionalFooter({
  className,
  containerClassName,
  showDocLibraryLink = true,
  tagline = "Clinical-grade genetics literacy",
}: InstitutionalFooterProps) {
  return (
    <footer
      className={cn(
        "relative z-10 border-t border-border bg-white/95 dark:bg-[#111f26]/95 backdrop-blur-md text-muted-foreground text-xs",
        className
      )}
    >
      <div className={cn("max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12", containerClassName)}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8">
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.id} className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-foreground text-[11px]">
                {column.title}
              </p>
              <ul className="space-y-2 text-xs">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="hover:text-teal-700 dark:hover:text-teal-300 transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="space-y-3 col-span-2 sm:col-span-1">
            <p className="font-bold uppercase tracking-wider text-red-600 dark:text-red-400 text-[11px] flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" /> EMERGENCY CARE
            </p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              In case of acute symptoms or sudden clinical crisis, do not consult this portal. Contact local emergency services (e.g. 911 or local healthcare dispatcher) immediately.
            </p>
          </div>
        </div>

        <div className="pt-8 mt-8 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px]">
          <div className="flex flex-wrap items-center gap-3">
            <p>
              <strong className="text-foreground">GeneWise</strong> • {tagline}
            </p>
            {showDocLibraryLink && (
              <>
                <span className="text-border">•</span>
                <Link
                  href="/documentation"
                  className="font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1"
                >
                  <span>Open Public Documentary Library</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </>
            )}
          </div>
          <p>© 2025 GeneWise. HIPAA &amp; GDPR Aligned</p>
        </div>
      </div>
    </footer>
  );
}

const PUBLIC_FOOTER_PREFIXES = [
  "/documentation",
  "/governance",
  "/data-lineage",
  "/clinical-support",
];

const HIDDEN_FOOTER_ROUTES = [
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/assistant",
];

/**
 * Global workspace & academy footer mounted in RootLayout.
 * Hides on routes that render their own footer (landing & PublicDocShell)
 * and on full-viewport auth/chat screens.
 */
export default function AppFooter() {
  const pathname = usePathname() || "/";

  if (
    HIDDEN_FOOTER_ROUTES.includes(pathname) ||
    PUBLIC_FOOTER_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  ) {
    return null;
  }

  return (
    <InstitutionalFooter
      className="mt-auto md:pl-[var(--app-sidebar-width,0px)] transition-[padding] duration-300 ease-in-out print:hidden"
    />
  );
}
