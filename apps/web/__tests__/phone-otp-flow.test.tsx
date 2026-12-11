import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AuthProvider } from "@/lib/auth";
import AuthPortal from "@/components/AuthPortal";
import WorkspaceTransitionLoader from "@/components/WorkspaceTransitionLoader";
import { mockPush, setMockPathname } from "../vitest.setup";

describe("Phone Authentication -> SMS OTP -> Animated Loading -> Dashboard Flow", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    setMockPathname("/login");
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Offline demo fallback")) as any;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders WorkspaceTransitionLoader stages smoothly for phone login and updates progress", async () => {
    render(
      <WorkspaceTransitionLoader
        isOpen={true}
        mode="phone"
        userName="Dr. Ranjeet Kumar"
        userRole="clinician"
        phone="+1 (555) 019-2834"
        workspaceName="GeneWise"
      />
    );

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText(/Preparing GeneWise/i)).toBeInTheDocument();
    expect(screen.getByText("Dr. Ranjeet Kumar")).toBeInTheDocument();
    expect(screen.getByText("+1 (555) 019-2834")).toBeInTheDocument();
    expect(screen.getByText("Carrier SMS & 6-Digit OTP Verified")).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("100%")).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it("completes manual OTP validation error shake then verifies OTP -> animated loading overlay -> redirects to /dashboard", async () => {
    render(
      <AuthProvider>
        <AuthPortal initialTab="login" />
      </AuthProvider>
    );

    // Confirm removed UI sections (Quick Role Switcher, 3-step stepper, Biometric button) are not rendered
    expect(screen.queryByText(/QUICK CLINICAL ROLE SWITCHER/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sign In with Biometric Passkey/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/1\. Phone/i)).not.toBeInTheDocument();

    // Update mobile number and customize dashboard greeting name
    const phoneInput = screen.getByPlaceholderText(/Enter mobile number/i) as HTMLInputElement;
    fireEvent.change(phoneInput, { target: { value: "(555) 019-8822" } });
    expect(phoneInput.value).toContain("8822");

    // Set custom dashboard greeting name
    const nameOverride = screen.getByPlaceholderText(/Leave blank for/i);
    fireEvent.change(nameOverride, { target: { value: "Ranjeet Test User" } });

    // Confirm no sample OTP / autofill checkbox exists
    expect(screen.queryByText(/Auto-fill SMS code/i)).not.toBeInTheDocument();

    // Send 6-Digit OTP
    fireEvent.click(screen.getByRole("button", { name: /Send 6-Digit OTP Code/i }));

    await waitFor(() => {
      expect(screen.getByText("Enter 6-Digit Verification Code")).toBeInTheDocument();
      expect(screen.getByText(/WhatsApp OTP Sent/i)).toBeInTheDocument();
    });

    // Ensure no Auto-Fill button or preview OTP is exposed
    expect(screen.queryByRole("button", { name: /Auto-Fill/i })).not.toBeInTheDocument();

    // Type an incorrect 6-digit code ("000000") and verify shake / mismatch feedback
    for (let i = 1; i <= 6; i++) {
      const box = screen.getByLabelText(`OTP digit ${i}`);
      fireEvent.change(box, { target: { value: "0" } });
    }

    await waitFor(() => {
      expect(screen.getByText(/Verification code mismatch/i)).toBeInTheDocument();
    });

    // Type a manually entered valid 6-digit OTP -> triggers WorkspaceTransitionLoader -> redirects to /dashboard
    const manualDigits = ["4", "8", "2", "9", "1", "3"];
    for (let i = 1; i <= 6; i++) {
      const box = screen.getByLabelText(`OTP digit ${i}`);
      fireEvent.change(box, { target: { value: manualDigits[i - 1] } });
    }

    await waitFor(
      () => {
        expect(screen.getByRole("status")).toBeInTheDocument();
        expect(screen.getByText("Carrier SMS & 6-Digit OTP Verified")).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    await waitFor(
      () => {
        expect(mockPush).toHaveBeenCalledWith("/dashboard");
      },
      { timeout: 4000 }
    );

    const savedUser = JSON.parse(localStorage.getItem("medipredict_user") || "{}");
    expect(savedUser.full_name).toBe("Ranjeet Test User");
    expect(savedUser.phone_verified).toBe(true);
  });

  it("supports WhatsApp Business Cloud API OTP delivery channel toggle without exposing sample OTP", async () => {
    render(
      <AuthProvider>
        <AuthPortal initialTab="login" />
      </AuthProvider>
    );

    const whatsappBtn = screen.getByRole("button", { name: /WhatsApp OTP/i });
    const smsBtn = screen.getByRole("button", { name: /SMS OTP/i });
    expect(whatsappBtn).toBeInTheDocument();
    expect(smsBtn).toBeInTheDocument();

    fireEvent.click(whatsappBtn);
    expect(screen.getByText(/Meta Cloud API Ready/i)).toBeInTheDocument();

    const phoneInput = screen.getByPlaceholderText(/Enter mobile number/i) as HTMLInputElement;
    fireEvent.change(phoneInput, { target: { value: "7992313898" } });

    fireEvent.click(screen.getByRole("button", { name: /Send 6-Digit OTP Code/i }));

    await waitFor(() => {
      expect(screen.getByText(/WhatsApp OTP Sent/i)).toBeInTheDocument();
      expect(screen.getByText(/Gateway: WhatsApp Business Cloud API/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Auto-Fill/i })).not.toBeInTheDocument();
  });

  it("validates mandatory ethical checkboxes on Create Account and allows full signup to /dashboard", async () => {
    setMockPathname("/register");

    render(
      <AuthProvider>
        <AuthPortal initialTab="register" />
      </AuthProvider>
    );

    // Attempt submit without consents
    fireEvent.click(screen.getByRole("button", { name: /Create Account & Open Dashboard/i }));
    expect(
      screen.getByText(/Please confirm both mandatory ethical and non-diagnostic acknowledgements/i)
    ).toBeInTheDocument();

    // Fill Display Name, confirm password, tick mandatory checkboxes
    fireEvent.change(screen.getByPlaceholderText(/HelixExplorer|Dr\. Ranjeet Kumar/i), {
      target: { value: "Maya Clinical" },
    });
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    fireEvent.click(screen.getByRole("button", { name: /Create Account & Open Dashboard/i }));

    await waitFor(
      () => {
        expect(screen.getByText(/Creating Encrypted Account Identity/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    await waitFor(
      () => {
        expect(mockPush).toHaveBeenCalledWith("/dashboard");
      },
      { timeout: 4000 }
    );
  });
});
