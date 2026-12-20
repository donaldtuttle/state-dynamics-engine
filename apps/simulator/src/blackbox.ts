const inspector = new URL("https://donaldtuttle.github.io/BlackBox-app/");
const fallback = "Use Export trace JSON, then choose Load in BlackBox to open the saved file.";

/** Open the public inspector on request. Only the local file input receives the trace. */
export function openBlackBox(file: File, onError: (message: string) => void, frameIndex?: number): void {
  if (document.getElementById("blackboxPanel")) return;
  if (location.origin !== inspector.origin || !navigator.onLine ||
      typeof DataTransfer !== "function" || typeof HTMLDialogElement !== "function" ||
      typeof HTMLDialogElement.prototype.showModal !== "function") {
    onError(fallback);
    return;
  }

  const panel = document.createElement("dialog");
  panel.id = "blackboxPanel";
  panel.setAttribute("aria-label", "BlackBox inspector");
  const bar = document.createElement("div");
  bar.className = "blackbox-bar";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "secondary-button";
  back.textContent = "Back to Lab";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.textContent = "Opening BlackBox...";
  bar.append(back, status);
  panel.append(bar);
  document.body.append(panel);

  const frame = document.createElement("iframe");
  frame.title = "BlackBox";
  frame.referrerPolicy = "no-referrer";
  let observer: MutationObserver | undefined;
  let timeout = window.setTimeout(fail, 30000);

  function stopWaiting(): void {
    window.clearTimeout(timeout);
    observer?.disconnect();
  }

  function dismiss(): void {
    stopWaiting();
    panel.close();
    panel.remove();
  }

  function fail(message = fallback): void {
    if (!panel.isConnected) return;
    dismiss();
    onError(message);
  }

  function acknowledge(event: Event): void {
    if (!panel.open) return;
    const result = (event as CustomEvent<{ ok: boolean; error?: string }>).detail;
    if (result?.ok !== true) {
      const reason = typeof result?.error === "string" ? result.error.trim().slice(0, 160) : "";
      return fail(reason ? "BlackBox could not read the trace. " + reason : fallback);
    }
    stopWaiting();
    status.textContent = "Local inspection";
  }

  function deliver(): void {
    if (!panel.open) return;
    try {
      const doc = frame.contentDocument;
      if (!doc?.defaultView || doc.URL !== inspector.href) return fail();
      // Older BlackBox versions accept the file but misread v2 diagnostic fields.
      if (doc.documentElement.dataset.acceptSD !== "2") return;
      const input = doc.querySelector<HTMLInputElement>('#root input[type="file"]');
      if (!input) return;
      stopWaiting();
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      if (input.files.length !== 1) return fail();
      status.textContent = "Reading trace...";
      timeout = window.setTimeout(fail, 30000);
      doc.addEventListener("sd-inspect-ready", acknowledge, { once: true });
      if (frameIndex !== undefined && Number.isSafeInteger(frameIndex) && frameIndex >= 0) {
        doc.dispatchEvent(new doc.defaultView.CustomEvent("sd-inspect-step", { detail: frameIndex }));
      }
      input.dispatchEvent(new doc.defaultView.Event("change", { bubbles: true }));
      doc.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !event.defaultPrevented &&
            !doc.querySelector('dialog[open], [role="dialog"]')) dismiss();
      });
    } catch {
      fail();
    }
  }

  back.addEventListener("click", dismiss);
  panel.addEventListener("keydown", (event) => event.stopPropagation());
  panel.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  frame.addEventListener("load", () => {
    if (!panel.open) return;
    const doc = frame.contentDocument;
    if (!doc || doc.URL !== inspector.href) return fail();
    // Wait for both the v2 reader and the inspector's asynchronous native input.
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fail(
      "The BlackBox v2 reader is unavailable. Refresh BlackBox before using Export trace JSON and Load.",
    ), 5000);
    observer = new MutationObserver(deliver);
    observer.observe(doc, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-accept-s-d"] });
    deliver();
  }, { once: true });

  try {
    panel.showModal();
    frame.src = inspector.href;
    panel.append(frame);
  } catch {
    fail();
  }
}
