// Jenis server yang bisa dipesan klien. Software di sini = kunci lib/mcVersions.

export const ORDER_KINDS = [
  { loader: "paper", label: "Paper (Java, plugin)", software: "paper" },
  { loader: "purpur", label: "Purpur (Java, plugin)", software: "purpur" },
  { loader: "vanilla", label: "Vanilla (Java)", software: "vanilla" },
  { loader: "fabric", label: "Fabric (Java, mod)", software: "vanilla" },
  { loader: "forge", label: "Forge (Java, mod)", software: "vanilla" },
  { loader: "bedrock", label: "Bedrock", software: "bedrock" },
] as const;
