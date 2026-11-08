const SAFE_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function securityEventTargetLabel(event) {
  if (event.objectType === "API_ROUTE" && event.action === "AUTHORIZATION_DENIED" && event.result === "DENIED") {
    const method = event.indicators?.method;
    return SAFE_METHODS.has(method) ? `${method} · API_ROUTE` : "API_ROUTE";
  }
  return event.targetRef ?? event.objectType;
}
