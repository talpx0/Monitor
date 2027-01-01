package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

const ipoCalendarEndpoint = "https://api.api-ninjas.com/v1/ipocalendar"

type ipoCalendarHTTPError struct {
	status  int
	message string
}

func (e *ipoCalendarHTTPError) Error() string {
	return fmt.Sprintf("API Ninjas IPO calendar returned HTTP %d: %s", e.status, e.message)
}

func runIPOCalendar() error {
	key, err := requireEnv("API_NINJAS_KEY")
	if err != nil {
		return err
	}

	todayTime := time.Now().In(et)
	today := todayTime.Format("2006-01-02")
	// Keep the start strictly inside API Ninjas' 24-month free-plan boundary.
	start := todayTime.AddDate(0, -24, 1).Format("2006-01-02")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	historicalQuery := url.Values{
		"date_field": {"listing_date"},
		"date_start": {start},
		"date_end":   {today},
		"limit":      {"1000"},
	}
	historicalRows, err := fetchIPOCalendarRequest(ctx, key, ipoCalendarEndpoint, "historical IPOs", historicalQuery)
	var fetchErrors []error
	if err != nil {
		fetchErrors = append(fetchErrors, fmt.Errorf("historical IPO request failed: %w", err))
	}

	upcomingQuery := url.Values{
		"status": {"filed,amended,priced"},
		"limit":  {"1000"},
	}
	upcomingRows, err := fetchIPOCalendarRequest(ctx, key, ipoCalendarEndpoint, "upcoming IPOs", upcomingQuery)
	if err != nil {
		var httpErr *ipoCalendarHTTPError
		if !errors.As(err, &httpErr) || httpErr.status != http.StatusBadRequest {
			fetchErrors = append(fetchErrors, fmt.Errorf("upcoming IPO request failed: %w", err))
		} else {
			fallbackQuery := url.Values{
				"date_field": {"filing_date"},
				"date_start": {start},
				"date_end":   {today},
				"status":     {"filed,amended,priced"},
				"limit":      {"1000"},
			}
			upcomingRows, err = fetchIPOCalendarRequest(ctx, key, ipoCalendarEndpoint, "upcoming IPOs bounded filing-date fallback", fallbackQuery)
			if err != nil {
				fetchErrors = append(fetchErrors, fmt.Errorf("upcoming IPO request failed (%v); bounded filing-date fallback failed: %w", httpErr, err))
			}
		}
	}
	if len(fetchErrors) > 0 {
		return errors.Join(fetchErrors...)
	}

	historicalRows, err = dedupeIPORecords(historicalRows)
	if err != nil {
		return fmt.Errorf("historical IPO records are invalid: %w", err)
	}
	upcomingRows, err = dedupeIPORecords(upcomingRows)
	if err != nil {
		return fmt.Errorf("upcoming IPO records are invalid: %w", err)
	}
	fetchedAt := time.Now().UTC().Format(time.RFC3339Nano)
	historicalResult := map[string]any{
		"source":    "API Ninjas IPO Calendar",
		"fetchedAt": fetchedAt,
		"dateStart": start,
		"dateEnd":   today,
		"rows":      historicalRows,
	}
	upcomingResult := map[string]any{
		"source":    "API Ninjas IPO Calendar",
		"fetchedAt": fetchedAt,
		"dateStart": start,
		"dateEnd":   today,
		"rows":      upcomingRows,
	}
	if err := atomicJSON("data/ipo-calendar-historical.json", historicalResult); err != nil {
		return fmt.Errorf("write historical IPO data: %w", err)
	}
	if err := atomicJSON("data/ipo-calendar-upcoming.json", upcomingResult); err != nil {
		return fmt.Errorf("write upcoming IPO data: %w", err)
	}
	// Retire the former combined snapshot only after both separate snapshots
	// have been fetched and written successfully.
	if err := os.Remove("data/ipo-calendar.json"); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("remove legacy combined IPO data: %w", err)
	}
	fmt.Printf("Wrote %d historical IPO records and %d upcoming IPO records.\n", len(historicalRows), len(upcomingRows))
	return nil
}

func dedupeIPORecords(rows []map[string]any) ([]map[string]any, error) {
	byID := make(map[string]map[string]any, len(rows))
	for _, row := range rows {
		id := ipoRecordID(row)
		if id == "" {
			return nil, errors.New("IPO response contains a record without a stable identifier")
		}
		byID[id] = mergeRow(byID[id], row)
	}

	dedupedRows := make([]map[string]any, 0, len(byID))
	for _, row := range byID {
		dedupedRows = append(dedupedRows, row)
	}
	sortIPORecords(dedupedRows)
	return dedupedRows, nil
}

func fetchIPOCalendarRequest(ctx context.Context, key, endpoint, label string, query url.Values) ([]map[string]any, error) {
	const pageSize = 1000
	rows := make([]map[string]any, 0)
	for offset := 0; ; offset += pageSize {
		pageQuery := url.Values{}
		for name, values := range query {
			pageQuery[name] = append([]string(nil), values...)
		}
		pageQuery.Set("limit", strconv.Itoa(pageSize))
		pageQuery.Set("offset", strconv.Itoa(offset))
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"?"+pageQuery.Encode(), nil)
		if err != nil {
			return nil, fmt.Errorf("build %s request: %w", label, err)
		}
		req.Header.Set("X-Api-Key", key)
		req.Header.Set("Accept", "application/json")
		resp, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("send %s request: %w", label, err)
		}
		body, readErr := io.ReadAll(resp.Body)
		resp.Body.Close()
		if readErr != nil {
			return nil, fmt.Errorf("read %s response: %w", label, readErr)
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			message := strings.TrimSpace(string(body))
			if len(message) > 500 {
				message = message[:500]
			}
			return nil, &ipoCalendarHTTPError{status: resp.StatusCode, message: message}
		}

		var page []map[string]any
		if err := json.Unmarshal(body, &page); err != nil {
			return nil, fmt.Errorf("decode %s response: %w", label, err)
		}
		if page == nil {
			return nil, fmt.Errorf("%s response is not a JSON array", label)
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
