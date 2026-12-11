package server

import (
	"strings"
	"testing"

	"go-harness/core/session"
)

func TestSessionTitleUsesFirstUserQuestion(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "帮我写一份本周周报"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	if got != "帮我写一份本周周报" {
		t.Fatalf("title = %q", got)
	}
}

func TestSessionTitleStripsSkillWrapAndTruncates(t *testing.T) {
	s := session.New("s1", session.Header{})
	wrapped := "请先调用 load_skill 工具，参数 name 为 \"pptx\"。必须先加载该技能并严格按其指令完成任务，不要跳过 load_skill。\n\n用户任务：\n" +
		"根据这份材料做一版面向投资人的融资路演PPT，要把市场、产品、团队和财务全部讲清楚"
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: wrapped}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	if strings.Contains(got, "load_skill") {
		t.Fatalf("skill wrap leaked into title: %q", got)
	}
	if !strings.HasPrefix(got, "根据这份材料") {
		t.Fatalf("title = %q, want the user task", got)
	}
	if !strings.HasSuffix(got, "…") {
		t.Fatalf("long title should be truncated: %q", got)
	}
}

func TestSessionTitleSkipsToolResultOnlyUserTurns(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("tool/result", map[string]any{"message": session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockToolResult, Text: "ok"}},
	}}, session.WithSurfaceOp(session.AppendOp()))
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "真正的问题"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionTitle(s); got != "真正的问题" {
		t.Fatalf("title = %q", got)
	}
}

func TestSessionQuestionCountSkipsToolResults(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "第一问"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	s.Append("tool/result", map[string]any{"message": session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockToolResult, CallID: "c1", Text: "ok"}},
	}}, session.WithSurfaceOp(session.AppendOp()))
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "第二问"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionQuestionCount(s); got != 2 {
		t.Fatalf("questionCount = %d, want 2", got)
	}
}

func TestSessionTitleEmptySession(t *testing.T) {
	if got := sessionTitle(session.New("s1", session.Header{})); got != "" {
		t.Fatalf("empty session title = %q", got)
	}
}

func TestSessionTitleLeadsScheduledAskWithStock(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: scheduledAskTitlePrefix + "午前看一眼 · 招商银行\n\n今天有没有新公告？"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	want := "招商银行 · 午前看一眼"
	if got != want {
		t.Fatalf("title = %q, want %q", got, want)
	}
}

func TestSessionTitleLeadsScheduledAnalyzeWithStock(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: scheduledAnalyzeTitlePrefix + "午后再分析 · 招商银行\n\n按固定流程重新分析这只股票。"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionTitle(s); got != "招商银行 · 午后再分析" {
		t.Fatalf("title = %q", got)
	}
}

func TestSessionTitleLeadsScheduledMarketBrief(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: scheduledMarketTitlePrefix + "收盘复盘 · 市场\n\n收盘后复盘当日行情。"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionTitle(s); got != "市场 · 收盘复盘" {
		t.Fatalf("title = %q", got)
	}
}

func TestSessionTitleSkipsUploadedFileNotice(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role: session.RoleUser,
		Content: []session.ContentBlock{{
			Kind: session.BlockText,
			Text: `[Uploaded file] 周报.xlsx (1200 bytes). This is the file just uploaded — use exactly this path for "the file I uploaded"; don't process other files in the workspace unless asked.`,
		}},
	}, session.WithSurfaceOp(session.AppendOp()))
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "根据这个表写周报"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionTitle(s); got != "根据这个表写周报" {
		t.Fatalf("title = %q, want the real question", got)
	}
	if got := sessionQuestionCount(s); got != 1 {
		t.Fatalf("questionCount = %d, want 1 (upload notice is not a question)", got)
	}
}

func TestSessionTitleFallsBackToUploadedFilename(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role: session.RoleUser,
		Content: []session.ContentBlock{{
			Kind: session.BlockText,
			Text: `[Uploaded file] reports/周报.xlsx (1200 bytes). This is the file just uploaded — use exactly this path for "the file I uploaded"; don't process other files in the workspace unless asked.`,
		}},
	}, session.WithSurfaceOp(session.AppendOp()))
	if got := sessionTitle(s); got != "周报.xlsx" {
		t.Fatalf("title = %q, want the filename without the upload boilerplate", got)
	}
}

func TestSessionTitleStripsAskAnalystWrap(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "请调用 ask_analyst：analyst=volume_flow，ts_code=002428.SZ，question=近3日大资金是进还是出。本轮只请这一位；其正文已展示给用户，不要总结或复述，最多一句极短收束或只补「可以接着问」。"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	if strings.Contains(got, "ask_analyst") || strings.Contains(got, "请调用") {
		t.Fatalf("orchestration cue leaked into title: %q", got)
	}
	if got != "近3日大资金是进还是出" {
		t.Fatalf("title = %q, want the human question", got)
	}
}

func TestSessionTitleStripsPreferAskAnalystWrap(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role:    session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "【带上：云南锗业】请优先调用 ask_analyst：analyst=news，回答：近3日有没有新公告"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	if got != "近3日有没有新公告" {
		t.Fatalf("title = %q", got)
	}
}

func TestSessionTitleStripsExplicitAnalystCue(t *testing.T) {
	s := session.New("s1", session.Header{})
	s.Append("user/message", session.Message{
		Role: session.RoleUser,
		Content: []session.ContentBlock{{Kind: session.BlockText, Text: "这个问题明确由 market 回答。请调用 ask_analyst：analyst=market，question=大盘复盘报告。本轮只请这一位；其正文已展示给用户，不要总结或复述，最多一句极短收束或只补「可以接着问」。"}},
	}, session.WithSurfaceOp(session.AppendOp()))
	got := sessionTitle(s)
	if strings.Contains(got, "ask_analyst") || strings.Contains(got, "明确由") {
		t.Fatalf("orchestration cue leaked into title: %q", got)
	}
	if got != "大盘复盘报告" {
		t.Fatalf("title = %q, want the human question", got)
	}
}
