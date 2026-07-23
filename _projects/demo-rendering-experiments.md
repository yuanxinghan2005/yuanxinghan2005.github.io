---
layout: page
title: Rendering Experiments
permalink: /projects/demo-rendering-experiments/
description: 围绕光线传播、几何与图像表达的一组渲染实验概念。
img: /assets/img/demo/rendering-experiments.jpg
importance: 2
category: demo
tags: [图形学, 渲染, 可视化]
demo: true
home_featured: true
sitemap: false
robots: noindex, nofollow
related_publications: false
---

<link rel="stylesheet" href="{{ '/assets/css/xinghan.css' | relative_url }}">

<aside class="xh-demo-notice" role="note">以下内容由 Agent 生成，仅用于预览网站版式，不代表真实作品或个人观点。</aside>

<img class="xh-detail-cover" src="{{ '/assets/img/demo/rendering-experiments.jpg' | relative_url }}" alt="Rendering Experiments 抽象 Demo 封面" width="1200" height="800">

<div class="xh-project-meta">
  <span class="xh-demo-badge">DEMO</span>
  <span class="xh-tag">图形学</span>
  <span class="xh-tag">渲染</span>
  <span class="xh-tag">可视化</span>
</div>

## 从一条光线开始

这个 Demo 用一个极小的路径追踪实验展示作品页如何容纳技术动机、方法与结果。重点不是伪造一个完成项目，而是预览未来真实实验的叙述方式。

<div class="xh-code-window"><code>ray = camera.sample(pixel)
radiance = trace(ray, scene)
framebuffer.accumulate(pixel, radiance)</code></div>

## 可以继续补充的证据

- 渲染结果与参数对照
- 性能测量和误差来源
- 关键实现片段
- 对失败实验的解释

<div class="xh-callout">
  真实项目上线时，这里应优先出现可复现代码、图像对照和测量方法，而不是宽泛的自我评价。
</div>
