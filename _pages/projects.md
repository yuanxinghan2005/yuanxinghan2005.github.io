---
layout: default
title: Projects
permalink: /projects/
description: 项目与实践作品。
nav: true
nav_order: 2
---

<link rel="stylesheet" href="{{ '/assets/css/xinghan.css' | relative_url }}">

<div class="xh-page">
  <header class="xh-page-header">
    <p class="xh-eyebrow">Works · Experiments · Systems</p>
    <h1>Projects</h1>
    <p>用于观察问题、构建系统与验证想法的实践记录。</p>
  </header>

  <p><a href="/math-map/">数学概念地图 ↗</a>　浏览数学定义、公式和配图，沿概念之间的引用继续探索。</p>

  <aside class="xh-demo-notice" role="note">以下内容由 Agent 生成，仅用于预览网站版式，不代表真实作品或个人观点。</aside>

{% assign sorted_projects = site.projects | sort: "importance" %}

  <div class="xh-projects-grid">
    {% for project in sorted_projects %}
      <a class="xh-project-card" href="{{ project.url | relative_url }}">
        <img src="{{ project.img | relative_url }}" alt="{{ project.title }} 的抽象 Demo 封面" width="1200" height="800" loading="lazy">
        <div class="xh-project-card__body">
          <div class="xh-card-topline">
            <h3>{{ project.title }}</h3>
            <span class="xh-demo-badge">DEMO</span>
          </div>
          <p>{{ project.description }}</p>
          <div class="xh-tags">
            {% for tag in project.tags %}<span class="xh-tag">{{ tag }}</span>{% endfor %}
          </div>
        </div>
      </a>
    {% endfor %}
  </div>
</div>
