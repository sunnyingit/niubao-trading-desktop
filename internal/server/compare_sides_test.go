package server

import "strings"
import "testing"

func TestParseCompareSides(t *testing.T) {
	got := parseCompareSides("财报,新闻")
	if len(got) != 2 || got[0].id != "finance" || got[1].id != "news" {
		t.Fatalf("sides = %+v", got)
	}
	if all := parseCompareSides(""); len(all) != 3 {
		t.Fatalf("default sides = %d", len(all))
	}
	if bad := parseCompareSides("资金"); len(bad) != 0 {
		t.Fatalf("unknown side = %+v", bad)
	}
	got = parseCompareSides("财报、新闻")
	if len(got) != 2 || got[0].id != "finance" || got[1].id != "news" {
		t.Fatalf("chinese sides = %+v", got)
	}
}

func TestFormatSideCompareTable(t *testing.T) {
	sides := []sideSpec{compareSides["finance"], compareSides["news"]}
	rows := [][]sideStock{{
		{code: "603986.SH", name: "兆易创新", facts: map[string]string{"ff.growth.q_rev_yoy": "12%"}},
		{code: "002371.SZ", name: "北方华创", facts: map[string]string{"ff.growth.q_rev_yoy": "-3%"}},
	}, {
		{code: "603986.SH", name: "兆易创新", news: []string{"回购进展"}},
		{code: "002371.SZ", name: "北方华创", news: []string{"订单公告"}},
	}}
	text := formatSideCompare(sides, []string{"603986.SH", "002371.SZ"}, rows)
	for _, want := range []string{"## 财报", "兆易创新", "12%", "-3%", "## 新闻", "回购进展", "订单公告"} {
		if !strings.Contains(text, want) {
			t.Fatalf("missing %q in\n%s", want, text)
		}
	}
}
