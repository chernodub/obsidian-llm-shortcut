export const OLLAMA_URL = "http://127.0.0.1:11434";
export const OLLAMA_BASE_URL = `${OLLAMA_URL}/v1`;
export const OLLAMA_STARTER_MODEL = "gemma3:1b";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function findLocalOllamaModel(
  fetch: typeof window.fetch,
  signal: AbortSignal,
  preferredModel = OLLAMA_STARTER_MODEL,
): Promise<string | undefined> {
  const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal });
  if (!response.ok) throw new Error("Could not list Ollama models");
  const catalog: unknown = await response.json();
  if (!isRecord(catalog) || !Array.isArray(catalog.models))
    throw new Error("Invalid Ollama model list");

  const names = new Set<string>();
  for (const model of catalog.models) {
    if (
      isRecord(model) &&
      typeof model.name === "string" &&
      !model.remote_model &&
      !model.remote_host
    ) {
      names.add(model.name);
    }
  }
  for (const name of new Set([
    preferredModel,
    OLLAMA_STARTER_MODEL,
    ...names,
  ])) {
    if (!names.has(name)) continue;
    const details = await fetch(`${OLLAMA_URL}/api/show`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name }),
      signal,
    });
    if (details.status === 404) continue;
    if (!details.ok) throw new Error("Could not read Ollama model details");
    const model: unknown = await details.json();
    if (
      isRecord(model) &&
      !model.remote_model &&
      !model.remote_host &&
      Array.isArray(model.capabilities) &&
      model.capabilities.includes("completion")
    ) {
      return name;
    }
  }
  return undefined;
}
