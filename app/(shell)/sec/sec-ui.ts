// SEC filing UI configuration. Labels list the exact form codes in each group.
// Query prefixes are candidates for SEC Latest Filings requests; validate live behavior before relying on them.
// API allowlist remains in sec-api.json.

export const SEC_UI_CONFIG = {
  "version": 8,
  "scope": "Market-relevant public-company and related financing filings; all 33 modern-style 8-K codes in the SEC EDGAR table and all 10 Form 1-U codes. Not an exhaustive EDGAR submission registry.",
  "categories": [
    {
      "id": "capital",
      "label": "Capital",
      "tooltip": "Dilution & financing",
      "groups": [
        {
          "label": "S-1 / S-11 / S-1MEF / S-11MEF",
          "query": "S-1",
          "tooltip": "Securities registration"
        },
        {
          "label": "F-1 / F-10 / F-10EF / F-1MEF",
          "query": "F-1",
          "tooltip": "Foreign securities registration"
        },
        {
          "label": "S-3 / S-3ASR / S-3MEF / S-3D",
          "query": "S-3",
          "tooltip": "Shelf & related registration"
        },
        {
          "label": "F-3 / F-3ASR / F-3MEF / F-3D",
          "query": "F-3",
          "tooltip": "Foreign shelf registration"
        },
        {
          "label": "S-8 / S-8 POS",
          "query": "S-8",
          "tooltip": "Employee plan registration"
        },
        {
          "label": "POS AM / POSASR",
          "query": "POS",
          "tooltip": "Post-effective amendment"
        },
        {
          "label": "EFFECT",
          "query": "EFFECT",
          "tooltip": "Registration effectiveness"
        },
        {
          "label": "RW",
          "query": "RW",
          "tooltip": "Registration withdrawal"
        },
        {
          "label": "AW",
          "query": "AW",
          "tooltip": "Amendment withdrawal"
        },
        {
          "label": "424A / 424B1 / 424B2 / 424B3 / 424B4 / 424B5 / 424B7 / 424B8",
          "query": "424",
          "tooltip": "Prospectus"
        },
        {
          "label": "FWP",
          "query": "FWP",
          "tooltip": "Free writing prospectus"
        },
        {
          "label": "D",
          "query": "D",
          "tooltip": "Exempt offering"
        },
        {
          "label": "1-A / 1-A POS / 1-A-W",
          "query": "1-A",
          "tooltip": "Regulation A offering"
        },
        {
          "label": "C / C-U / C-AR / C-TR / C-W",
          "query": "C",
          "tooltip": "Crowdfunding filings"
        },
        {
          "label": "253G1 / 253G2 / 253G3 / 253G4",
          "query": "253G",
          "tooltip": "Reg A offering circular"
        }
      ],
      "items": {
        "8-K": [
          "3.02",
          "3.03"
        ],
        "1-U": [
          "3",
          "8"
        ]
      }
    },
    {
      "id": "debt",
      "label": "Debt",
      "tooltip": "Credit & bankruptcy",
      "groups": [
        {
          "label": "SF-1 / SF-3 / SF-1MEF / SF-3MEF",
          "query": "SF",
          "tooltip": "ABS registration"
        },
        {
          "label": "424H / 424I",
          "query": "424",
          "tooltip": "ABS prospectus"
        },
        {
          "label": "ABS-15G / ABS-EE",
          "query": "ABS-",
          "tooltip": "ABS risk & asset disclosures"
        },
        {
          "label": "10-D",
          "query": "10-D",
          "tooltip": "ABS distribution report"
        }
      ],
      "items": {
        "8-K": [
          "1.03",
          "2.03",
          "2.04",
          "6.01",
          "6.02",
          "6.03",
          "6.04",
          "6.05",
          "6.06"
        ],
        "1-U": [
          "2"
        ]
      }
    },
    {
      "id": "business",
      "label": "Business",
      "tooltip": "Corporate events",
      "groups": [
        {
          "label": "6-K",
          "query": "6-K",
          "tooltip": "Foreign current report"
        },
        {
          "label": "8-K",
          "query": "8-K",
          "tooltip": "Current report"
        },
        {
          "label": "1-U",
          "query": "1-U",
          "tooltip": "Reg A current report"
        }
      ],
      "items": {
        "8-K": [
          "1.01",
          "1.02",
          "1.04",
          "1.05",
          "2.05",
          "5.06",
          "7.01",
          "8.01"
        ],
        "1-U": [
          "1",
          "9.1"
        ]
      }
    },
    {
      "id": "ownership",
      "label": "Owners",
      "tooltip": "Ownership & insiders",
      "groups": [
        {
          "label": "3",
          "query": "3",
          "tooltip": "Initial insider ownership"
        },
        {
          "label": "4",
          "query": "4",
          "tooltip": "Insider ownership change"
        },
        {
          "label": "5",
          "query": "5",
          "tooltip": "Annual insider disclosure"
        },
        {
          "label": "SCHEDULE 13D",
          "query": "SCHEDULE 13D",
          "tooltip": "Beneficial ownership"
        },
        {
          "label": "SC 13D",
          "query": "SC 13D",
          "tooltip": "Beneficial ownership"
        },
        {
          "label": "SCHEDULE 13G",
          "query": "SCHEDULE 13G",
          "tooltip": "Beneficial ownership"
        },
        {
          "label": "SC 13G",
          "query": "SC 13G",
          "tooltip": "Beneficial ownership"
        },
        {
          "label": "13F-HR / 13F-NT",
          "query": "13F",
          "tooltip": "Institutional holdings filings"
        },
        {
          "label": "144",
          "query": "144",
          "tooltip": "Restricted securities sale notice"
        }
      ],
      "items": {
        "8-K": [
          "5.01"
        ],
        "1-U": [
          "6"
        ]
      }
    },
    {
      "id": "voting",
      "label": "Voting",
      "tooltip": "Governance & voting",
      "groups": [
        {
          "label": "PRE 14A",
          "query": "PRE 14A",
          "tooltip": "Preliminary proxy"
        },
        {
          "label": "DEF 14A",
          "query": "DEF 14A",
          "tooltip": "Definitive proxy"
        },
        {
          "label": "PRE 14C",
          "query": "PRE 14C",
          "tooltip": "Preliminary information statement"
        },
        {
          "label": "DEF 14C",
          "query": "DEF 14C",
          "tooltip": "Definitive information statement"
        },
        {
          "label": "DEFA14A",
          "query": "DEFA14A",
          "tooltip": "Supplemental proxy materials"
        },
        {
          "label": "DEFC14A",
          "query": "DEFC14A",
          "tooltip": "Supplemental proxy materials"
        },
        {
          "label": "DEFR14A",
          "query": "DEFR14A",
          "tooltip": "Supplemental proxy materials"
        },
        {
          "label": "DEFA14C",
          "query": "DEFA14C",
          "tooltip": "Supplemental information materials"
        },
        {
          "label": "PREC14A",
          "query": "PREC14A",
          "tooltip": "Contested/revised proxy"
        },
        {
          "label": "PRER14A",
          "query": "PRER14A",
          "tooltip": "Contested/revised proxy"
        },
        {
          "label": "PRER14C",
          "query": "PRER14C",
          "tooltip": "Contested/revised information statement"
        },
        {
          "label": "PX14A6G / PX14A6N",
          "query": "PX14A6",
          "tooltip": "Exempt proxy solicitation"
        },
        {
          "label": "N-PX",
          "query": "N-PX",
          "tooltip": "Proxy voting record"
        }
      ],
      "items": {
        "8-K": [
          "3.03",
          "5.02",
          "5.03",
          "5.04",
          "5.05",
          "5.07",
          "5.08"
        ],
        "1-U": [
          "3",
          "7"
        ]
      }
    },
    {
      "id": "reports",
      "label": "Reports",
      "tooltip": "Financial reporting",
      "groups": [
        {
          "label": "10-K / 10-KT",
          "query": "10-K",
          "tooltip": "Annual/transition report"
        },
        {
          "label": "10-Q / 10-QT",
          "query": "10-Q",
          "tooltip": "Quarterly/transition report"
        },
        {
          "label": "20-F",
          "query": "20-F",
          "tooltip": "Foreign annual report"
        },
        {
          "label": "40-F",
          "query": "40-F",
          "tooltip": "Foreign annual report"
        },
        {
          "label": "NT 10-K",
          "query": "NT 10-K",
          "tooltip": "Late annual filing"
        },
        {
          "label": "NT 10-Q",
          "query": "NT 10-Q",
          "tooltip": "Late quarterly filing"
        },
        {
          "label": "NT 20-F",
          "query": "NT 20-F",
          "tooltip": "Late foreign annual filing"
        },
        {
          "label": "11-K / 11-KT",
          "query": "11-K",
          "tooltip": "Employee plan reports"
        },
        {
          "label": "1-K",
          "query": "1-K",
          "tooltip": "Reg A annual report"
        },
        {
          "label": "1-SA",
          "query": "1-SA",
          "tooltip": "Reg A semiannual report"
        },
        {
          "label": "ARS",
          "query": "ARS",
          "tooltip": "Shareholder annual report"
        },
        {
          "label": "SD",
          "query": "SD",
          "tooltip": "Specialized disclosure"
        }
      ],
      "items": {
        "8-K": [
          "2.02",
          "2.05",
          "2.06",
          "4.01",
          "4.02",
          "9.01"
        ],
        "1-U": [
          "4",
          "5",
          "9.2"
        ]
      }
    },
    {
      "id": "ma",
      "label": "M&A",
      "tooltip": "M&A & tender offers",
      "groups": [
        {
          "label": "S-4 / S-4MEF / S-4EF",
          "query": "S-4",
          "tooltip": "Merger registration"
        },
        {
          "label": "F-4 / F-4MEF",
          "query": "F-4",
          "tooltip": "Foreign merger registration"
        },
        {
          "label": "425",
          "query": "425",
          "tooltip": "Merger communication"
        },
        {
          "label": "PREM14A",
          "query": "PREM14A",
          "tooltip": "Merger proxy"
        },
        {
          "label": "DEFM14A",
          "query": "DEFM14A",
          "tooltip": "Merger proxy"
        },
        {
          "label": "PREM14C",
          "query": "PREM14C",
          "tooltip": "Merger information statement"
        },
        {
          "label": "DEFM14C",
          "query": "DEFM14C",
          "tooltip": "Merger information statement"
        },
        {
          "label": "SC TO-T / SC TO-I / SC TO-C",
          "query": "SC TO",
          "tooltip": "Tender offer filings"
        },
        {
          "label": "SC 14D9",
          "query": "SC 14D9",
          "tooltip": "Target tender recommendation"
        },
        {
          "label": "SC14D9C / SC14D1F / SC14D9F",
          "query": "SC14D",
          "tooltip": "Tender communication/cross-border filing"
        },
        {
          "label": "SC 13E3 / SC 13E1",
          "query": "SC 13E",
          "tooltip": "Going-private/issuer tender purchases"
        },
        {
          "label": "SC13E4F",
          "query": "SC13E4F",
          "tooltip": "Cross-border tender offer"
        },
        {
          "label": "CB",
          "query": "CB",
          "tooltip": "Cross-border tender/rights offer"
        }
      ],
      "items": {
        "8-K": [
          "2.01",
          "5.01"
        ],
        "1-U": [
          "6"
        ]
      }
    },
    {
      "id": "listing",
      "label": "Listing",
      "tooltip": "Listing & compliance",
      "groups": [
        {
          "label": "25 / 25-NSE",
          "query": "25",
          "tooltip": "Delisting/deregistration"
        },
        {
          "label": "15 / 15-12B / 15-12G / 15-15D / 15F-12B / 15F-12G / 15F-15D",
          "query": "15",
          "tooltip": "Reporting termination/suspension"
        },
        {
          "label": "8-A12B / 8-A12G",
          "query": "8-A",
          "tooltip": "Exchange Act registration"
        },
        {
          "label": "10 / 10-12B / 10-12G",
          "query": "10",
          "tooltip": "Exchange Act registration"
        },
        {
          "label": "20FR12B / 20FR12G",
          "query": "20FR",
          "tooltip": "Foreign Exchange Act registration"
        },
        {
          "label": "40FR12B / 40FR12G",
          "query": "40FR",
          "tooltip": "Foreign Exchange Act registration"
        },
        {
          "label": "8-K12B / 8-K12G3 / 8-K15D5",
          "query": "8-K",
          "tooltip": "Successor registration/reporting"
        },
        {
          "label": "CERT",
          "query": "CERT",
          "tooltip": "Exchange certification"
        },
        {
          "label": "1-Z",
          "query": "1-Z",
          "tooltip": "Reg A exit report"
        }
      ],
      "items": {
        "8-K": [
          "1.04",
          "3.01",
          "5.06"
        ],
        "1-U": []
      }
    }
  ],
  "item_events": {
    "8-K": {
      "1.01": {
        "label": "Material agreement signed or amended",
        "categories": [
          "business"
        ]
      },
      "1.02": {
        "label": "Material agreement terminated",
        "categories": [
          "business"
        ]
      },
      "1.03": {
        "label": "Bankruptcy or receivership",
        "categories": [
          "debt"
        ]
      },
      "1.04": {
        "label": "Mine safety shutdown or violations",
        "categories": [
          "business",
          "listing"
        ]
      },
      "1.05": {
        "label": "Material cybersecurity incident",
        "categories": [
          "business"
        ]
      },
      "2.01": {
        "label": "Acquisition or asset disposal completed",
        "categories": [
          "ma"
        ]
      },
      "2.02": {
        "label": "Operating results / financial condition",
        "categories": [
          "reports"
        ]
      },
      "2.03": {
        "label": "New financial obligation",
        "categories": [
          "debt"
        ]
      },
      "2.04": {
        "label": "Financial obligation acceleration or increase",
        "categories": [
          "debt"
        ]
      },
      "2.05": {
        "label": "Exit or disposal costs",
        "categories": [
          "business",
          "reports"
        ]
      },
      "2.06": {
        "label": "Material impairment",
        "categories": [
          "reports"
        ]
      },
      "3.01": {
        "label": "Listing deficiency, delisting or transfer",
        "categories": [
          "listing"
        ]
      },
      "3.02": {
        "label": "Unregistered equity sale",
        "categories": [
          "capital"
        ]
      },
      "3.03": {
        "label": "Security holder rights modified",
        "categories": [
          "capital",
          "voting"
        ]
      },
      "4.01": {
        "label": "Auditor change",
        "categories": [
          "reports"
        ]
      },
      "4.02": {
        "label": "Prior financial statements or audit non-reliance",
        "categories": [
          "reports"
        ]
      },
      "5.01": {
        "label": "Change of control",
        "categories": [
          "ownership",
          "ma"
        ]
      },
      "5.02": {
        "label": "Director / officer / compensation change",
        "categories": [
          "voting"
        ]
      },
      "5.03": {
        "label": "Charter, bylaws or fiscal year change",
        "categories": [
          "voting"
        ]
      },
      "5.04": {
        "label": "Employee plan trading suspension",
        "categories": [
          "voting"
        ]
      },
      "5.05": {
        "label": "Ethics code amendment or waiver",
        "categories": [
          "voting"
        ]
      },
      "5.06": {
        "label": "Shell company status change",
        "categories": [
          "business",
          "listing"
        ]
      },
      "5.07": {
        "label": "Security holder vote disclosure",
        "categories": [
          "voting"
        ]
      },
      "5.08": {
        "label": "Shareholder director nominations (Rule 14a-11 reference)",
        "categories": [
          "voting"
        ],
        "legacy_reference": true
      },
      "6.01": {
        "label": "ABS information / calculations",
        "categories": [
          "debt"
        ]
      },
      "6.02": {
        "label": "ABS servicer or trustee change",
        "categories": [
          "debt"
        ]
      },
      "6.03": {
        "label": "ABS credit support change",
        "categories": [
          "debt"
        ]
      },
      "6.04": {
        "label": "ABS required distribution missed",
        "categories": [
          "debt"
        ]
      },
      "6.05": {
        "label": "ABS registration disclosure update",
        "categories": [
          "debt"
        ]
      },
      "6.06": {
        "label": "ABS static pool disclosure",
        "categories": [
          "debt"
        ]
      },
      "7.01": {
        "label": "Regulation FD disclosure",
        "categories": [
          "business"
        ]
      },
      "8.01": {
        "label": "Other material or relevant events",
        "categories": [
          "business"
        ]
      },
      "9.01": {
        "label": "Financial statements / exhibits",
        "categories": [
          "reports"
        ],
        "supporting_only": true
      }
    },
    "1-U": {
      "1": {
        "label": "Fundamental changes",
        "categories": [
          "business"
        ]
      },
      "2": {
        "label": "Bankruptcy or receivership",
        "categories": [
          "debt"
        ]
      },
      "3": {
        "label": "Security holder rights modified",
        "categories": [
          "capital",
          "voting"
        ]
      },
      "4": {
        "label": "Auditor change",
        "categories": [
          "reports"
        ]
      },
      "5": {
        "label": "Prior financial statements or audit non-reliance",
        "categories": [
          "reports"
        ]
      },
      "6": {
        "label": "Change of control",
        "categories": [
          "ownership",
          "ma"
        ]
      },
      "7": {
        "label": "Officer departure",
        "categories": [
          "voting"
        ]
      },
      "8": {
        "label": "Unregistered equity sale",
        "categories": [
          "capital"
        ]
      },
      "9.1": {
        "label": "Other events",
        "categories": [
          "business"
        ]
      },
      "9.2": {
        "label": "Other events / quarterly financials",
        "categories": [
          "reports"
        ]
      }
    }
  },
  "rules": {
    "normalize_amendments": true,
    "amendment_suffix": "/A",
    "item_form_aliases": {
      "8-K12B": "8-K",
      "8-K12G3": "8-K",
      "8-K15D5": "8-K"
    }
  }
} as const;

export const SEC_CATEGORIES = SEC_UI_CONFIG.categories;
export const SEC_ITEM_EVENTS = SEC_UI_CONFIG.item_events;
export const SEC_RULES = SEC_UI_CONFIG.rules;

export type SecCategory = (typeof SEC_CATEGORIES)[number];
export type SecCategoryId = SecCategory["id"];
export type SecFormGroup = SecCategory["groups"][number];
type SplitFormLabel<T extends string> = T extends `${infer Head} / ${infer Tail}`
  ? Head | SplitFormLabel<Tail>
  : T;
export type SecFormCode = SplitFormLabel<SecFormGroup["label"]>;

// Exact classification must not rely on query prefixes alone (e.g. 424 is shared).
export function getSecGroupForms(group: SecFormGroup): readonly SecFormCode[] {
  return group.label.split(" / ") as SecFormCode[];
}
export type SecItemForm = keyof typeof SEC_ITEM_EVENTS;

export default SEC_UI_CONFIG;
