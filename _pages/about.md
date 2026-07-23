---
layout: default
title: About
permalink: /
nav: false
nav_order: 1
description: 星汉 Xinghan 的个人主页，记录学术兴趣、技术实践、作品与个人思考。
---

<link rel="stylesheet" href="{{ '/assets/css/xinghan.css' | relative_url }}">

<div class="xh-home">
  <section class="xh-hero" aria-labelledby="home-title">
    <div class="xh-hero-copy">
      <p class="xh-eyebrow">Academic · Technology · Reflection</p>
      <h1 id="home-title">在学术、技术与个人思考之间，<br>持续构建对世界的理解。</h1>
      <p class="xh-hero-lead">我关注大模型、Agents、博弈论与经济学，也记录学习、工程实践和仍未想清楚的问题。</p>
      <div class="xh-actions">
        <a class="xh-button" href="{{ '/projects/' | relative_url }}"><span>查看作品</span><span aria-hidden="true">→</span></a>
        <a class="xh-button xh-button--ghost" href="{{ '/blog/' | relative_url }}"><span>阅读思考</span><span aria-hidden="true">→</span></a>
      </div>
    </div>
    <figure class="xh-hero-figure">
      <img src="{{ '/assets/img/xinghan-galaxy.jpg' | relative_url }}" alt="明亮星系核心与粉色、金色尘埃带" width="1079" height="1079" loading="eager">
      <figcaption>图片由用户提供，原始来源待确认。</figcaption>
    </figure>
  </section>

  <section class="xh-section" aria-labelledby="identity-title">
    <div class="xh-section-heading">
      <h2 id="identity-title">About</h2>
    </div>
    <div class="xh-academic-snapshot">
      <span class="xh-academic-mark" aria-hidden="true">✦</span>
      <p>计算机相关专业本科生，曾取得年级第一。目前关注大模型、Agents、博弈论与经济学，也在参与 Agent 相关开发实践。</p>
    </div>
  </section>

  <section class="xh-section" aria-labelledby="projects-title">
    <div class="xh-section-heading">
      <h2 id="projects-title">Selected Projects</h2>
      <a href="{{ '/projects/' | relative_url }}">查看全部 <span aria-hidden="true">→</span></a>
    </div>
    {% assign featured_projects = site.projects | where: "home_featured", true | sort: "importance" %}
    <div class="xh-grid">
      {% for project in featured_projects limit: 2 %}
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
  </section>

  <section class="xh-section" aria-labelledby="thoughts-title">
    <div class="xh-section-heading">
      <h2 id="thoughts-title">Recent Thoughts</h2>
      <a href="{{ '/blog/' | relative_url }}">阅读全部 <span aria-hidden="true">→</span></a>
    </div>
    {% assign featured_posts = site.posts | where: "home_featured", true %}
    <div class="xh-thought-list">
      {% for post in featured_posts limit: 2 %}
        <a class="xh-thought" href="{{ post.url | relative_url }}">
          <div>
            <div class="xh-card-topline">
              <h3>{{ post.title }}</h3>
              <span class="xh-demo-badge">DEMO</span>
            </div>
            <p>{{ post.description }}</p>
          </div>
          <span class="xh-meta">{{ post.date | date: "%Y.%m.%d" }}</span>
          <span class="xh-arrow" aria-hidden="true">→</span>
        </a>
      {% endfor %}
    </div>
  </section>

  <section class="xh-section" aria-labelledby="academic-title">
    <div class="xh-section-heading">
      <h2 id="academic-title">Academic</h2>
      <a href="{{ '/academic/' | relative_url }}">了解更多 <span aria-hidden="true">→</span></a>
    </div>
    <div class="xh-academic-snapshot">
      <span class="xh-academic-mark" aria-hidden="true">A.</span>
      <p>保留学术表现的核心事实，同时不公开学校、精确专业、教育年份或 GPA。研究兴趣与课程方向会随着真实经历逐步补充。</p>
    </div>
  </section>

  <section class="xh-section" aria-labelledby="contact-title">
    <div class="xh-section-heading">
      <h2 id="contact-title">Contact</h2>
    </div>
    <a class="xh-contact" href="https://github.com/yuanxinghan2005" target="_blank" rel="noopener">
      <span>GitHub · @yuanxinghan2005</span>
      <span class="xh-arrow" aria-hidden="true">→</span>
    </a>
  </section>
</div>
