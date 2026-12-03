import { requestUrl } from "obsidian";
import { AbortError } from "../abort-error";

/**
 * Adapter for fetch that uses obsidian's requestUrl under the hood.
 * Plugin creators are supposed to use requestUrl to avoid CORS issues and things like that.
 */
export const obsidianFetchAdapter: typeof fetch = async (input, options) => {
  const request = new Request(input, options);
  const { signal } = request;
  if (signal.aborted) {
    throw new AbortError();
  }

  const body = request.body === null
    ? undefined
    : await requestWithAbort(request.arrayBuffer(), signal);
  if (signal.aborted) {
    throw new AbortError();
  }

  const response = await requestWithAbort(
    requestUrl({
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
      ...(body === undefined ? {} : { body }),
      throw: false,
    }),
    signal,
  );

  return new Response(response.text, {
    status: response.status,
    headers: response.headers,
  });
};

async function requestWithAbort<T>(
  request: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    throw new AbortError();
  }

  // requestUrl does not currently support aborting the in-flight request directly.
  // This allows upstream cancellation flow to stop awaiting the response immediately.
  let rejectOnAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    rejectOnAbort = () => reject(new AbortError());
    signal.addEventListener("abort", rejectOnAbort);
  });

  try {
    return await Promise.race([request, abortPromise]);
  } finally {
    if (rejectOnAbort) {
      signal.removeEventListener("abort", rejectOnAbort);
    }
  }
}
