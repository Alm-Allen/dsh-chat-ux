/**
 * 聊天区样式。写成纯文本是因为 client bundle 必须单文件自包含，DSH 的 client 模块加载器不提供资源 URL。
 *
 * ALL_CSS 是注入的那一张表：下面这份聊天区规则，再加上调色板、数字滚动、程序行数量、卡片、插入符、
 * 文件变更行、折叠体入场与输入框滚动条那几份各自的 *-styles.ts
 */
import {SEND_FLIGHT_CSS} from "./chat/send-flight/send-flight-styles"
import {CARET_MOTION_CSS} from "./chat/caret/caret-motion-styles"
import {RAMP_TONE_CSS} from "./chat/ramp"
import {REEL_CSS} from "./chat/reel/reel-styles"
import {PROGRAM_COUNT_CSS} from "./chat/program-count/program-count-styles"
import {CARD_CSS} from "./settings/config-card-styles"
import {CACHE_HIT_CSS} from "./chat/cache-hit/cache-hit-styles"
import {COMPOSER_SCROLL_CSS} from "./chat/composer-scroll/composer-scroll-styles"
import {CONTEXT_METER_CSS} from "./chat/context-meter/context-meter-styles"
import {FILE_MUTATION_CSS} from "./chat/file-mutation/file-mutation-styles"
import {FOLLOW_PROBE_CSS} from "./chat/follow/follow-probe-styles"
import {FOLD_MOTION_CSS} from "./chat/fold/fold-motion-styles"
import {TIMELINE_CSS} from "./chat/timeline/timeline-styles"
import {TEAM_CSS} from "./chat/team-toggle"
import {COMPACT_SHELL_CSS} from "./chat/compact/compact-styles"

// 注入样式表的固定 id，用于卸载和排查
export const STYLE_ID = "dsh-chat-ux-style"

// 聊天区样式表
export const CHAT_AREA_CSS = `/* dsh-chat-ux —— 聊天区 */

/* 过程组的组体只该在纵向滚。dsh 的 .body 只声明了 overflow-y: auto，按 CSS Overflow 规范，
   一个轴是 visible、另一个不是时 visible 会计算成 auto，于是它同时成了横向滚动容器，内容横向多出
   一两个像素就长出横向滚动条（宽表格的 100cqw 突破、行内代码的 inline-flex 原子都算）。
   详细与完全展开两档走的是简写 overflow: visible，两轴一起放开，所以这一条只认收纳档

   横向超出只裁剪、不给滚：组体里能横向滚的东西（代码块、表格）各自带着自己的 overflow-x。
   裁剪掉的那一条也不再占组体底部，而 dsh 量的是 scrollHeight 减 clientHeight，少一条滚动条就少一份偏差 */
[data-step-process]:not([data-group-expanded-mode]) [data-step-process-body] {
  overflow-x: hidden;
}

/* 带实时细节的档位（标准与详细）把这一段的细节接在组头标签后面（"正在分析请求 · …"），
   而那段正是组内思考行正在出的字，组体开着时两处一起出字。detail 与标签在同一个文本节点里，CSS 切不开，
   所以让原文本整块让开，改显示 process-fold 写在属性上的那半截标签：组头、图标和开合控件都还在原处。
   组体一收起，原文本立刻回来；没有实时细节的档位标记不成立，什么都不变

   替上来的那半截自己带流光：动画原本挂在被隐藏的那个元素上，跟着它一起没了。下面这道渐变、
   它的半宽和周期都对着 ui-primitives 的 TextShimmer 抄，只有 keyframes 的名字是自己的，那份样式
   走的是 CSS Modules，宿主自己的动画名随时会被改名。dsh 2026-09 那次更新把流光换成蒙版扫动
   （mask-image 加 translateX，1.5 s、delay 0.3 s），这里仍是自己这一版连续渐变，只共享周期 */

/* 让开的是 TextShimmer 整层：data-shimmer 那个根上，主内容与那层装饰副本都在里面。
   这个属性在 dsh 2026-09 的更新里从 data-text-shimmer 改成 data-shimmer，2026-10-17 起只认新名 */
[data-step-process][data-chat-ux-live-detail][data-chat-ux-open] button[data-process-activity] > [data-shimmer] {
  display: none;
}

[data-step-process][data-chat-ux-live-detail][data-chat-ux-open] button[data-process-activity]::after {
  content: attr(data-chat-ux-label);
  /* 组头是 flex 容器，原文本作为 flex 项带着这三个约束，替上来的文本要占同一格 */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@keyframes dsh-chat-ux-label-shimmer {
  66.6667%, 100% { background-position: 0% center; }
}

/* 撑得起这道渐变的浏览器，才把文字交给背景去画；撑不起就让它老实当一段静态标签，
   而不是配上一个画不出来的背景、把字也一起搭进去

   括号里必须是一个「属性: 值」声明。写成裸的函数调用（color-mix(...)）会被规范归入「未知的函数形式」
   而恒为假，整块规则静默跳过，文字还在、流光没了，且不留任何痕迹 */
@supports (color: color-mix(in oklab, currentColor 50%, transparent)) and ((-webkit-background-clip: text) or (background-clip: text)) {
  [data-step-process][data-chat-ux-live-detail][data-chat-ux-open] button[data-process-activity]::after {
    background-image: linear-gradient(
      90deg,
      currentColor calc(50% - var(--dsh-chat-ux-label-spread, 0px)),
      color-mix(in oklab, currentColor 50%, transparent),
      currentColor calc(50% + var(--dsh-chat-ux-label-spread, 0px))
    );
    background-position: 100% center;
    background-repeat: no-repeat;
    background-size: 250% 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: dsh-chat-ux-label-shimmer 1.5s cubic-bezier(0.33, 0, 0.67, 1) infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    [data-step-process][data-chat-ux-live-detail][data-chat-ux-open] button[data-process-activity]::after {
      background-image: none;
      -webkit-text-fill-color: currentColor;
      animation: none;
    }
  }
}

/* 轨迹视图里收掉输入区。dsh 的 Trajectory 会让会话壳把输入框当浮层压在记录表上（座位从 sticky 改成
   absolute，卡片位置一个像素都不动），于是这张卡片永远盖在记录表下方，而切到轨迹就是想看记录

   0.4.0-rc.1 起 dsh 不再在 Trajectory 根上挂 data-conversation-composer-overlay，所有 View 共用一套
   sticky composer 布局；渲染 conversation.view 的条目仍带 data-slot-item 与 data-plugin，后者的值是
   注册该条目的包名，轨迹视图为 @deepseek-ai/dsh-client-ui-trajectory；用它认出轨迹，仍然只收它的座位
   末端的子选择器不是装饰：同页其他会话（侧栏里的子智能体会话）各有各的滚动容器，容器里没有那个条目

   底部不留补丁：座位高度由 dsh 的 ResizeObserver 写进滚动容器的 --dsh-composer-height，
   座位一收起它自己变成 0px，轨迹的 --dsh-trajectory-bottom-clearance 跟着落到 16px */
[data-conversation-scroll]:has([data-slot="conversation.view"] [data-slot-item][data-plugin="@deepseek-ai/dsh-client-ui-trajectory"]) > [data-composer-seat] {
  display: none;
}
`

/**
 * 注入的那一张样式表：本插件拥有的常驻规则，按下面的顺序拼起来。
 * 加了带 CSS 的特性，把它的 CSS 加进这张清单，入口只认这一处，不再自己拼
 */
export const ALL_CSS = [CHAT_AREA_CSS, FOLLOW_PROBE_CSS, SEND_FLIGHT_CSS, RAMP_TONE_CSS, REEL_CSS, PROGRAM_COUNT_CSS, CARD_CSS, CARET_MOTION_CSS, CACHE_HIT_CSS, CONTEXT_METER_CSS, FILE_MUTATION_CSS, FOLD_MOTION_CSS, COMPOSER_SCROLL_CSS, TIMELINE_CSS, TEAM_CSS, COMPACT_SHELL_CSS].join("\n")
