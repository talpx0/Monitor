package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
	"google.golang.org/api/gmail/v1"
	"google.golang.org/api/googleapi"
	"google.golang.org/api/option"
)

const (
	gmailDataDir   = "data/gmail"
	gmailIndexPath = "data/gmail/index.json"
	gmailThreadsDir = "data/gmail/threads"
	gmailUser      = "me"
	gmailQuery     = "newer_than:3m"
)

type gmailIndex struct {
	Version   int                `json:"version"`
	Email     string             `json:"emailAddress,omitempty"`
	UpdatedAt string             `json:"updatedAt"`
	HistoryID uint64             `json:"historyId"`
	Query     string             `json:"query"`
	Messages  []gmailIndexRecord `json:"messages"`
}

type gmailIndexRecord struct {
	ID           string   `json:"id"`
	ThreadID     string   `json:"threadId,omitempty"`
	InternalDate int64    `json:"internalDate"`
	File         string   `json:"file"`
	SHA256       string   `json:"sha256"`
	Attachments  []string `json:"attachments,omitempty"`
}

func runGmail(args []string) error {
	if err := loadGmailDotEnv(".env.local"); err != nil {
		return err
	}
	flags := flag.NewFlagSet("gmail", flag.ContinueOnError)
	fullSync := flags.Bool("full-sync", false, "rebuild the local three-month Gmail archive")
	threadID := flags.String("thread-id", "", "sync only one Gmail thread by ID")
	if err := flags.Parse(args); err != nil {
		return err
	}

	clientID, err := requireEnv("GMAIL_CLIENT_ID")
	if err != nil {
		return err
	}
	clientSecret, err := requireEnv("GMAIL_CLIENT_SECRET")
	if err != nil {
		return err
	}
	refreshToken, err := requireEnv("GMAIL_REFRESH_TOKEN")
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Minute)
	defer cancel()
	oauthConfig := &oauth2.Config{ClientID: clientID, ClientSecret: clientSecret, Endpoint: google.Endpoint, Scopes: []string{gmail.GmailReadonlyScope}}
	tokenSource := oauthConfig.TokenSource(ctx, &oauth2.Token{RefreshToken: refreshToken})
	httpClient := oauth2.NewClient(ctx, tokenSource)
	service, err := gmail.NewService(ctx, option.WithHTTPClient(httpClient))
	if err != nil {
		return fmt.Errorf("create Gmail service: %w", err)
	}
	profile, err := service.Users.GetProfile(gmailUser).Context(ctx).Do()
	if err != nil {
		return fmt.Errorf("read Gmail profile: %w", err)
	}

	if err := os.MkdirAll(filepath.Join(gmailDataDir, "messages"), 0o755); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Join(gmailDataDir, "attachments"), 0o755); err != nil {
		return err
	}
	if *threadID != "" {
		if err := os.MkdirAll(gmailThreadsDir, 0o755); err != nil {
			return err
		}
		thread, err := service.Users.Threads.Get(gmailUser, *threadID).Format("full").Context(ctx).Do()
		if err != nil {
			return fmt.Errorf("read Gmail thread %s: %w", *threadID, err)
		}
		index := gmailIndex{Version: 1, Email: profile.EmailAddress, HistoryID: profile.HistoryId, Query: "thread:" + *threadID}
		for _, message := range thread.Messages {
			if message == nil {
				continue
			}
			if err := saveFullGmailMessage(ctx, httpClient, message.Id, time.Time{}, &index); err != nil {
				return err
			}
		}
		index.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
		threadIndexPath := filepath.Join(gmailThreadsDir, safeGmailPathPart(*threadID)+".json")
		if err := atomicJSON(threadIndexPath, index); err != nil {
			return fmt.Errorf("write Gmail thread archive: %w", err)
		}
		fmt.Printf("Gmail thread sync complete: %d messages (%s).\n", len(index.Messages), filepath.ToSlash(threadIndexPath))
		return nil
	}
	index, err := readGmailIndex(gmailIndexPath)
	if err != nil {
		return err
	}
	previousIndex := index
	previousIndex.Messages = append([]gmailIndexRecord(nil), index.Messages...)
	cutoff := time.Now().UTC().AddDate(0, -3, 0)
	if *fullSync || index.HistoryID == 0 {
		index = gmailIndex{Version: 1, Email: profile.EmailAddress, HistoryID: profile.HistoryId, Query: gmailQuery}
		if err := listRecentGmailMessages(ctx, service, httpClient, cutoff, &index); err != nil {
			return err
		}
	} else {
		index.Email = profile.EmailAddress
		index.Query = gmailQuery
		latest, err := syncGmailChanges(ctx, service, httpClient, index.HistoryID, cutoff, &index)
		if err != nil {
			if !gmailHistoryExpired(err) {
				return err
			}
			fmt.Println("Gmail history checkpoint expired; rebuilding the three-month archive.")
			index = gmailIndex{Version: 1, Email: profile.EmailAddress, HistoryID: profile.HistoryId, Query: gmailQuery}
			if err := listRecentGmailMessages(ctx, service, httpClient, cutoff, &index); err != nil {
				return err
			}
		} else if latest > index.HistoryID {
			index.HistoryID = latest
		}
	}
	if index.Version == 0 {
		index.Version = 1
	}
	if index.Messages == nil {
		index.Messages = []gmailIndexRecord{}
	}
	index.Email = profile.EmailAddress
	index.Query = gmailQuery
	if err := pruneExpiredGmail(cutoff, &index); err != nil {
		return err
	}
	sort.Slice(index.Messages, func(i, j int) bool { return index.Messages[i].InternalDate > index.Messages[j].InternalDate })
	if gmailIndexChanged(previousIndex, index) || index.UpdatedAt == "" {
		index.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	if err := atomicJSON(gmailIndexPath, index); err != nil {
		return fmt.Errorf("write Gmail index: %w", err)
	}
	fmt.Printf("Gmail sync complete: %d messages in the rolling three-calendar-month archive (%s).\n", len(index.Messages), filepath.ToSlash(gmailIndexPath))
	return nil
}

func listRecentGmailMessages(ctx context.Context, service *gmail.Service, client *http.Client, cutoff time.Time, index *gmailIndex) error {
	pageToken := ""
	for {
		call := service.Users.Messages.List(gmailUser).Q(gmailQuery).MaxResults(500).Context(ctx)
		if pageToken != "" {
			call.PageToken(pageToken)
		}
		page, err := call.Do()
		if err != nil {
			return fmt.Errorf("list Gmail messages: %w", err)
		}
		for _, listed := range page.Messages {
			if listed == nil || listed.Id == "" {
				continue
			}
			if err := saveFullGmailMessage(ctx, client, listed.Id, cutoff, index); err != nil {
				return err
			}
		}
		if page.NextPageToken == "" {
			return nil
		}
		pageToken = page.NextPageToken
	}
}

func syncGmailChanges(ctx context.Context, service *gmail.Service, client *http.Client, historyID uint64, cutoff time.Time, index *gmailIndex) (uint64, error) {
	pageToken := ""
	latest := historyID
	for {
		call := service.Users.History.List(gmailUser).StartHistoryId(historyID).HistoryTypes("messageAdded", "messageDeleted", "labelAdded", "labelRemoved").MaxResults(500).Context(ctx)
		if pageToken != "" {
			call.PageToken(pageToken)
		}
		page, err := call.Do()
		if err != nil {
			return 0, fmt.Errorf("read Gmail history after %d: %w", historyID, err)
		}
		if page.HistoryId > latest {
			latest = page.HistoryId
		}
		for _, record := range page.History {
			for _, change := range record.MessagesAdded {
				if change.Message != nil {
					if err := saveFullGmailMessage(ctx, client, change.Message.Id, cutoff, index); err != nil {
						return 0, err
					}
				}
			}
			for _, change := range record.LabelsAdded {
				if change.Message != nil {
					if err := saveFullGmailMessage(ctx, client, change.Message.Id, cutoff, index); err != nil {
						return 0, err
					}
				}
			}
			for _, change := range record.LabelsRemoved {
				if change.Message != nil {
					if err := saveFullGmailMessage(ctx, client, change.Message.Id, cutoff, index); err != nil {
						return 0, err
					}
				}
			}
			for _, change := range record.MessagesDeleted {
				if change.Message != nil {
					removeGmailRecord(change.Message.Id, index)
				}
			}
		}
		if page.NextPageToken == "" {
			return latest, nil
		}
		pageToken = page.NextPageToken
	}
}

func saveFullGmailMessage(ctx context.Context, client *http.Client, id string, cutoff time.Time, index *gmailIndex) error {
	if id == "" {
		return nil
	}
	endpoint := "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + url.PathEscape(id) + "?format=full"
	body, err := gmailRawGet(ctx, client, endpoint)
	if err != nil {
		if gmailNotFound(err) {
			removeGmailRecord(id, index)
			return nil
		}
		return fmt.Errorf("read complete Gmail message %s: %w", id, err)
	}
	var message gmail.Message
	if err := json.Unmarshal(body, &message); err != nil {
		return fmt.Errorf("decode Gmail message %s: %w", id, err)
	}
	if message.Id == "" {
		return fmt.Errorf("Gmail response for %s did not include an ID", id)
	}
	received := time.UnixMilli(message.InternalDate).UTC()
	if message.InternalDate == 0 || received.Before(cutoff) {
		removeGmailRecord(id, index)
		return nil
	}
	messagePath := filepath.ToSlash(filepath.Join("data/gmail/messages", safeGmailPathPart(message.Id)+".json"))
	if err := atomicBytes(messagePath, body); err != nil {
		return fmt.Errorf("store raw Gmail message %s: %w", id, err)
	}
	attachmentPaths := []string{}
	if message.Payload != nil {
		if err := storeGmailAttachments(ctx, client, message.Id, message.Payload, &attachmentPaths); err != nil {
			return err
		}
	}
	digest := sha256.Sum256(body)
	upsertGmailRecord(index, gmailIndexRecord{ID: message.Id, ThreadID: message.ThreadId, InternalDate: message.InternalDate, File: messagePath, SHA256: hex.EncodeToString(digest[:]), Attachments: attachmentPaths})
	return nil
}

func storeGmailAttachments(ctx context.Context, client *http.Client, messageID string, part *gmail.MessagePart, paths *[]string) error {
	if part == nil {
		return nil
	}
	if part.Body != nil && part.Body.AttachmentId != "" {
		attachmentID := part.Body.AttachmentId
		path := filepath.ToSlash(filepath.Join("data/gmail/attachments", safeGmailPathPart(messageID), safeGmailPathPart(attachmentID)+".json"))
		endpoint := "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + url.PathEscape(messageID) + "/attachments/" + url.PathEscape(attachmentID)
		body, err := gmailRawGet(ctx, client, endpoint)
		if err != nil {
			return fmt.Errorf("read Gmail attachment %s for message %s: %w", attachmentID, messageID, err)
		}
		if err := atomicBytes(path, body); err != nil {
			return fmt.Errorf("store Gmail attachment %s: %w", attachmentID, err)
		}
		*paths = append(*paths, path)
	}
	for _, child := range part.Parts {
		if err := storeGmailAttachments(ctx, client, messageID, child, paths); err != nil {
			return err
		}
	}
	return nil
}

func pruneExpiredGmail(cutoff time.Time, index *gmailIndex) error {
	kept := index.Messages[:0]
	for _, record := range index.Messages {
		if record.InternalDate == 0 || time.UnixMilli(record.InternalDate).UTC().Before(cutoff) {
			removeGmailFiles(record)
			continue
		}
		kept = append(kept, record)
	}
	index.Messages = kept
	if err := removeUnindexedGmailFiles(index); err != nil {
		return err
	}
	return nil
}

func removeUnindexedGmailFiles(index *gmailIndex) error {
	keep := make(map[string]struct{}, len(index.Messages)*2)
	for _, record := range index.Messages {
		keep[filepath.Clean(record.File)] = struct{}{}
		for _, path := range record.Attachments {
			keep[filepath.Clean(path)] = struct{}{}
		}
	}
	for _, pattern := range []string{"data/gmail/messages/*.json", "data/gmail/attachments/*/*.json"} {
		paths, err := filepath.Glob(pattern)
		if err != nil {
			return err
		}
		for _, path := range paths {
			if _, ok := keep[filepath.Clean(path)]; !ok {
				if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
					return err
				}
			}
		}
	}
	return nil
}

func gmailRawGet(ctx context.Context, client *http.Client, endpoint string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	response, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		return nil, err
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		var apiErr googleapi.Error
		if json.Unmarshal(body, &apiErr) == nil {
			apiErr.Code = response.StatusCode
			return nil, &apiErr
		}
		return nil, fmt.Errorf("Gmail API returned HTTP %d", response.StatusCode)
	}
	return body, nil
}

func readGmailIndex(path string) (gmailIndex, error) {
	body, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return gmailIndex{Version: 1, Messages: []gmailIndexRecord{}}, nil
	}
	if err != nil {
		return gmailIndex{}, err
	}
	var index gmailIndex
	if err := json.Unmarshal(body, &index); err != nil {
		return gmailIndex{}, fmt.Errorf("decode Gmail index: %w", err)
	}
	return index, nil
}

func upsertGmailRecord(index *gmailIndex, record gmailIndexRecord) {
	for i := range index.Messages {
		if index.Messages[i].ID == record.ID {
			index.Messages[i] = record
			return
		}
	}
	index.Messages = append(index.Messages, record)
}

func gmailIndexChanged(previous, current gmailIndex) bool {
	if previous.Version != current.Version || previous.Email != current.Email || previous.HistoryID != current.HistoryID || previous.Query != current.Query || len(previous.Messages) != len(current.Messages) {
		return true
	}
	previousMessages := append([]gmailIndexRecord(nil), previous.Messages...)
	currentMessages := append([]gmailIndexRecord(nil), current.Messages...)
	byID := func(messages []gmailIndexRecord) {
		sort.Slice(messages, func(i, j int) bool { return messages[i].ID < messages[j].ID })
	}
	byID(previousMessages)
	byID(currentMessages)
	previousJSON, _ := json.Marshal(previousMessages)
	currentJSON, _ := json.Marshal(currentMessages)
	return !bytes.Equal(previousJSON, currentJSON)
}

func removeGmailRecord(id string, index *gmailIndex) {
	for i := range index.Messages {
		if index.Messages[i].ID == id {
			removeGmailFiles(index.Messages[i])
			index.Messages = append(index.Messages[:i], index.Messages[i+1:]...)
			return
		}
	}
}

func removeGmailFiles(record gmailIndexRecord) {
	_ = os.Remove(record.File)
	for _, path := range record.Attachments {
		_ = os.Remove(path)
	}
	if len(record.Attachments) > 0 {
		_ = os.Remove(filepath.Dir(record.Attachments[0]))
	}
}

func atomicBytes(path string, body []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	temporary := path + ".tmp"
	if err := os.WriteFile(temporary, body, 0o644); err != nil {
		return err
	}
	return os.Rename(temporary, path)
}

var safeGmailPart = regexp.MustCompile(`[^A-Za-z0-9_-]+`)

func safeGmailPathPart(value string) string {
	value = safeGmailPart.ReplaceAllString(value, "_")
	if value == "" || value == "." || value == ".." {
		return "unknown"
	}
	return value
}

func gmailHistoryExpired(err error) bool {
	var apiErr *googleapi.Error
	return errors.As(err, &apiErr) && apiErr.Code == 404
}
func gmailNotFound(err error) bool {
	var apiErr *googleapi.Error
	return errors.As(err, &apiErr) && apiErr.Code == 404
}

// GoLand can use the ignored repository-root .env.local; CI environment always wins.
func loadGmailDotEnv(path string) error {
	file, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("open local Go environment file: %w", err)
	}
	defer file.Close()
	content, err := io.ReadAll(file)
	if err != nil {
		return fmt.Errorf("read local Go environment file: %w", err)
	}
	for lineNumber, line := range strings.Split(string(content), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			return fmt.Errorf("invalid assignment in %s at line %d", path, lineNumber+1)
		}
		key, value = strings.TrimSpace(key), strings.TrimSpace(value)
		if len(value) >= 2 && ((value[0] == '"' && value[len(value)-1] == '"') || (value[0] == '\'' && value[len(value)-1] == '\'')) {
			value = value[1 : len(value)-1]
		}
		if _, exists := os.LookupEnv(key); !exists {
			if err := os.Setenv(key, value); err != nil {
				return fmt.Errorf("set local Go environment variable %s: %w", key, err)
			}
		}
	}
	return nil
}
