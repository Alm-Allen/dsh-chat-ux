/**
 * 发送气泡起飞时的样式。
 *
 * 两件事：
 *
 * 1. 飞行期间那条回显行先藏着，而且**只藏**它——盒子仍然参与布局，替身靠它逐帧量终点。输入卡片不在
 *    这条规则的范围里：它自始至终都在，气泡就是从它上面升起来的。那个属性由 `send-flight.ts` 的
 *    `FLYING_ATTRIBUTE` 挂上，两边必须一字不差。
 * 2. 色块替身那块底的**两个变量**，深浅两档各一份。替身自己的结构仍是行内写死的（见 `send-morph.ts`），
 *    但底色与那两片渐变只认变量名——这样主题一切，CSS 自己重算，飞行中途切也不掉队，JS 那边不必读 DOM、
 *    也不必知道当前是哪一档。
 */

/** 色块替身的底色变量，挂在 `body` 上由替身继承（见 `send-morph.ts` 的 `SLAB_FILL_VAR`）。 */
export const SLAB_FILL_VARIABLE = '--dsh-chat-ux-slab-fill'

/** 色块替身那两片渐变的变量（见 `SLAB_SHEEN_VAR`）。 */
export const SLAB_SHEEN_VARIABLE = '--dsh-chat-ux-slab-sheen'

/**
 * 整份样式，由 `styles.ts` 拼进那张 `<style>`。
 *
 * 浅色与深色各一组起手色。深色那两片渐变比浅色浓一档（0.035 / 0.03 对 0.022 / 0.018）：同样的透明度
 * 叠在深底上几乎看不见。
 */
export const SEND_FLIGHT_CSS = `/* dsh-chat-ux —— 发送气泡的起飞 */
[data-chat-ux-send-flight] {
  visibility: hidden;
}

body {
  ${SLAB_FILL_VARIABLE}: rgba(247, 247, 250, 0.85);
  ${SLAB_SHEEN_VARIABLE}: linear-gradient(to right, rgb(122 155 240 / 0.022) 0%, rgb(122 155 240 / 0) 38%, rgb(143 137 184 / 0) 64%, rgb(143 137 184 / 0.018) 100%);
}

body[data-ds-dark-theme] {
  ${SLAB_FILL_VARIABLE}: color-mix(in srgb, var(--dsw-specific-input-major, #1b2028) 88%, transparent);
  ${SLAB_SHEEN_VARIABLE}: linear-gradient(to right, rgb(122 155 240 / 0.035) 0%, rgb(122 155 240 / 0) 38%, rgb(143 137 184 / 0) 64%, rgb(143 137 184 / 0.03) 100%);
}

`
