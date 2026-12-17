/**
 * Copies text to the clipboard reliably, everywhere.
 * Works over HTTPS (navigator.clipboard) as well as over HTTP / local network (execCommand fallback).
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // Try the modern navigator.clipboard API if available and in a secure context
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // The modern API failed, switch to the fallback
    }
  }

  // Fallback that works over HTTP, on mobile and in old browsers
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    // Prevent zoom / scroll on focus
    textArea.style.position = 'fixed';
    textArea.style.top = '-9999px';
    textArea.style.left = '-9999px';
    textArea.style.opacity = '0';
    textArea.setAttribute('readonly', '');
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    // Support tactile / iOS
    const range = document.createRange();
    range.selectNodeContents(textArea);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    textArea.setSelectionRange(0, 999999);

    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Erreur fallback copyToClipboard :', err);
    return false;
  }
}
