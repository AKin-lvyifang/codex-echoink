/** React 19 shares a selectionchange listener per document and delegates portal
 * events on the body. Both hosts can outlive the plugin or close in a pop-out.
 * The bundled renderer hands us its exact bindings; never patch host DOM APIs. */
type Binding = { type: string; listener: EventListener; capture: boolean };
const hosts = new Set<WeakRef<Node>>();
const registrations = new WeakMap<Node, { marker: string; bindings: Binding[] }>();

export function rememberReactHostEvent(
  host: Node, marker: string, type: string, listener: EventListener, capture: boolean
): void {
  let registration = registrations.get(host);
  if (!registration) {
    registrations.set(host, registration = { marker, bindings: [] });
    hosts.add(new WeakRef(host));
  }
  registration.bindings.push({ type, listener, capture });
}

export function releaseReactHostEvents(): void {
  for (const reference of hosts) {
    const host = reference.deref();
    if (!host) continue;
    const registration = registrations.get(host);
    if (!registration) continue;
    for (const { type, listener, capture } of registration.bindings) host.removeEventListener(type, listener, capture);
    Reflect.deleteProperty(host, registration.marker);
    registrations.delete(host);
  }
  hosts.clear();
}
