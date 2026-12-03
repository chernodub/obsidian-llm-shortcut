import { describe, expect, it } from "vitest";
import { findLocalOllamaModel } from "./ollama";

describe("local Ollama discovery", () => {
  const signal = new AbortController().signal;

  it("skips a cloud alias and an embedding model when selecting a chat model", async () => {
    const models = {
      alias: {
        remote_host: "https://ollama.com",
        capabilities: ["completion"],
      },
      embed: { capabilities: ["embedding"] },
      writer: { capabilities: ["completion"] },
    };
    const fetch: typeof window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method === "GET") {
        return Response.json({
          models: Object.keys(models).map((name) => ({ name })),
        });
      }
      const { model } = (await request.json()) as {
        model: keyof typeof models;
      };
      return Response.json(models[model]);
    };
    await expect(findLocalOllamaModel(fetch, signal)).resolves.toBe("writer");
  });

  it("distinguishes an empty catalog from a failed connection", async () => {
    await expect(
      findLocalOllamaModel(
        () => Promise.resolve(Response.json({ models: [] })),
        signal,
      ),
    ).resolves.toBeUndefined();
    await expect(
      findLocalOllamaModel(
        () => Promise.reject(new TypeError("Connection refused")),
        signal,
      ),
    ).rejects.toThrow();
  });
});
