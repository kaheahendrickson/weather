export interface AccessSettings {
  /** Sent by the proxy in front of the app. Requests without it are refused. */
  originSecret?: string;
  /** The header in which that proxy gives the visitor's address. */
  visitorIpHeader?: string;
}

export function readAccessSettings(env = process.env): AccessSettings {
  const originSecret = env.ORIGIN_SECRET || undefined;
  const visitorIpHeader = env.VISITOR_IP_HEADER?.toLowerCase() || undefined;
  if (visitorIpHeader && !originSecret) {
    throw new Error(
      'VISITOR_IP_HEADER needs ORIGIN_SECRET. Without it, anyone could send a made-up address and avoid the limits.',
    );
  }
  return { originSecret, visitorIpHeader };
}
