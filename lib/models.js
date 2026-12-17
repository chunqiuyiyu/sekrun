export function chatCompletionsUrl(baseUrl) {
  const url = new URL(baseUrl);
  const pathname = url.pathname.replace(/\/$/, '');
  if (pathname.endsWith('/chat/completions')) return url.toString();
  url.pathname = `${pathname}/chat/completions`;
  return url.toString();
}

export async function discoverLocalModel(baseUrl, apiKey, fetchImpl = globalThis.fetch) {
  const url = new URL(chatCompletionsUrl(baseUrl));
  url.pathname = url.pathname.replace(/\/chat\/completions\/?$/, '/models');
  let response;
  try {
    response = await fetchImpl(url, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
  } catch (error) {
    throw new Error(`Could not connect to local model server at ${url}: ${error.message}`, { cause: error });
  }
  if (!response.ok) throw new Error(`Could not list local models (${response.status}) at ${url}`);
  const listing = await response.json();
  const model = listing.data?.[0]?.id ?? listing.models?.[0]?.model ?? listing.models?.[0]?.name;
  if (typeof model !== 'string' || !model) {
    throw new Error(`No model found at ${url}. Load a model in your local server or specify --model.`);
  }
  return model;
}
