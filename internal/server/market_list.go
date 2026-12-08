package server

import (
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"go-harness/core/session"
)

var (
	askQuestionRe = regexp.MustCompile(`(?s)(?:question|回答)\s*[=：:]\s*(.+?)(?:。本轮只请这一位|$)`)
	nearDaysRe    = regexp.MustCompile(`近\s*(\d+)\s*`)
	stockCodeRe   = regexp.MustCompile(`\d{6}\.(?:SH|SZ|BJ)`)
)

// matchMarketList recognizes a pure list question: top inflow/outflow, or
// the limit-up / limit-down names. Anything that also asks why, or names a
// stock, stays on the analyst path.
func matchMarketList(raw string) (part, days, side string, ok bool) {
	q := strings.TrimSpace(raw)
	if m := askQuestionRe.FindStringSubmatch(q); len(m) == 2 {
		q = strings.TrimSpace(m[1])
	}
	if q == "" || stockCodeRe.MatchString(q) {
		return
	}
	if strings.Contains(q, "这只") || strings.Contains(q, "它的") || strings.Contains(q, "为什么") || strings.Contains(q, "怎么看") || strings.Contains(q, "意味着") {
		return
	}
	hasLimit := strings.Contains(q, "涨停") || strings.Contains(q, "跌停")
	hasFlow := strings.Contains(q, "流入") || strings.Contains(q, "流出")
	if hasLimit && hasFlow {
		return
	}
	if hasLimit {
		if strings.Contains(q, "家数") || strings.Contains(q, "炸板") || strings.Contains(q, "情绪") {
			return
		}
		if strings.Contains(q, "哪些") || strings.Contains(q, "名单") || strings.Contains(q, "有哪") || strings.Contains(q, "股票") {
			return "limits", "", "", true
		}
		return
	}
	if !hasFlow {
		return
	}
	if !strings.Contains(q, "前") && !strings.Contains(q, "最多") && !strings.Contains(q, "榜") && !strings.Contains(q, "哪些") {
		return
	}
	days = "1"
	if m := nearDaysRe.FindStringSubmatch(q); len(m) == 2 {
		n, _ := strconv.Atoi(m[1])
		days = snapFlowDays(n)
	}
	side = "both"
	in := strings.Contains(q, "流入")
	out := strings.Contains(q, "流出")
	if in && !out {
		side = "in"
	} else if out && !in {
		side = "out"
	}
	return "topflow", days, side, true
}

func snapFlowDays(n int) string {
	switch {
	case n <= 1:
		return "1"
	case n <= 3:
		return "3"
	case n <= 5:
		return "5"
	case n <= 10:
		return "10"
	case n <= 20:
		return "20"
	default:
		return "60"
	}
}

// fetchMarketList reads one already-computed board. Empty or failed reads
// return ok=false so the caller can fall back to the analyst.
func fetchMarketList(part, days, side string) (string, bool) {
	query := url.Values{}
	query.Set("part", part)
	if part == "topflow" {
		if days == "" {
			days = "1"
		}
		if side == "" {
			side = "both"
		}
		query.Set("days", days)
		query.Set("side", side)
	}
	path := "/api/v1/stocks/600519.SH/dimensions/market/reply?" + query.Encode()
	var payload map[string]any
	if err := stockGetJSONWithin(path, &payload, 20*time.Second); err != nil {
		return "", false
	}
	text := strings.TrimSpace(fmtSprint(payload["text"]))
	if text == "" || strings.Contains(text, "暂无") || strings.Contains(text, "没有取到") {
		return "", false
	}
	return text + marketListFollow(part, side), true
}

func marketListFollow(part, side string) string {
	var lines []string
	switch {
	case part == "limits":
		lines = []string{"今天跌停有哪些", "近3日净流入前10"}
	case side == "out":
		lines = []string{"近3日净流入前10", "今天涨停有哪些"}
	default:
		lines = []string{"近3日净流出前10", "今天涨停有哪些"}
	}
	return "\n\n可以接着问：\n- " + lines[0] + "\n- " + lines[1]
}

func fmtSprint(v any) string {
	s, _ := v.(string)
	return s
}

func (s *Server) recordDirectAnswer(sess *session.Session, question, answer string) {
	if sess == nil {
		return
	}
	sess.Append("turn/start", 0)
	sess.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: question}},
	}, session.WithSurfaceOp(session.AppendOp()))
	sess.Append("assistant/message", map[string]any{
		"message": session.Message{
			Role:    session.RoleAssistant,
			Content: []session.ContentBlock{{Kind: session.BlockText, Text: answer}},
		},
	}, session.WithSurfaceOp(session.AppendOp()))
	sess.Append("turn/end", 0)
	s.syncPersistence(sess)
}
