import { expect, it, vi } from "vitest";
import type { RequestUrlParam } from "obsidian";
import { obsidianFetchAdapter } from "./obsidian-fetch-adapter";

const { requestUrl } = vi.hoisted(() => ({
  requestUrl: vi.fn<
    (request: RequestUrlParam) => Promise<{
      status: number;
      headers: Record<string, string>;
      text: string;
    }>
  >(),
}));

vi.mock("obsidian", () => ({ requestUrl }));

it("forwards the method, headers and body bytes from a Request", async () => {
  requestUrl.mockResolvedValue({ status: 201, headers: {}, text: "ok" });
  const bytes = new Uint8Array([0, 127, 255]);
  const request = new Request("https://provider.example/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: "Bearer test",
      "content-type": "application/octet-stream",
    },
    body: bytes,
  });

  const response = await obsidianFetchAdapter(request);

  expect(requestUrl).toHaveBeenCalledWith({
    url: request.url,
    method: "POST",
    headers: {
      authorization: "Bearer test",
      "content-type": "application/octet-stream",
    },
    body: bytes.buffer,
    throw: false,
  });
  expect(response.status).toBe(201);
  expect(await response.text()).toBe("ok");
});
