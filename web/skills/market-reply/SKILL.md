---
name: market-reply
description: >-
  大盘分析师追问时使用。按问题调用市场资金、国家队、市场板块、好不好做、日历、宏观分片。
  不替代开场用的 market-facts。不要调用 Tushare。
---

# 大盘追问

开场结论仍用 `market-facts`。用户追问时用 markdown 展开，不要输出开场 JSON；按问题选一个工具：

- 全市场个股净流入/净流出 Top：`fetch_market_topflow`（可传 days、side=in|out|both；不要叫主力）
- 市场资金（成交/宽基/两融）：`fetch_market_fund`
- 国家队：`fetch_market_team`
- 全市场板块轮动：`fetch_market_sector`（不是个股归属）
- 当天涨停股票、跌停股票名单：`fetch_market_limits`（名称和代码；不含 ST、北交所；不要编名字）
- 全市场在攻、当天爆发、在出、在跌、值得看：`fetch_market_sector`（带资金、热度、近 2 日；没有「和我相关」）
- 热门股票八个名单：`fetch_market_hot`（在攻龙头、大单入/出、加速入/出、V 型、连板入/出）
- 好不好做 / 宽度情绪 / 涨跌停家数：`fetch_market_mood`（没有名单）
- 日历：`fetch_market_cal`
- 宏观：`fetch_market_macro`

`ts_code` 可省略；不要填无关个股。数字只用返回的 text / facts。对用户可见正文不要写 `mk.` 编号。
末尾可写「可以接着问：」列表。
