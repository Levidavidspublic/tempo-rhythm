export type Vault = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
};

// Web keeps its session in memory only.
export const vault: Vault | undefined = undefined;
