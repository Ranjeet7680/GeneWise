import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AppSidebar, { NAV_GROUPS } from "@/components/AppSidebar";
import AppFooter, { InstitutionalFooter } from "@/components/AppFooter";
import { setMockPathname } from "../vitest.setup";

const FOOTER_MOVED_ITEMS = [
  { label: "Genetic Counseling", href: "/clinical-support/find-counselor" },
  { label: "Academy Hub", href: "/academy" },
  { label: "Virtual Genetics Labs", href: "/academy/labs" },
  { label: "My Certificates & Progress", href: "/academy/my-courses" },
  { label: "Public Certificate Registry", href: "/verify-certificate" },
  { label: "Doctor Discussion Prep", href: "/clinical-support/discussion-prep" },
];

describe("AppSidebar Navigation Deduplication & Active Matching", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("medipredict_sidebar_collapsed", "false");
    setMockPathname("/family-genetics");
  });

  it("contains zero duplicate routes, base paths, or duplicate labels in NAV_GROUPS", () => {
    const items = NAV_GROUPS.flatMap((group) => group.items);
    const hrefs = items.map((item) => item.href);
    const basePaths = items.map((item) => item.href.split("?")[0]);
    const labels = items.map((item) => item.label.toLowerCase());

    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(new Set(basePaths).size).toBe(basePaths.length);
    expect(new Set(labels).size).toBe(labels.length);

    expect(screen).toBeDefined();
    expect(basePaths.filter((path) => path === "/family-genetics")).toHaveLength(1);
    expect(hrefs).not.toContain("/notifications");
    expect(hrefs).not.toContain("/settings/profile");
  });

  it("removes the duplicate Clinical Decision Support footer card and shows single Family Genetics link", () => {
    render(<AppSidebar />);

    expect(screen.getByText("Family Genetics & Risk")).toBeInTheDocument();
    expect(screen.queryByText(/Clinical Decision Support/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pedigree Visualizer/i)).not.toBeInTheDocument();
    expect(screen.getByText(/API Mesh Active/i)).toBeInTheDocument();
  });

  it("highlights only the longest matching route on nested paths like /assistant/voice", () => {
    setMockPathname("/assistant/voice");
    render(<AppSidebar />);

    const voiceLink = screen.getByRole("link", { name: "Live Voice Assistant" });
    const assistantLink = screen.getByRole("link", { name: "AI Medical Assistant" });

    expect(voiceLink.className).toContain("font-bold");
    expect(assistantLink.className).not.toContain("font-bold");
  });

  it("focuses search with / key and matches group titles when filtering", () => {
    render(<AppSidebar />);

    fireEvent.keyDown(window, { key: "/" });
    const searchInput = document.getElementById("sidebar-search-input") as HTMLInputElement;
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: "Clinical Practice" } });
    expect(screen.getByText("Family Genetics & Risk")).toBeInTheDocument();
    expect(screen.queryByText("Academy Hub")).not.toBeInTheDocument();
  });

  it("excludes Genetic Counseling, Academy Hub, Virtual Genetics Labs, My Certificates & Progress, Public Certificate Registry, and Doctor Discussion Prep from sidebar navigation", () => {
    const items = NAV_GROUPS.flatMap((group) => group.items);
    const labels = items.map((item) => item.label);
    const hrefs = items.map((item) => item.href);

    render(<AppSidebar />);

    FOOTER_MOVED_ITEMS.forEach(({ label, href }) => {
      expect(labels).not.toContain(label);
      expect(hrefs).not.toContain(href);
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    });
  });

  it("renders all 6 moved links in InstitutionalFooter and AppFooter on workspace routes, and hides AppFooter on routes with dedicated footers", () => {
    setMockPathname("/dashboard");
    const { rerender } = render(<AppFooter />);

    FOOTER_MOVED_ITEMS.forEach(({ label, href }) => {
      const link = screen.getByRole("link", { name: label });
      expect(link).toHaveAttribute("href", href);
    });

    // Hides on landing, public doc routes, and full-viewport assistant chat
    ["/", "/documentation", "/clinical-support/find-counselor", "/assistant", "/login"].forEach(
      (route) => {
        setMockPathname(route);
        rerender(<AppFooter />);
        expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
      }
    );

    // Direct InstitutionalFooter also renders all 6 moved links
    render(<InstitutionalFooter />);
    FOOTER_MOVED_ITEMS.forEach(({ label, href }) => {
      const link = screen.getByRole("link", { name: label });
      expect(link).toHaveAttribute("href", href);
    });
  });
});
