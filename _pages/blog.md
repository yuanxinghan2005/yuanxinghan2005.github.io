---
layout: default
title: Blog
permalink: /blog/
description: 仍在形成中的观察、问题与思考。
nav: true
nav_order: 3
pagination:
  enabled: false
---

<link rel="stylesheet" href="{{ '/assets/css/xinghan.css' | relative_url }}">

<div class="xh-page">
  <header class="xh-page-header">
    <p class="xh-eyebrow">Notes · Questions · Reflections</p>
    <h1>Blog</h1>
    <p>记录尚未完全想清楚、但值得继续追问的问题。可以使用页面顶部的搜索入口快速查找内容。</p>
  </header>

  <aside class="xh-demo-notice" role="note">以下内容由 Agent 生成，仅用于预览网站版式，不代表真实作品或个人观点。</aside>

  <div class="xh-blog-list">
    {% for post in site.posts %}
      <a class="xh-blog-row" href="{{ post.url | relative_url }}">
        <div>
          <h2>{{ post.title }}</h2>
          <p>{{ post.description }}</p>
          <div class="xh-tags">
            {% for tag in post.tags %}<span class="xh-tag">{{ tag }}</span>{% endfor %}
          </div>
        </div>
        <div class="xh-blog-row__meta">
          <span class="xh-demo-badge">DEMO</span>
          <span class="xh-meta">{{ post.date | date: "%Y.%m.%d" }}</span>
        </div>
      </a>
    {% endfor %}
  </div>
</div>
