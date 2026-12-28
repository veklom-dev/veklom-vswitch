export interface LocationLike {
  protocol: string;
  host: string;
}

export function buildWebSocketUrl(location: LocationLike, path = "/ws"): string {
  const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${wsProtocol}//${location.host}${normalizedPath}`;
}
