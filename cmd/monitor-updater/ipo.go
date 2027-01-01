package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

const ipoCalendarEndpoint = "https://api.api-ninjas.com/v1/ipocalendar"

func runIPOCalendar() error {
	key, err := requireEnv("API_NINJAS_KEY")
	if err != nil {
		return err
	}

	today := time.Now().In(et).Format("2006-01-02")
	start := time.Now().In(et).AddDate(0, -24, 0).Format("2006-01-02")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	byID := make(map[string]map[string]any)
	// Keep every query within the free API plan's 24-month history window.
	// An unbounded "current calendar" request is treated as a full-history
	// query by API Ninjas and fails with HTTP 400 on free accounts.
	for _, dateField := range []string{"listing_date", "filing_date"} {
		rows, err := fetchIPOCalendarRange(ctx, key, start, today, dateField)
		if err != nil {
			return err
		}
		for _, row := range rows {
			id := ipoRecordID(row)
			if id == "" {
				return errors.New("IPO response contains a record without a stable identifier")
			}
			byID[id] = mergeRow(byID[id], row)
		}
	}

	rows := make([]map[string]any, 0, len(byID))
	for _, row := range byID {
		rows = append(rows, row)
	}
	sortIPORecords(rows)
	result := map[string]any{
		"source":    "API Ninjas IPO Calendar",
		"fetchedAt": time.Now().UTC().Format(time.RFC3339Nano),
		"dateStart": start,
		"dateEnd":   today,
		"rows":      rows,
	}
	if err := atomicJSON("data/ipo-calendar.json", result); err != nil {
		return err
	}
	fmt.Printf("Wrote %d IPO records with listing or filing dates from %s through today.\n", len(rows), start)
	return nil
}

func fetchIPOCalendarRange(ctx context.Context, key, start, end, dateField string) ([]map[string]any, error) {
	const pageSize = 1000
	rows := make([]map[string]any, 0)
	for offset := 0; ; offset += pageSize {
		queryLabel := dateField
		query := url.Values{
			"limit":  {strconv.Itoa(pageSize)},
			"offset": {strconv.Itoa(offset)},
		}
		query.Set("date_start", start)
		query.Set("date_end", end)
		query.Set("date_field", dateField)
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, ipoCalendarEndpoint+"?"+query.Encode(), nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("X-Api-Key", key)
		req.Header.Set("Accept", "application/json")
		resp, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("fetch IPO calendar by %s: %w", queryLabel, err)
		}
		body, readErr := io.ReadAll(resp.Body)
		resp.Body.Close()
		if readErr != nil {
			return nil, fmt.Errorf("read IPO calendar response: %w", readErr)
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			message := strings.TrimSpace(string(body))
			if len(message) > 500 {
				message = message[:500]
			}
			return nil, fmt.Errorf("API Ninjas IPO calendar returned HTTP %d: %s", resp.StatusCode, message)
		}

		var page []map[string]any
		if err := json.Unmarshal(body, &page); err != nil {
			return nil, fmt.Errorf("decode IPO calendar response: %w", err)
		}
		if page == nil {
			return nil, errors.New("API Ninjas returned an invalid IPO calendar response")
		}
		rows = append(rows, page...)
		if len(page) < pageSize {
			return rows, nil
		}
	}
}

func ipoRecordID(row map[string]any) string {
	for _, field := range []string{"cik", "ticker"} {
		if value := strings.TrimSpace(str(row[field])); value != "" {
			return strings.ToUpper(value) + "|" + str(row["filing_date"])
		}
	}
	return ""
}

func sortIPORecords(rows []map[string]any) {
	// Keep a stable, useful order in the checked-in data file.
	sort.Slice(rows, func(i, j int) bool {
		left := ipoSortDate(rows[i])
		right := ipoSortDate(rows[j])
		if left != right {
			return left < right
		}
		return ipoRecordID(rows[i]) < ipoRecordID(rows[j])
	})
}

func ipoSortDate(row map[string]any) string {
	for _, field := range []string{"listing_date", "filing_date", "priced_date"} {
		if value := strings.TrimSpace(str(row[field])); value != "" {
			return value
		}
	}
	return "9999-12-31"
}
