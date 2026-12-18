import { isPublicHttpApiProviderUrl } from "../settings/provider-presets";
import { ownedEl } from "./owned-dom";

/** Keep the risk visible when editing a saved connection as well as while typing. */
export function bindProviderHttpWarning(input: HTMLInputElement, language: string, className: string): void {
  const warning = ownedEl(input.ownerDocument, "span");
  warning.className = className;
  warning.setAttribute("role", "status");
  warning.textContent = language === "en"
    ? "HTTP sends your API key in plain text. Use HTTPS if available."
    : "HTTP 不加密，API Key 会以明文传输，建议使用 HTTPS。";
  const update = () => {
    if (isPublicHttpApiProviderUrl(input.value)) {
      if (!warning.parentElement) input.parentElement?.appendChild(warning);
    } else {
      warning.remove();
    }
  };
  input.addEventListener("input", update);
  update();
}
