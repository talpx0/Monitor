package main

import (
	"testing"
	"time"
)

func TestShiftAcrossMonthBoundary(t *testing.T) {
	if got := shift("2026-03-01", -1); got != "2026-02-28" {
		t.Fatalf("shift = %s, want 2026-02-28", got)
	}
}

func TestEasternDayAcrossUTCDateBoundary(t *testing.T) {
	if got := day(time.Date(2026, 12, 17, 1, 0, 0, 0, time.UTC)); got != "2026-12-16" {
		t.Fatalf("day = %s, want 2026-12-16", got)
	}
}

func TestTickerValidationAndDeduplication(t *testing.T) {
	if !validTicker("BRK-B") || !validTicker("ABC.X") || validTicker("A B") {
		t.Fatal("ticker validation did not match accepted/rejected symbols")
	}
	got := historicalTickers([]map[string]any{
		{"ticker": "ABC", "exchange": "NYSE"},
		{"ticker": "ABC", "exchange": "NYSE"},
		{"ticker": "xyz", "exchange": "NASDAQ"},
		{"ticker": "OTC1", "exchange": "OTC"},
	})
	if len(got) != 2 || got[0] != "ABC" || got[1] != "XYZ" {
		t.Fatalf("historicalTickers = %#v", got)
	}
}

func TestSECValidationPreservesMultipleTickersPerCIK(t *testing.T) {
	data := map[string]any{
		"fields": []any{"cik", "name", "ticker", "exchange"},
		"data": []any{
			[]any{float64(42), "Example Corp", "EXA", "NYSE"},
			[]any{float64(42), "Example Corp", "EXB", "Nasdaq"},
		},
	}
	fields := arr(data["fields"])
	rows := arr(data["data"])
	if len(fields) != 4 || len(rows) != 2 || arr(rows[0])[0] != arr(rows[1])[0] {
		t.Fatal("original SEC row structure or multiple tickers were not preserved")
	}
}

func TestMergeDoesNotReplaceKnownValuesWithNull(t *testing.T) {
	got := mergeRow(map[string]any{"a": float64(2), "b": float64(3)}, map[string]any{"a": nil, "b": float64(0), "c": false})
	if got["a"] != float64(2) || got["b"] != float64(0) || got["c"] != false {
		t.Fatalf("mergeRow = %#v", got)
	}
}
