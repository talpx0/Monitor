export const BANKRUPTCY_FILTER_CONFIG = {
  chapters: [7, 11, 15] as const,
  entityTypes: [
    "Inc",
    "Incorporated",
    "Corp",
    "Corporation",
    "LLC",
    "LLP",
    "LP",
    "Ltd",
    "Limited",
    "PLC",
    "Company",
    "Co",
    "GmbH",
    "AG",
  ] as const,
}
