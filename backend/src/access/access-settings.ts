const MIN_PASSWORD_LENGTH = 12;

export interface AccessSettings {
  /** Lets its holder change the featured cities. Without it, nobody can. */
  ownerPassword?: string;
  /** Sent by the proxy in front of the app. Requests without it are refused. */
  originSecret?: string;
  /** The header in which that proxy gives the visitor's address. */
  visitorIpHeader?: string;
}

export function readAccessSettings(env = process.env): AccessSettings {
  const ownerPassword = env.OWNER_PASSWORD || undefined;
  const originSecret = env.ORIGIN_SECRET || undefined;
  const visitorIpHeader = env.VISITOR_IP_HEADER?.toLowerCase() || undefined;
  if (ownerPassword && ownerPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`OWNER_PASSWORD must have at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (visitorIpHeader && !originSecret) {
    throw new Error(
      'VISITOR_IP_HEADER needs ORIGIN_SECRET. Without it, anyone could send a made-up address and avoid the limits.',
    );
  }
  return { ownerPassword, originSecret, visitorIpHeader };
}
