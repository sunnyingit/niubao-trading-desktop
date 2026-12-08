package server

import "testing"

func TestMatchMarketListTopflowAndLimits(t *testing.T) {
	part, days, side, ok := matchMarketList("近3日资金流入最多的前10股票有哪些")
	if !ok || part != "topflow" || days != "3" || side != "in" {
		t.Fatalf("inflow = %s %s %s ok=%v", part, days, side, ok)
	}
	part, days, side, ok = matchMarketList("这个问题明确由 market 回答。请调用 ask_analyst：analyst=market，question=今天流出前10。本轮只请这一位；其正文已展示给用户，不要总结或复述。")
	if !ok || part != "topflow" || days != "1" || side != "out" {
		t.Fatalf("wrapped outflow = %s %s %s ok=%v", part, days, side, ok)
	}
	part, _, _, ok = matchMarketList("涨停的股票有哪些")
	if !ok || part != "limits" {
		t.Fatalf("limits = %s ok=%v", part, ok)
	}
	if _, _, _, ok = matchMarketList("五粮液近3日资金为什么流入"); ok {
		t.Fatal("why-question must stay with the analyst")
	}
	if _, _, _, ok = matchMarketList("600519.SH 近3日流入前10吗"); ok {
		t.Fatal("named stock must stay with the analyst")
	}
	if _, _, _, ok = matchMarketList("今天涨停家数多少"); ok {
		t.Fatal("count question is mood, not the name list")
	}
}
