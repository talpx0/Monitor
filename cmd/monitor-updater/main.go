package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var et *time.Location
var client = &http.Client{Timeout: 60 * time.Second}
var tickerPattern = regexp.MustCompile(`^[A-Z0-9][A-Z0-9.\-]*$`)

func init() {
	location, err := time.LoadLocation("America/New_York")
	if err == nil {
		et = location
	}
}

func main() {
	var err error
	et, err = time.LoadLocation("America/New_York")
	if err != nil { fatal(err) }
	if len(os.Args) < 2 { fatal(errors.New("usage: monitor-updater <earnings|prices|timeline|sec-tickers|ipo-calendar|gmail>")) }
	switch os.Args[1] {
	case "sec-tickers": err = runSecTickers()
	case "timeline": err = runTimeline()
	case "ipo-calendar": err = runIPOCalendar()
	case "prices": err = runPrices(os.Args[2:])
	case "earnings": err = runEarnings(os.Args[2:])
	case "gmail": err = runGmail(os.Args[2:])
	default: err = fmt.Errorf("unknown updater: %s", os.Args[1])
	}
	if err != nil { fatal(err) }
}

func fatal(err error) { fmt.Fprintln(os.Stderr, err); os.Exit(1) }
func requireEnv(name string) (string, error) { value := strings.TrimSpace(os.Getenv(name)); if value == "" { return "", fmt.Errorf("missing %s", name) }; return value, nil }
func jsonBytes(v any) ([]byte, error) { b, err := json.MarshalIndent(v, "", "  "); if err != nil { return nil, err }; return append(b, '\n'), nil }
func readJSON(path string, fallback any) (any, error) { b, err := os.ReadFile(path); if errors.Is(err, os.ErrNotExist) { return fallback, nil }; if err != nil { return nil, err }; var v any; if err := json.Unmarshal(b, &v); err != nil { return nil, err }; return v, nil }
func atomicJSON(path string, value any) error { b, err := jsonBytes(value); if err != nil { return err }; if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil { return err }; tmp := path+".tmp"; if err := os.WriteFile(tmp, b, 0644); err != nil { return err }; return os.Rename(tmp, path) }
func request(ctx context.Context, rawURL string, headers map[string]string) ([]byte, error) { req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil); if err != nil { return nil, err }; for k,v := range headers { req.Header.Set(k,v) }; resp, err := client.Do(req); if err != nil { return nil, err }; defer resp.Body.Close(); b, err := io.ReadAll(resp.Body); if err != nil { return nil, err }; if resp.StatusCode < 200 || resp.StatusCode >= 300 { return nil, fmt.Errorf("%s HTTP %d", mustHost(rawURL), resp.StatusCode) }; return b,nil }
func mustHost(raw string) string { u, err := url.Parse(raw); if err != nil { return "request" }; return u.Host }
func apiRequest(rawURL string, headers map[string]string) (any,error) { b,err:=request(context.Background(),rawURL,headers);if err!=nil{return nil,err};var v any;if err=json.Unmarshal(b,&v);err!=nil{return nil,err};return v,nil }
func obj(v any) map[string]any { m,_:=v.(map[string]any);return m }
func arr(v any) []any { a,_:=v.([]any);return a }
func str(v any) string { s,_:=v.(string);return s }
func num(v any) (float64,bool) { n,ok:=v.(float64);return n,ok&& !math.IsNaN(n)&&!math.IsInf(n,0) }
func truth(v any) bool { b,_:=v.(bool);return b }
func date(s string) (time.Time,bool) { t,err:=time.Parse("2006-01-02",s);return t,err==nil&&t.Format("2006-01-02")==s }
func day(t time.Time) string { return t.In(et).Format("2006-01-02") }
func shift(s string,n int) string { t,ok:=date(s);if !ok{return s};return t.AddDate(0,0,n).Format("2006-01-02") }
func todayET() string { return day(time.Now()) }
func validTicker(s string) bool { return tickerPattern.MatchString(strings.ToUpper(strings.TrimSpace(s))) }
func finite(v any) (float64,bool) { return num(v) }
func isReported(row map[string]any) bool { _,a:=finite(row["eps_actual"]);_,b:=finite(row["revenue_actual"]);return a||b }
func formatPercent(v any) any { n,ok:=finite(v);if !ok{return nil};return fmt.Sprintf("%.2f%%",n*100) }
func percentNumber(v any) any { s,ok:=v.(string);if !ok||!strings.HasSuffix(s,"%") { return v };n,e:=strconv.ParseFloat(strings.TrimSuffix(s,"%"),64);if e!=nil{return nil};return n/100 }

func runSecTickers() error {
	ua,err:=requireEnv("SEC_USER_AGENT");if err!=nil{return err};if !strings.Contains(ua,"@") { return errors.New("SEC_USER_AGENT must identify the application and include a contact email") }
	b,err:=downloadRetry("https://www.sec.gov/files/company_tickers_exchange.json",map[string]string{"User-Agent":ua,"Accept":"application/json"},4);if err!=nil{return err}
	var data map[string]any;if err=json.Unmarshal(b,&data);err!=nil{return fmt.Errorf("SEC JSON validation failed: %w",err)}
	fields:=arr(data["fields"]); rows:=arr(data["data"]);if len(fields)==0||len(rows)==0{return errors.New("SEC response requires non-empty fields and data arrays")}
	idx:=map[string]int{};for i,f:=range fields{idx[str(f)]=i};for _,k:=range []string{"cik","name","ticker","exchange"}{if _,ok:=idx[k];!ok{return fmt.Errorf("SEC response is missing %s",k)}}
	for i,r:=range rows{row:=arr(r);if len(row)<len(fields){return fmt.Errorf("invalid SEC record at data[%d]",i)};if _,ok:=num(row[idx["cik"]]);!ok||strings.TrimSpace(str(row[idx["name"]]))==""||strings.TrimSpace(str(row[idx["ticker"]]))==""{return fmt.Errorf("invalid CIK/name/ticker at data[%d]",i)}}
	path:="data/sec/sec-tickers.json";encoded,err:=jsonBytes(data);if err!=nil{return err};if old,e:=os.ReadFile(path);e==nil&&bytes.Equal(old,encoded){fmt.Printf("SEC mapping unchanged (%d records)\n",len(rows));return nil}
	if err=atomicJSON(path,data);err!=nil{return err};fmt.Printf("Wrote %d SEC mapping records\n",len(rows));return nil
}
func downloadRetry(raw string, headers map[string]string, attempts int) ([]byte,error) { var last error;for i:=0;i<attempts;i++{req,e:=http.NewRequest(http.MethodGet,raw,nil);if e!=nil{return nil,e};for k,v:=range headers{req.Header.Set(k,v)};resp,e:=client.Do(req);if e==nil{b,readErr:=io.ReadAll(resp.Body);resp.Body.Close();if readErr!=nil{e=readErr}else if resp.StatusCode>=200&&resp.StatusCode<300{return b,nil}else if resp.StatusCode!=408&&resp.StatusCode!=425&&resp.StatusCode!=429&&resp.StatusCode<500{return nil,fmt.Errorf("%s HTTP %d",mustHost(raw),resp.StatusCode)}else{e=fmt.Errorf("%s HTTP %d",mustHost(raw),resp.StatusCode)}};last=e;if i+1<attempts{time.Sleep(time.Duration(1<<i)*time.Second)}};return nil,fmt.Errorf("download failed after %d attempts: %w",attempts,last) }

func runTimeline() error {
	key,err:=requireEnv("API_NINJAS_KEY");if err!=nil{return err}
	compass,err:=apiRequest("https://compasseconomiccalendar.github.io/calendar.json",map[string]string{"Accept":"application/json"});if err!=nil{return err};events:=arr(obj(compass)["events"]);if len(events)==0{return errors.New("invalid or empty Compass calendar")}
	u,_:=url.Parse("https://api.api-ninjas.com/v1/companyevents?limit=100&sort=asc");corporate,err:=apiRequest(u.String(),map[string]string{"Accept":"application/json","X-Api-Key":key});if err!=nil{return err};companies:=arr(corporate);if companies==nil{return errors.New("invalid corporate events response")};if len(companies)==100{fmt.Fprintln(os.Stderr,"Result limit reached; more events may exist.")}
	if err=atomicJSON("data/timeline/macroeconomic.json",compass);err!=nil{return err};if err=atomicJSON("data/timeline/corporate-events.json",companies);err!=nil{return err};fmt.Println("Timeline updated successfully.");return nil
}

func authHeaders() (map[string]string,error) { key,e:=requireEnv("ALPACA_API_KEY");if e!=nil{return nil,e};secret,e:=requireEnv("ALPACA_API_SECRET");if e!=nil{return nil,e};return map[string]string{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret},nil }
func alpacaURL(base string, params url.Values) string { return base+"?"+params.Encode() }
func priceFreshness(args []string) (bool,error) { f:=flag.NewFlagSet("prices",flag.ContinueOnError);fresh:=f.Bool("if-fresh",false,"");minutes:=f.Float64("minutes",15,"");if e:=f.Parse(args);e!=nil{return false,e};if *minutes<0{return false,errors.New("invalid freshness interval")};v,e:=readJSON("data/reverse-earnings.json",map[string]any{});if e!=nil{return false,e};timestamp:=str(obj(v)["priceUpdatedAt"]);t,e:=time.Parse(time.RFC3339Nano,timestamp);ok:=*fresh&&e==nil&&!t.After(time.Now())&&time.Since(t)<time.Duration(*minutes*float64(time.Minute));if *fresh {if out:=os.Getenv("GITHUB_OUTPUT");out!=""{if e=os.WriteFile(out,[]byte(fmt.Sprintf("fresh=%t\n",ok)),0644);e!=nil{return false,e}};if ok{fmt.Println("Recent successful price update; skipping.")}else{fmt.Println("Prices are stale; continuing.")}};return ok,nil }
func runPrices(args []string) error {
	if len(args)>0&&args[0]=="--if-fresh" { _,e:=priceFreshness(args);return e }
	headers,err:=authHeaders();if err!=nil{return err};payload,err:=readJSON("data/reverse-earnings.json",nil);if err!=nil{return err};p:=obj(payload);rows:=arr(p["rows"]);if rows==nil{return errors.New("invalid reverse earnings JSON")}
	now:=time.Now();local:=now.In(et);minute:=local.Hour()*60+local.Minute();if minute<240||minute>1215{fmt.Println("Outside configured ET price-update window; no changes.");return nil}
	tickersSet:=map[string]bool{};for _,v:=range rows{r:=obj(v);ticker:=strings.ToUpper(str(r["ticker"]));close,_:=finite(r["price_reference_close"]);if validTicker(ticker)&&str(r["exchange"])!="OTC"&&str(r["price_reference_date"])!=""&&close>0{tickersSet[ticker]=true}}
	tickers:=make([]string,0,len(tickersSet));for t:=range tickersSet{tickers=append(tickers,t)};sort.Strings(tickers);bars:=map[string]map[string]any{}
	for i:=0;i<len(tickers);i+=1000{end:=i+1000;if end>len(tickers){end=len(tickers)};q:=url.Values{"symbols":{strings.Join(tickers[i:end],",")},"feed":{"iex"}};body,e:=apiRequest(alpacaURL("https://data.alpaca.markets/v2/stocks/bars/latest",q),headers);if e!=nil{return e};for symbol,bar:=range obj(obj(body)["bars"]){bars[symbol]=obj(bar)}}
	updated:=0;today:=day(now);nextRows:=make([]any,0,len(rows));for _,v:=range rows{r:=obj(v);b:=bars[str(r["ticker"])];ts,_:=time.Parse(time.RFC3339Nano,str(b["t"]));close,ok:=finite(b["c"]);ref,rok:=finite(r["price_reference_close"]);refDate:=str(r["price_reference_date"]);if b==nil||!ok||!rok||ref<=0||str(r["exchange"])=="OTC"||day(ts)!=today||now.Sub(ts)>30*time.Minute||ts.In(et).Hour()*60+ts.In(et).Minute()<240||ts.In(et).Hour()*60+ts.In(et).Minute()>1215{nextRows=append(nextRows,v);continue};r["price_reference_close"]=ref;r["price_change_since_earnings"]=fmt.Sprintf("%.2f%%",(close/ref-1)*100);r["price_as_of"]=ts.UTC().Format(time.RFC3339Nano);r["price_updated_at"]=now.UTC().Format(time.RFC3339Nano);r["price_basis"]="iex_split_adjusted";if refDate==""{nextRows=append(nextRows,v);continue};updated++;nextRows=append(nextRows,r)}
	if updated==0{fmt.Println("No fresh IEX bars; existing prices preserved.");return nil};p["priceUpdatedAt"]=now.UTC().Format(time.RFC3339Nano);p["rows"]=nextRows;if err=atomicJSON("data/reverse-earnings.json",p);err!=nil{return err};fmt.Printf("Updated intraday prices for %d earnings rows.\n",updated);return nil
}

func runEarnings(args []string) error {
	_, err := requireEnv("TRADYTICS_API_KEY"); if err != nil { return err }
	headers, err := authHeaders(); if err != nil { return err }
	today := todayET(); cutoff, start, end, asOf := shift(today,-120), shift(today,-14), monthEnd(shift(today,1)), shift(today,-1)
	stateAny, err := readJSON(".state/earning_state.json", map[string]any{"usageCount":float64(0),"next":cutoff,"through":shift(start,-1),"complete":false}); if err != nil { return err }; state := obj(stateAny)
	historyAny, err := readJSON("data/reverse-earnings.json", map[string]any{"rows":[]any{}}); if err != nil { return err }; upcomingAny, err := readJSON("data/upcoming-earnings.json", map[string]any{"rows":[]any{}}); if err != nil { return err }
	oldHistory, oldUpcoming := arr(obj(historyAny)["rows"]), arr(obj(upcomingAny)["rows"]); if oldHistory==nil||oldUpcoming==nil||!truth(state["complete"])&&str(state["next"])=="" { return errors.New("invalid existing earnings data/state") }
	rows:=map[string]map[string]any{}; for _,v:=range oldHistory { r:=obj(v); d:=str(r["earnings_date"]); if _,ok:=date(d);ok&&d>=cutoff&&d<=today&&str(r["ticker"])!=""&&isReported(r){r["price_change_since_earnings"]=percentNumber(r["price_change_since_earnings"]);r["earnings_open_gap"]=percentNumber(r["earnings_open_gap"]);rows[earningsKey(r)]=r} }
	active,inactive,err:=alpacaDirectory(headers);if err!=nil{return err}
	add:=func(in []map[string]any){for _,r:=range in{d:=str(r["earnings_date"]);if isReported(r)&&d>=cutoff&&d<=today{rows[earningsKey(r)]=mergeRow(rows[earningsKey(r)],r)}}}
	upcoming:=make([]map[string]any,0,len(oldUpcoming));for _,v:=range oldUpcoming{if r,ok:=v.(map[string]any);ok{upcoming=append(upcoming,r)}}
	if str(state["lastDaily"])!=today||contains(args,"--refresh") { recent,e:=fetchRange(start,end,state);if e!=nil{return e};add(recent);upcoming=nil;for _,r:=range recent{d:=str(r["earnings_date"]);if d>=today&&d<=end&&!isReported(r){r["exchange"]=mappedExchange(r,active,inactive,false);upcoming=append(upcoming,r)}} }
	next:=str(state["next"]);through:=str(state["through"]);if next<cutoff{next=cutoff};complete:=truth(state["complete"])||next>through
	for !complete { batchEnd:=shift(next,20);if batchEnd>through{batchEnd=through};batch,e:=fetchRange(next,batchEnd,state);if e!=nil{if strings.Contains(e.Error(),"Daily Tradytics request limit reached"){fmt.Println("Backfill paused at "+next);break};return e};add(batch);next=shift(batchEnd,1);complete=next>through }
	historical:=make([]map[string]any,0,len(rows));for _,r:=range rows{r["exchange"]=mappedExchange(r,active,inactive,true);historical=append(historical,r)}
	sort.Slice(historical,func(i,j int)bool{a,b:=historical[i],historical[j];if a["earnings_date"]!=b["earnings_date"]{return str(a["earnings_date"])>str(b["earnings_date"])};if a["ticker"]!=b["ticker"]{return str(a["ticker"])<str(b["ticker"])};return str(a["fiscal_period_end"])>str(b["fiscal_period_end"])})
	symbols:=historicalTickers(historical);actions:=map[string][]map[string]any{};if len(symbols)>0{actions,err=splitActions(symbols,shift(cutoff,-14),today,headers);if err!=nil{return err}}
	needs:=func(r map[string]any)bool{ref,ok:=date(str(r["price_reference_date"]));close,cok:=finite(r["price_reference_close"]);if !ok||!cok||close<=0{return true};for _,a:=range actions[str(r["ticker"]) ]{d,valid:=date(str(a["date"]));if valid&&d.After(ref)&&!d.After(mustDate(today))&&!containsAny(arr(r["price_reference_split_ids"]),str(a["id"])){return true}};return false}
	refRows:=[]map[string]any{};for _,r:=range historical{if needs(r){refRows=append(refRows,r)}};refTickers:=historicalTickers(refRows);prices:=map[string][]map[string]any{};if len(refTickers)>0{prices,err=bulkBars(refTickers,shift(cutoff,-14),asOf,1000,"iex",400*time.Millisecond,headers);if err!=nil{return err}}
	for _,r:=range historical { if !needs(r)||str(r["exchange"])=="OTC"{continue};reference:=referenceBar(str(r["earnings_date"]),prices[str(r["ticker"])]);if reference==nil{continue};applicable:=[]any{};for _,a:=range actions[str(r["ticker"]) ]{d,ok:=date(str(a["date"]));rd,_:=date(str(reference["date"]));if ok&&d.After(rd)&&!d.After(mustDate(today)){applicable=append(applicable,a["id"])}};r["price_reference_date"]=reference["date"];r["price_reference_close"]=reference["c"];r["price_reference_split_ids"]=applicable;r["price_basis"]="iex_split_adjusted";if _,ok:=finite(r["price_change_since_earnings"]);!ok{if current:=lastBar(prices[str(r["ticker"])],asOf);current!=nil{c,_:=finite(current["c"]);ref,_:=finite(reference["c"]);r["price_change_since_earnings"]=c/ref-1;r["price_as_of"]=current["date"]}} }
	filtered:=[]map[string]any{};for _,r:=range upcoming{d:=str(r["earnings_date"]);if d>=today&&d<=end{if _,ok:=rows[earningsKey(r)];!ok{filtered=append(filtered,r)}}}
	state["next"],state["complete"],state["lastDaily"]=next,complete,today;if err=atomicJSON(".state/earning_state.json",state);err!=nil{return err}
	published:=make([]any,0,len(historical));coverage:=0;for _,r:=range historical{r["price_change_since_earnings"]=formatPercent(r["price_change_since_earnings"]);r["earnings_open_gap"]=formatPercent(r["earnings_open_gap"]);if str(r["price_as_of"])!=""{coverage++};published=append(published,r)}
	reverse:=map[string]any{"source":"Tradytics / Alpaca","fetchedAt":time.Now().UTC().Format(time.RFC3339Nano),"rows":published};if pa:=str(obj(historyAny)["priceUpdatedAt"]);pa!=""{reverse["priceUpdatedAt"]=pa};up:=make([]any,0,len(filtered));for _,r:=range filtered{up=append(up,r)}
	if err=atomicJSON("data/reverse-earnings.json",reverse);err!=nil{return err};if err=atomicJSON("data/upcoming-earnings.json",map[string]any{"source":"Tradytics","fetchedAt":reverse["fetchedAt"],"rows":up});err!=nil{return err}
	fmt.Printf("Historical %d; upcoming %d; price coverage %d; backfill %v\n",len(historical),len(filtered),coverage,complete);return nil
}

func monthEnd(s string) string { t,ok:=date(s);if !ok{return s};return time.Date(t.Year(),t.Month()+1,0,0,0,0,0,time.UTC).Format("2006-01-02") }
func mustDate(s string) time.Time { t,_:=date(s);return t }
func contains(xs []string,s string)bool{for _,x:=range xs{if x==s{return true}};return false}
func containsAny(xs []any,s string)bool{for _,x:=range xs{if str(x)==s{return true}};return false}
func earningsKey(r map[string]any)string{return str(r["earnings_date"])+"|"+str(r["ticker"])+"|"+str(r["fiscal_period_end"])}
func mergeRow(old,in map[string]any)map[string]any{out:=map[string]any{};for k,v:=range old{out[k]=v};for k,v:=range in{if v!=nil&&v!=""{out[k]=v}else if _,ok:=out[k];!ok{out[k]=v}};return out}
func parseEarning(v any)map[string]any{m:=obj(v);ticker:=strings.ToUpper(strings.TrimSpace(str(m["symbol"])));d:=str(m["date"]);if ticker==""{return nil};if _,ok:=date(d);!ok{return nil};get:=func(k string)any{n,ok:=finite(m[k]);if !ok{return nil};return n};confirmed,ok:=m["confirmed"].(bool);var conf any;if ok{conf=confirmed};fiscal:=str(m["fiscal_period_end"]);if _,ok:=date(fiscal);!ok{fiscal=""};return map[string]any{"earnings_date":d,"ticker":ticker,"company_name":str(m["name"]),"exchange":"","session":str(m["timing"]),"eps_actual":get("eps_actual"),"eps_estimate":get("eps_estimate"),"revenue_actual":get("revenue_actual_usd"),"revenue_estimate":get("revenue_estimate_usd"),"market_cap":get("market_cap_usd"),"fiscal_period_end":fiscal,"confirmed":conf}}
func tradytics(from,to string,state map[string]any)([]map[string]any,error){out:=map[string]map[string]any{};seen:=map[string]bool{};cursor:="";for page:=0;page<12;page++{last,_:=num(state["lastRequest"]);wait:=15*time.Second-time.Since(time.UnixMilli(int64(last)));if wait>0{time.Sleep(wait)};utc:=time.Now().UTC().Format("2006-01-02");if str(state["usageDate"])!=utc{state["usageDate"],state["usageCount"]=utc,float64(0)};count,_:=num(state["usageCount"]);if count>=45{return nil,errors.New("Daily Tradytics request limit reached")};state["usageCount"],state["lastRequest"]=count+1,float64(time.Now().UnixMilli());if e:=atomicJSON(".state/earning_state.json",state);e!=nil{return nil,e};q:=url.Values{"from":{from},"to":{to},"limit":{"1000"}};if cursor!=""{q.Set("cursor",cursor)};key,e:=requireEnv("TRADYTICS_API_KEY");if e!=nil{return nil,e};body,e:=apiRequest("https://tradytics.com/api/public/v1/calendar/earnings?"+q.Encode(),map[string]string{"Authorization":"Bearer "+key});if e!=nil{return nil,e};m:=obj(body);records:=arr(m["data"]);if records==nil{return nil,errors.New("invalid Tradytics response")};for _,item:=range records{r:=parseEarning(item);if r!=nil&&str(r["earnings_date"])>=from&&str(r["earnings_date"])<=to{out[earningsKey(r)]=mergeRow(out[earningsKey(r)],r)}};next:=str(m["next_cursor"]);if m["next_cursor"]==nil{return mapValues(out),nil};if next==""||seen[next]{return nil,errors.New("repeated or invalid Tradytics cursor")};seen[next]=true;cursor=next};return nil,errors.New("Tradytics pagination limit reached")}
func mapValues(m map[string]map[string]any)[]map[string]any{out:=make([]map[string]any,0,len(m));for _,v:=range m{out=append(out,v)};return out}
func fetchRange(from,to string,state map[string]any)([]map[string]any,error){rows,e:=tradytics(from,to,state);if e==nil||!strings.Contains(e.Error(),"pagination limit")||from==to{return rows,e};a,b:=mustDate(from),mustDate(to);mid:=a.AddDate(0,0,int(b.Sub(a).Hours()/48)).Format("2006-01-02");left,e:=fetchRange(from,mid,state);if e!=nil{return nil,e};right,e:=fetchRange(shift(mid,1),to,state);return append(left,right...),e}
func alpacaDirectory(headers map[string]string)(map[string]map[string]bool,map[string]map[string]bool,error){v,e:=apiRequest("https://paper-api.alpaca.markets/v2/assets?asset_class=us_equity",headers);if e!=nil{return nil,nil,e};active,inactive:=map[string]map[string]bool{},map[string]map[string]bool{};for _,x:=range arr(v){m:=obj(x);ticker:=strings.ToUpper(strings.TrimSpace(str(m["symbol"])));ex:=exchangeName(str(m["exchange"]));status:=str(m["status"]);target:=active;if status=="inactive"{target=inactive}else if status!="active"{continue};if ticker!=""&&ex!=""{if target[ticker]==nil{target[ticker]=map[string]bool{}};target[ticker][ex]=true}};if !active["AAPL"]["NASDAQ"]||!active["IBM"]["NYSE"]{return nil,nil,errors.New("incomplete Alpaca directory")};return active,inactive,nil}
func exchangeName(s string)string{switch strings.ToUpper(strings.TrimSpace(s)){case "NASDAQ":return "NASDAQ";case "NYSE":return "NYSE";case "AMEX","NYSE AMERICAN","NYSEAMERICAN":return "NYSEAMERICAN";case "ARCA","NYSE ARCA","NYSEARCA":return "NYSEARCA";case "BATS","CBOE BZX":return "BATS";case "IEX":return "IEX";case "OTC":return "OTC";case "TXSE":return "TXSE"};return ""}
func mappedExchange(r map[string]any,active,inactive map[string]map[string]bool,historical bool)string{ticker:=str(r["ticker"]);if historical{if e:=exchangeName(str(r["exchange"]));e!=""{return e}};set:=map[string]bool{};for e:=range active[ticker]{set[e]=true};if historical{for e:=range inactive[ticker]{set[e]=true}};if len(set)!=1{return ""};for e:=range set{return e};return ""}
func historicalTickers(rows []map[string]any)[]string{set:=map[string]bool{};for _,r:=range rows{t:=strings.ToUpper(strings.TrimSpace(str(r["ticker"])));if str(r["exchange"])!="OTC"&&validTicker(t){set[t]=true}};out:=[]string{};for t:=range set{out=append(out,t)};sort.Strings(out);return out}
func referenceBar(earningsDate string,bars []map[string]any)map[string]any{var selected map[string]any;for _,b:=range bars{if str(b["date"])<earningsDate{if selected==nil||str(b["date"])>str(selected["date"]){selected=b}}};return selected}
func lastBar(bars []map[string]any,asOf string)map[string]any{var selected map[string]any;for _,b:=range bars{if str(b["date"])<=asOf&&(selected==nil||str(b["date"])>str(selected["date"])){selected=b}};return selected}
func bulkBars(symbols []string,start,end string,batch int,feed string,delay time.Duration,headers map[string]string)(map[string][]map[string]any,error){out:=map[string][]map[string]any{};last:=time.Time{};for i:=0;i<len(symbols);i+=batch{stop:=i+batch;if stop>len(symbols){stop=len(symbols)};token:="";seen:=map[string]bool{};for{if wait:=delay-time.Since(last);wait>0{time.Sleep(wait)};last=time.Now();q:=url.Values{"symbols":{strings.Join(symbols[i:stop],",")},"timeframe":{"1Day"},"start":{start},"end":{end},"limit":{"10000"},"feed":{feed},"adjustment":{"split"},"sort":{"asc"}};if token!=""{q.Set("page_token",token)};v,e:=apiRequest("https://data.alpaca.markets/v2/stocks/bars?"+q.Encode(),headers);if e!=nil{return nil,e};m:=obj(v);groups:=obj(m["bars"]);for ticker,items:=range groups{for _,item:=range arr(items){b:=obj(item);o,ok1:=finite(b["o"]);c,ok2:=finite(b["c"]);t,e:=time.Parse(time.RFC3339Nano,str(b["t"]));if !ok1||!ok2||e!=nil{continue};out[ticker]=append(out[ticker],map[string]any{"date":day(t),"o":o,"c":c})}};token=str(m["next_page_token"]);if m["next_page_token"]==nil||token==""{break};if seen[token]{return nil,errors.New("repeated Alpaca cursor")};seen[token]=true}};return out,nil}
func splitActions(symbols []string,start,end string,headers map[string]string)(map[string][]map[string]any,error){out:=map[string][]map[string]any{};last:=time.Time{};for i:=0;i<len(symbols);i+=1000{stop:=i+1000;if stop>len(symbols){stop=len(symbols)};token:="";seen:=map[string]bool{};for{if wait:=400*time.Millisecond-time.Since(last);wait>0{time.Sleep(wait)};last=time.Now();q:=url.Values{"symbols":{strings.Join(symbols[i:stop],",")},"types":{"forward_split,reverse_split,unit_split"},"start":{start},"end":{end},"limit":{"1000"},"sort":{"asc"}};if token!=""{q.Set("page_token",token)};v,e:=apiRequest("https://data.alpaca.markets/v1/corporate-actions?"+q.Encode(),headers);if e!=nil{return nil,e};m:=obj(v);groups:=obj(m["corporate_actions"]);for _,kind:=range []string{"forward_splits","reverse_splits","unit_splits"}{for _,item:=range arr(groups[kind]){a:=obj(item);d:=str(a["ex_date"]);if d==""{d=str(a["effective_date"])};if d==""{d=str(a["process_date"])};id:=str(a["id"]);if id==""{id=kind+":"+d};syms:=map[string]bool{};for _,field:=range []string{"symbol","old_symbol","source_symbol","new_symbol"}{if x:=str(a[field]);x!=""{syms[x]=true}};for ticker:=range syms{out[ticker]=append(out[ticker],map[string]any{"id":id,"date":d})}}};token=str(m["next_page_token"]);if token==""{break};if seen[token]{return nil,errors.New("repeated corporate-action cursor")};seen[token]=true}};return out,nil}
