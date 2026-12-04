package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
	"sync"

	coretools "go-harness/core/tools"
)

// Side-by-side facts for 财报 / 基本面 / 新闻. The orchestrator should use this
// instead of asking each analyst once per stock.

type compareFact struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Group string `json:"group"`
	Text  string `json:"text"`
}

type factSheet struct {
	TSCode      string        `json:"ts_code"`
	StockName   string        `json:"stock_name"`
	Facts       []compareFact `json:"facts"`
	ReviewState string        `json:"review_state"`
	ReviewError string        `json:"review_error"`
}

type sideSpec struct {
	id, title string
	rows      []struct{ id, label string }
	news      bool
}

var compareSides = map[string]sideSpec{
	"finance": {
		id: "finance", title: "财报",
		rows: []struct{ id, label string }{
			{"ff.growth.q_rev_yoy", "单季营收同比"},
			{"ff.growth.q_np_yoy", "单季归母同比"},
			{"ff.growth.q_ded_yoy", "单季扣非同比"},
			{"ff.quality.ded_to_np", "扣非占归母"},
			{"ff.cash.ocf_to_np", "经营现金流占归母"},
			{"ff.margin.gm_yoy", "毛利率同比"},
		},
	},
	"fundamental": {
		id: "fundamental", title: "基本面",
		rows: []struct{ id, label string }{
			{"fd.biz_top", "最大业务"},
			{"fd.metric", "估值指标"},
			{"fd.value", "当前估值"},
			{"fd.pctile_5y", "五年分位"},
			{"fd.vs_peer", "相对同行"},
			{"fd.q_weakest", "最弱质地"},
		},
	},
	"news": {id: "news", title: "新闻", news: true},
}

func splitLoose(raw string) []string {
	raw = strings.NewReplacer("，", ",", "、", ",", "；", ",", ";", ",", "\n", ",", " ", ",").Replace(raw)
	return strings.Split(raw, ",")
}

func parseCompareSides(raw string) []sideSpec {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "<nil>" {
		return []sideSpec{compareSides["finance"], compareSides["fundamental"], compareSides["news"]}
	}
	var out []sideSpec
	seen := map[string]bool{}
	for _, part := range splitLoose(raw) {
		key := strings.ToLower(strings.TrimSpace(part))
		switch key {
		case "财报":
			key = "finance"
		case "基本面":
			key = "fundamental"
		case "新闻":
			key = "news"
		}
		spec, ok := compareSides[key]
		if !ok || seen[spec.id] {
			continue
		}
		seen[spec.id] = true
		out = append(out, spec)
	}
	return out
}

func (s *Server) loadFactSheet(ctx context.Context, analystID, code string) (factSheet, error) {
	var sheet factSheet
	cfg, err := loadAgent(analystID)
	if err != nil {
		return sheet, err
	}
	script, err := factsScript()
	if err != nil {
		return sheet, err
	}
	pythonBin := ""
	if s.pythonEnv != nil {
		pythonBin = s.pythonEnv.PythonPath
	}
	if pythonBin == "" {
		return sheet, fmt.Errorf("python 还没有准备好")
	}
	cmd := exec.CommandContext(ctx, pythonBin, script, code)
	cmd.Env = factsEnv(cfg)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		captured := strings.TrimSpace(stderr.String())
		if captured == "" {
			captured = strings.TrimSpace(stdout.String())
		}
		if captured == "" {
			return sheet, fmt.Errorf("读取%s失败: %v", cfg.Name, err)
		}
		return sheet, fmt.Errorf("读取%s失败: %s", cfg.Name, clipRunes(captured, 180))
	}
	if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &sheet); err != nil {
		return sheet, fmt.Errorf("%s 的事实不是可用 JSON", cfg.Name)
	}
	if sheet.TSCode == "" {
		sheet.TSCode = code
	}
	return sheet, nil
}

type sideStock struct {
	code, name string
	err        error
	facts      map[string]string
	news       []string
}

func (s *Server) toolCompareStockSides() coretools.ToolDefinition {
	return coretools.ToolDefinition{
		Name: "compare_stock_sides",
		Description: "一次对比 2～6 只股票的财报、基本面或新闻事实，并排成表。" +
			"sides 用逗号分隔：finance（财报）、fundamental（基本面）、news（新闻）；不传就三边都比。" +
			"codes 用逗号分隔的 ts_code。用户要对比多只股票的财报、估值、主营、质地或新闻时用它，" +
			"不要对每只股票各请一遍分析师。资金流对比不要用这个工具。",
		Parameters: coretools.ParameterSchema{
			"codes": {ValueSchema: coretools.ValueSchema{Kind: coretools.KindString, Description: "逗号分隔代码，如 603986.SH,002371.SZ"}, Required: true},
			"sides": {ValueSchema: coretools.ValueSchema{Kind: coretools.KindString, Description: "finance,fundamental,news 的组合；可写中文 财报,基本面,新闻。空则三边都比"}},
		},
		Output:            coretools.Output{Schema: coretools.ValueSchema{Kind: coretools.KindString}, Render: renderStringResult},
		TimeoutMs:         180_000,
		IsConcurrencySafe: func(map[string]any) bool { return true },
		Execute: func(ctx context.Context, args map[string]any, run *coretools.RunContext) (any, error) {
			codes := splitCodes(strings.Join(splitLoose(fmt.Sprint(args["codes"])), ","))
			if len(codes) < 2 {
				return "至少要两只股票才有对比意义。请先 search_stock 拿到代码。", nil
			}
			if len(codes) > 6 {
				codes = codes[:6]
			}
			sides := parseCompareSides(fmt.Sprint(args["sides"]))
			if len(sides) == 0 {
				return "sides 只能是 finance、fundamental、news（或财报、基本面、新闻）。", nil
			}
			rows := make([][]sideStock, len(sides))
			for si := range sides {
				rows[si] = make([]sideStock, len(codes))
			}
			var wg sync.WaitGroup
			for si, side := range sides {
				for i, code := range codes {
					wg.Add(1)
					go func(si, i int, side sideSpec, code string) {
						defer wg.Done()
						sheet, err := s.loadFactSheet(ctx, side.id, code)
						row := sideStock{code: code, facts: map[string]string{}}
						if err != nil {
							row.err = err
							rows[si][i] = row
							return
						}
						row.name = sheet.StockName
						if row.name == "" {
							row.name = s.lookupName(code)
						}
						if row.name == "" {
							row.name = code
						}
						for _, f := range sheet.Facts {
							if strings.TrimSpace(f.Text) != "" {
								row.facts[f.ID] = strings.TrimSpace(f.Text)
							}
							if side.news && f.Group == "新闻" && len(row.news) < 3 {
								bit := strings.TrimSpace(f.Label)
								if bit == "" {
									bit = strings.TrimSpace(f.Text)
								}
								if bit != "" {
									row.news = append(row.news, clipRunes(bit, 36))
								}
							}
						}
						if len(row.facts) == 0 && len(row.news) == 0 {
							switch {
							case sheet.ReviewState == "computing":
								row.err = fmt.Errorf("还在整理")
							case strings.TrimSpace(sheet.ReviewError) != "":
								row.err = fmt.Errorf("%s", clipRunes(sheet.ReviewError, 80))
							default:
								row.err = fmt.Errorf("没有可用事实")
							}
						}
						rows[si][i] = row
					}(si, i, side, code)
				}
			}
			wg.Wait()
			text := formatSideCompare(sides, codes, rows)
			s.stashCard(callIDOf(run), map[string]any{"kind": "compare", "items": sideCompareItems(sides, rows)})
			return text, nil
		},
	}
}

func formatSideCompare(sides []sideSpec, codes []string, rows [][]sideStock) string {
	var b strings.Builder
	b.WriteString("多票对比（数字只来自已取到的事实，空的写成 —）\n")
	anyOK := false
	for si, side := range sides {
		b.WriteString("\n## " + side.title + "\n")
		heads := make([]string, len(codes))
		ok := 0
		for i := range codes {
			r := rows[si][i]
			if r.err != nil {
				heads[i] = r.code + "（没取到）"
				continue
			}
			ok++
			anyOK = true
			heads[i] = r.name + " " + r.code
		}
		if ok == 0 {
			b.WriteString("这几只的" + side.title + "都没有取到。\n")
			continue
		}
		if side.news {
			for i := range codes {
				r := rows[si][i]
				if r.err != nil {
					fmt.Fprintf(&b, "- %s：没取到\n", heads[i])
					continue
				}
				line := "近期没有整理出新闻"
				if len(r.news) > 0 {
					line = strings.Join(r.news, "；")
				}
				fmt.Fprintf(&b, "- %s：%s\n", heads[i], sanitizeCell(line))
			}
			continue
		}
		b.WriteString("| 项目 |")
		for _, h := range heads {
			b.WriteString(" " + sanitizeCell(h) + " |")
		}
		b.WriteString("\n| --- |")
		for range heads {
			b.WriteString(" --- |")
		}
		b.WriteString("\n")
		wrote := 0
		for _, spec := range side.rows {
			vals := make([]string, len(codes))
			empty := true
			for i := range codes {
				r := rows[si][i]
				if r.err != nil {
					vals[i] = "—"
					continue
				}
				text := r.facts[spec.id]
				if text == "" {
					vals[i] = "—"
					continue
				}
				empty = false
				vals[i] = clipRunes(sanitizeCell(text), 42)
			}
			if empty {
				continue
			}
			wrote++
			b.WriteString("| " + spec.label + " |")
			for _, v := range vals {
				b.WriteString(" " + v + " |")
			}
			b.WriteString("\n")
		}
		if wrote == 0 {
			b.WriteString("取到了事实，但这几项对比字段是空的。\n")
		}
	}
	if !anyOK {
		var names []string
		for _, side := range sides {
			names = append(names, side.title)
		}
		return "这几只股票的" + strings.Join(names, "、") + "都没有取到。请换代码或稍后再比。"
	}
	return strings.TrimSpace(b.String())
}

func sideCompareItems(sides []sideSpec, rows [][]sideStock) []map[string]any {
	var items []map[string]any
	if len(rows) == 0 {
		return items
	}
	for i := range rows[0] {
		name, code := "", ""
		var bits []string
		for si, side := range sides {
			r := rows[si][i]
			if code == "" {
				code = r.code
			}
			if name == "" && r.name != "" {
				name = r.name
			}
			if r.err != nil {
				bits = append(bits, side.title+"没取到")
				continue
			}
			if side.news && len(r.news) > 0 {
				bits = append(bits, r.news[0])
				continue
			}
			for _, spec := range side.rows {
				if t := r.facts[spec.id]; t != "" {
					bits = append(bits, spec.label+" "+clipRunes(t, 18))
					break
				}
			}
		}
		items = append(items, map[string]any{
			"code": code, "name": name, "title": strings.Join(bits, "；"), "why": "", "action": "",
		})
	}
	return items
}

func sanitizeCell(s string) string {
	s = strings.ReplaceAll(s, "|", "/")
	s = strings.ReplaceAll(s, "\n", " ")
	return strings.Join(strings.Fields(s), " ")
}
