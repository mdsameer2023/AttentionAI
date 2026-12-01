import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { cameraError } from "./useMonitoring";
import { duration } from "./api";
vi.stubGlobal("scrollTo", vi.fn());
vi.stubGlobal("speechSynthesis", { cancel: vi.fn() });
vi.stubGlobal(
  "fetch",
  vi.fn(async (url) => ({
    ok: true,
    status: 200,
    json: async () =>
      url.endsWith("/settings")
        ? {
            fps: 10,
            resolution: 640,
            mirror: true,
            weights: [0.3, 0.25, 0.25, 0.2],
          }
        : url.endsWith("/health")
          ? { status: "ok" }
          : url.includes("/summary")
            ? { durations: {}, sessions: 0 }
            : [],
  })),
);
afterEach(cleanup);
describe("AttentionAI", () => {
  it("renders the landing page and navigates to monitoring", async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText("Study Smarter.")).toBeTruthy();
    fireEvent.click(screen.getAllByText("Start Monitoring")[0]);
    expect(await screen.findByText("Enable Camera")).toBeTruthy();
    expect(screen.getByText("Calibrate camera to calculate attention")).toBeTruthy();
  });
  it("shows camera denial without starting a session", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue({ name: "NotAllowedError" }),
      },
    });
    render(
      <MemoryRouter initialEntries={["/monitor"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText("Enable Camera"));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "permission was denied",
      ),
    );
    expect(screen.getByText("Calibrate camera to calculate attention")).toBeTruthy();
  });
  it("renders real empty-state dashboard", async () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("No sessions just yet")).toBeTruthy();
    expect(screen.getByText("Attention Dashboard")).toBeTruthy();
  });
  it("provides camera-specific errors and duration formatting", () => {
    expect(cameraError({ name: "NotFoundError" })).toContain("No camera");
    expect(cameraError({ name: "NotReadableError" })).toContain("busy");
    expect(duration(3661)).toBe("01:01:01");
  });
});
vi.stubGlobal("localStorage", {
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  removeItem: vi.fn(),
});
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({clearRect: vi.fn()});
