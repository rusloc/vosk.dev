# DOM manipulation

In React, most "DOM manipulation" is React state changes. Direct DOM access via `useRef` only for non-React libraries, browser APIs without React abstractions, or focus management.

```ts
// Cleanup-friendly listener pattern (the only way to do this without leaks)
useEffect(() => {
  const ctrl = new AbortController();
  window.addEventListener("keydown", onKey, { signal: ctrl.signal });
  return () => ctrl.abort();
}, []);
```

Use `IntersectionObserver` (visibility), `ResizeObserver` (size), `MutationObserver` (DOM changes), delegated events (one parent listener), `requestAnimationFrame` (DOM read-then-write). Never poll scroll events.
