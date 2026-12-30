package main

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

const (
	narrativeRetentionDays         = 180
	narrativeMaxRequestsPerSecond  = 5
	narrativeMaxConcurrentRequests = 5
	narrativeMaxAttempts           = 5
)

func main() {
	eastern, err := time.LoadLocation("America/New_York")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := runNarratives(eastern); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

type narrativeDefinitionGroup struct {
	Category   string `json:"category"`
	Industries []struct {
		Industry  string `json:"industry"`
		Narrative string `json:"narrative"`
	} `json:"industries"`
}

type narrativeTopic struct {
	ID    string
	Query string
}

type narrativeSnapshot struct {
	Date      string              `json:"date"`
	Intervals map[string]*float64 `json:"intervals"`
}

type narrativeRSSItem struct {
	PubDate string `xml:"pubDate"`
}

type narrativeRSS struct {
	Channel struct {
		Items []narrativeRSSItem `xml:"item"`
	} `xml:"channel"`
}

type narrativeRateLimiter struct {
	mu     sync.Mutex
	starts []time.Time
}

func (limiter *narrativeRateLimiter) wait() {
	for {
		now := time.Now()
		limiter.mu.Lock()
		cutoff := now.Add(-time.Second)
		first := 0
		for first < len(limiter.starts) && !limiter.starts[first].After(cutoff) {
			first++
		}
		limiter.starts = limiter.starts[first:]
		if len(limiter.starts) < narrativeMaxRequestsPerSecond {
			limiter.starts = append(limiter.starts, now)
			limiter.mu.Unlock()
			return
		}
		waitFor := time.Until(limiter.starts[0].Add(time.Second))
		limiter.mu.Unlock()
		if waitFor < 20*time.Millisecond {
			waitFor = 20 * time.Millisecond
		}
		time.Sleep(waitFor)
	}
}

func runNarratives(eastern *time.Location) error {
	dataDirectory := filepath.Join("data", "industry-interval")
	narrativesPath := filepath.Join(dataDirectory, "industry-narratives.json")
	intervalsPath := filepath.Join(dataDirectory, "industry-narratives-interval.json")

	definitionsBytes, err := os.ReadFile(narrativesPath)
	if err != nil {
		return fmt.Errorf("read narrative definitions: %w", err)
	}
	var groups []narrativeDefinitionGroup
	if err := json.Unmarshal(definitionsBytes, &groups); err != nil {
		return fmt.Errorf("parse narrative definitions: %w", err)
	}
	topics := make([]narrativeTopic, 0)
	for _, group := range groups {
		for _, industry := range group.Industries {
			if strings.TrimSpace(industry.Narrative) == "" {
				continue
			}
			topics = append(topics, narrativeTopic{
				ID:    narrativeTopicID(group.Category, industry.Industry),
				Query: industry.Narrative,
			})
		}
	}
	if len(topics) == 0 {
		return errors.New("no narrative queries found")
	}

	var history []narrativeSnapshot
	if historyBytes, readErr := os.ReadFile(intervalsPath); readErr == nil {
		if err := json.Unmarshal(historyBytes, &history); err != nil {
			return fmt.Errorf("parse narrative interval history: %w", err)
		}
		validHistory := history[:0]
		for _, snapshot := range history {
			if snapshot.Intervals != nil {
				validHistory = append(validHistory, snapshot)
			}
		}
		history = validHistory
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return fmt.Errorf("read narrative interval history: %w", readErr)
	}

	now := time.Now()
	today := now.In(eastern).Format("2006-01-02")
	for _, snapshot := range history {
		if snapshot.Date == today {
			fmt.Printf("Narrative intervals already have a %s snapshot; no second fetch was made.\n", today)
			return nil
		}
	}
	fmt.Printf("Fetching %d Google News RSS narrative intervals for %s.\n", len(topics), today)

	limiter := &narrativeRateLimiter{}
	type result struct {
		id       string
		interval *float64
		err      error
	}
	jobs := make(chan narrativeTopic)
	results := make(chan result, len(topics))
	workerCount := narrativeMaxConcurrentRequests
	if workerCount > len(topics) {
		workerCount = len(topics)
	}
	var workers sync.WaitGroup
	for range workerCount {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for topic := range jobs {
				interval, err := fetchNarrativeInterval(topic.Query, now, limiter)
				results <- result{id: topic.ID, interval: interval, err: err}
			}
		}()
	}
	go func() {
		for _, topic := range topics {
			jobs <- topic
		}
		close(jobs)
		workers.Wait()
		close(results)
	}()

	intervals := make(map[string]*float64, len(topics))
	var fetchErrors []string
	for result := range results {
		if result.err != nil {
			fetchErrors = append(fetchErrors, fmt.Sprintf("%s: %v", result.id, result.err))
			continue
		}
		intervals[result.id] = result.interval
	}
	if len(fetchErrors) > 0 {
		return fmt.Errorf("%d narrative RSS requests failed: %s", len(fetchErrors), strings.Join(fetchErrors, "; "))
	}

	updated := make([]narrativeSnapshot, 0, len(history)+1)
	for _, snapshot := range history {
		if snapshot.Date != today {
			updated = append(updated, snapshot)
		}
	}
	updated = append(updated, narrativeSnapshot{Date: today, Intervals: intervals})
	if len(updated) > narrativeRetentionDays {
		updated = updated[len(updated)-narrativeRetentionDays:]
	}
	if err := atomicJSON(intervalsPath, updated); err != nil {
		return err
	}
	fmt.Printf("Saved average publication intervals for %d narratives; no article data was stored.\n", len(intervals))
	return nil
}

func narrativeTopicID(category, industry string) string {
	value := norm.NFKD.String(category + "-" + industry)
	var out strings.Builder
	separator := false
	for _, character := range value {
		if unicode.Is(unicode.Mn, character) {
			continue
		}
		character = unicode.ToLower(character)
		if character >= 'a' && character <= 'z' || character >= '0' && character <= '9' {
			if separator && out.Len() > 0 {
				out.WriteByte('-')
			}
			out.WriteRune(character)
			separator = false
		} else {
			separator = true
		}
	}
	return strings.Trim(out.String(), "-")
}

func fetchNarrativeInterval(query string, sampledAt time.Time, limiter *narrativeRateLimiter) (*float64, error) {
	endpoint, err := url.Parse("https://news.google.com/rss/search")
	if err != nil {
		return nil, err
	}
	params := endpoint.Query()
	params.Set("q", "("+query+") when:1d")
	params.Set("hl", "en-US")
	params.Set("gl", "US")
	params.Set("ceid", "US:en")
	endpoint.RawQuery = params.Encode()

	var lastErr error
	for attempt := 0; attempt < narrativeMaxAttempts; attempt++ {
		retryDelay := time.Duration(1<<attempt) * 2 * time.Second
		limiter.wait()
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		req, requestErr := http.NewRequestWithContext(ctx, http.MethodGet, endpoint.String(), nil)
		if requestErr != nil {
			cancel()
			return nil, requestErr
		}
		req.Header.Set("User-Agent", "Monitor Narrative Radar/1.0")
		response, requestErr := http.DefaultClient.Do(req)
		if requestErr != nil {
			lastErr = requestErr
		} else {
			if response.StatusCode == http.StatusTooManyRequests || response.StatusCode == http.StatusServiceUnavailable {
				if serverDelay := parseNarrativeRetryAfter(response.Header.Get("Retry-After"), time.Now()); serverDelay > retryDelay {
					retryDelay = serverDelay
				}
			}
			body, readErr := io.ReadAll(response.Body)
			response.Body.Close()
			if readErr != nil {
				lastErr = readErr
			} else if response.StatusCode < 200 || response.StatusCode >= 300 {
				lastErr = fmt.Errorf("Google News RSS returned %d", response.StatusCode)
			} else {
				var feed narrativeRSS
				if err := xml.Unmarshal(body, &feed); err != nil {
					lastErr = fmt.Errorf("parse Google News RSS: %w", err)
				} else {
					cancel()
					return averageNarrativeInterval(feed.Channel.Items, sampledAt), nil
				}
			}
		}
		cancel()
		if attempt+1 < narrativeMaxAttempts {
			if retryDelay > time.Minute {
				retryDelay = time.Minute
			}
			time.Sleep(retryDelay)
		}
	}
	return nil, lastErr
}

func parseNarrativeRetryAfter(value string, now time.Time) time.Duration {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0
	}
	if seconds, err := time.ParseDuration(value + "s"); err == nil && seconds > 0 {
		return seconds
	}
	if retryAt, err := http.ParseTime(value); err == nil && retryAt.After(now) {
		return retryAt.Sub(now)
	}
	return 0
}

func atomicJSON(path string, value any) error {
	encoded, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	temporaryPath := path + ".tmp"
	if err := os.WriteFile(temporaryPath, encoded, 0o644); err != nil {
		return err
	}
	return os.Rename(temporaryPath, path)
}

func averageNarrativeInterval(items []narrativeRSSItem, sampledAt time.Time) *float64 {
	cutoff := sampledAt.Add(-24 * time.Hour)
	var earliest, latest time.Time
	count := 0
	for _, item := range items {
		publishedAt, err := parseNarrativeDate(item.PubDate)
		if err != nil || publishedAt.Before(cutoff) || publishedAt.After(sampledAt) {
			continue
		}
		if count == 0 || publishedAt.Before(earliest) {
			earliest = publishedAt
		}
		if count == 0 || publishedAt.After(latest) {
			latest = publishedAt
		}
		count++
	}
	if count < 2 {
		return nil
	}
	minutes := latest.Sub(earliest).Minutes() / float64(count-1)
	rounded := math.Round(minutes*100) / 100
	return &rounded
}

func parseNarrativeDate(value string) (time.Time, error) {
	for _, layout := range []string{time.RFC1123Z, time.RFC1123, time.RFC822Z, time.RFC822, time.RFC3339} {
		if parsed, err := time.Parse(layout, value); err == nil {
			return parsed, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid RSS publication date %q", value)
}
