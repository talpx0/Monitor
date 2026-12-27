import pandas_market_calendars as mcal
import json
from pathlib import Path
from datetime import date, timedelta

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "data" / "market-session" / "market-calendars.json"

START = date.today() - timedelta(days=30)
END = date.today() + timedelta(days=365)

EXCHANGES = [
    "NYSE", "NASDAQ", "TSX",
    "LSE", "XETR", "XPAR", "SIX",
    "JPX", "HKEX", "SSE", "XKRX",
    "XTAI", "NSE", "XSES", "ASX",
    "B3", "XSAU"
]

data = {}

for name in EXCHANGES:
    calendar = mcal.get_calendar(name)

    schedule = calendar.schedule(
        start_date=START,
        end_date=END,
        tz="UTC"
    )

    schedule.index = schedule.index.strftime("%Y-%m-%d")
    schedule.index.name = "date"

    data[name] = {
        "timezone": str(calendar.tz),
        "sessions": json.loads(
            schedule.reset_index().to_json(
                orient="records",
                date_format="iso"
            )
        )
    }

OUTPUT.parent.mkdir(parents=True, exist_ok=True)

OUTPUT.write_text(
    json.dumps(data, indent=2),
    encoding="utf-8"
)

print(f"Generated {len(data)} market calendars.")
print(f"Saved to: {OUTPUT}")
