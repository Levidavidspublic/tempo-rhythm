export type Vault = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
};

// The browser SDK restores via its HttpOnly cookie.
export const vault: Vault | undefined = undefined;

export const writingStore = {
  get: (key: string) => localStorage.getItem(key),
  set: (key: string, value: string) => value ? localStorage.setItem(key, value) : localStorage.removeItem(key),
};
