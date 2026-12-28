// Public at build time. Reject mailto parameters, multiple recipients and malformed settings.
const value = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ?? "";
export const CONTACT_EMAIL =
  value.length <= 254 && /^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(value)
    ? value
    : null;
