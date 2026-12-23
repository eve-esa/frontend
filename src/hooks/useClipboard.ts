import React from "react";

export const useClipboard = (resetMs: number = 1000) => {
  const [isCopied, setIsCopied] = React.useState(false);
  const [isClipboardEnabled, setIsClipboardEnabled] =
    React.useState<boolean>(false);
  const timeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  React.useEffect(() => {
    setIsClipboardEnabled(true);
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const copyToClipboard = async (text: string) => {
    try {
      // Try modern clipboard API first
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        // Fallback for mobile and older browsers
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();

        const successful = document.execCommand("copy");
        document.body.removeChild(textArea);

        if (!successful) {
          throw new Error("Copy failed");
        }
      }

      setIsCopied(true);
      timeoutRef.current = setTimeout(() => setIsCopied(false), resetMs);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  /**
   * Copies text that is still on its way (a server lookup). Where the browser takes a pending
   * ClipboardItem, the write starts inside the click and completes when the text arrives:
   * Safari refuses a clipboard write that starts after an await. Elsewhere, or if that write
   * fails, the text is written once it has arrived. `text` must not reject.
   */
  const copyWhenReady = async (text: Promise<string>) => {
    if (
      window.isSecureContext &&
      typeof navigator.clipboard?.write === "function" &&
      typeof ClipboardItem !== "undefined"
    ) {
      try {
        const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
        setIsCopied(true);
        timeoutRef.current = setTimeout(() => setIsCopied(false), resetMs);
        return true;
      } catch {
        // Fall through: write the text itself once it has arrived.
      }
    }
    return copyToClipboard(await text);
  };

  return { copyToClipboard, copyWhenReady, isCopied, isClipboardEnabled };
};
