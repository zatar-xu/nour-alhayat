function createSharedLyricsRequest(options = {}) {
  const negativeTtlMs = Math.max(0, Number(options.negativeTtlMs || 0));
  const now = options.now || (() => Date.now());
  const inFlight = new Map();
  const negativeUntil = new Map();

  function request(kind, id, resolver) {
    const key = `${kind}:${id}`;
    const currentTime = now();
    const blockedUntil = negativeUntil.get(key) || 0;
    if (blockedUntil > currentTime) return Promise.resolve(null);
    if (blockedUntil) negativeUntil.delete(key);

    const existing = inFlight.get(key);
    if (existing) return existing;

    const pending = Promise.resolve()
      .then(resolver)
      .then((result) => {
        if (!result && negativeTtlMs > 0) {
          const expiresAt = now() + negativeTtlMs;
          negativeUntil.set(key, expiresAt);
          const cleanup = setTimeout(() => {
            if (negativeUntil.get(key) === expiresAt) negativeUntil.delete(key);
          }, negativeTtlMs);
          // Do not keep the backend process alive just to expire metadata.
          cleanup.unref?.();
        }
        return result;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
    return pending;
  }

  return {
    request,
    sizes: () => ({ inFlight: inFlight.size, negative: negativeUntil.size }),
  };
}

module.exports = { createSharedLyricsRequest };
