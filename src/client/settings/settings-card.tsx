/**
 * 插件管理页上的插件配置卡片。
 *
 * dsh 0.1.6 起把一个 bundle 自己的配置渲染在 bundle 的页面上、plugins.bundle.config 座位里、按包名 keyed；
 * 标题与面包屑由页面画，这里只是 view 为 page 时的那张表单
 *
 * 布局照 dsh-tools 的设置页：顶部的 SegmentedTabs 分节，组外小标题加 DSH 原生圆角卡片，卡内每行 58px。
 * 零件全是平台自带的：开关是 Switch，档位是 SegmentedControl，覆盖徽标是 Tag，长说明收在标签旁的 Tooltip。
 * 字段节奏与 --dsw-* 令牌见 config-card-styles.ts
 *
 * 开关与档位点一下即写，写入在途时该行控件禁用；点完之后从 host 读回来的值才算数，写入本身会吞掉传输层与版本号的失败
 */
import {useCallback, useId, useState, useSyncExternalStore} from "react"
import type {ReactElement} from "react"
import {IconInfoOutlineRegular, IconWarningOutlineRegular, SegmentedControl, SegmentedTabs, Switch, Tag, Toast, Tooltip} from "@deepseek-ai/dsh-client-ui-primitives"
import type {SegmentedControlOption, SegmentedTab} from "@deepseek-ai/dsh-client-ui-primitives"
import type {CaretMotionMode} from "../chat/caret/caret-motion"
import {CARD_CLASS} from "./config-card-styles"
import {
    DEFAULT_AUTO_FOLD, DEFAULT_CARET_MOTION, DEFAULT_CONTEXT_METER_STYLE,
    DEFAULT_FOLLOW_ON_APPEAR, DEFAULT_HIT_REEL, DEFAULT_LIVE_DIFF,
    DEFAULT_SEND_FLIGHT,
} from "./settings-scope"
import type {ChatUxSection, ConfigForm, ContextMeterStyle, LocaleLike} from "./settings-scope"

// 设置分节里的字段名，必须与 host 侧 index.ts 的 schema 一致
const AUTO_FOLD_FIELD = "autoFold"
const CARET_FIELD = "caretMotion"
const HIT_REEL_FIELD = "hitReel"
const CONTEXT_METER_STYLE_FIELD = "contextMeterStyle"
const LIVE_DIFF_FIELD = "liveDiff"
const FOLLOW_FIELD = "followOnAppear"
const SEND_FLIGHT_FIELD = "sendFlight"

// 一种语言的文案
interface Copy {
    summary: () => string
    sectionNavLabel: string
    sectionConversation: string
    sectionComposer: string
    groupConversation: string
    groupComposer: string
    autoFoldLabel: string
    autoFoldHint: string
    autoFoldDetail: string
    followLabel: string
    followHint: string
    followDetail: string
    caretLabel: string
    caretHint: string
    caretDetail: string
    caretOff: string
    caretMove: string
    caretTyping: string
    reelLabel: string
    reelHint: string
    reelDetail: string
    contextMeterLabel: string
    contextMeterHint: string
    contextMeterDetail: string
    contextMeterGradient: string
    contextMeterPie: string
    liveDiffLabel: string
    liveDiffHint: string
    liveDiffDetail: string
    sendFlightLabel: string
    sendFlightHint: string
    sendFlightDetail: string
    overridden: string
    reset: string
    failed: string
    unavailable: string
    readOnly: string
}

const ZH_COPY: Copy = {
    summary: () => "光标动效、读数与发送气泡都在这里调。",
    sectionNavLabel: "dsh-chat-ux 设置分类",
    sectionConversation: "对话",
    sectionComposer: "输入区",
    groupConversation: "对话体验",
    groupComposer: "输入区与读数",
    autoFoldLabel: "自动开合",
    autoFoldHint: "思考行、过程组和 run_code 程序行运行时自动展开，结束后收起。",
    autoFoldDetail:
        "思考时思考行自己展开、思考结束就收起；工具调用开始时过程组自己打开、这一段跑完再收起。"
        + "run_code 程序跑起来后，程序行自己展开，成功跑完再收起，出错或中断时保持展开。"
        + "你自己动手折叠过的，它不再打扰。",
    followLabel: "输出跟随",
    followHint: "新内容出现时自动跟到末尾；往上翻会暂停，回到底部继续。",
    followDetail: "思考、回复和工具输出增长时平滑跟到末尾，展开或收起后也会补跟。往上翻时暂停，回到底部继续。",
    caretLabel: "光标动效",
    caretHint: "输入光标滑到新位置，而不是直接跳过去。",
    caretDetail:
        "输入光标滑到新位置，而不是直接跳过去。「移动时」只在方向键、点击这类明确移动时滑动，"
        + "打字瞬时；「无论何时」连打字也一起滑。关掉就用浏览器原本的光标。",
    caretOff: "关",
    caretMove: "移动时",
    caretTyping: "无论何时",
    reelLabel: "命中率转轮",
    reelHint: "命中率变化时，变化的数字位原地滚到新读数。",
    reelDetail:
        "输入框下方那枚胶囊里的命中率变化时，变了的那几位数字在原地弹一下就落到新读数——"
        + "新的从下方一点落回来，旧的朝反方向淡出。关掉就直接换成新数字。",
    contextMeterLabel: "上下文占用样式",
    contextMeterHint: "上下文占用的显示样式，可选原版渐变或饼图。",
    contextMeterDetail:
        "输入框下方那圈上下文占用保留 dsh 原版环的样子，已占用的那一段整段同色并随上下文占用量变化；"
        + "也可以换成按占用量取色的实心饼图，已占用那一角沿折线切开、推开一点。",
    contextMeterGradient: "原版渐变",
    contextMeterPie: "饼图",
    liveDiffLabel: "实时改动行数",
    liveDiffHint: "写入、编辑或应用补丁时，显示实时的 +n -m 行数。",
    liveDiffDetail:
        "写入、编辑或应用补丁时，行尾的 +n -m 会跟着内容逐步更新。一次修改多个文件时，显示合计行数。",
    sendFlightLabel: "发送气泡形变",
    sendFlightHint: "发送后，输入框收成落点气泡的形变过渡。",
    sendFlightDetail:
        "发出之后，一块与输入框同形同色的方块从输入框上沿升起，带在里面的就是刚发的那句话，一边收窄一边折行、"
        + "换成气泡的颜色，落成落点那条气泡。关掉就回到 dsh 原来的样子。",
    overridden: "已覆盖",
    reset: "重置",
    failed: "保存未生效，请重试。",
    unavailable: "这个页面暂时读不到本插件的配置，设置改不了。请确认插件已在当前环境启用，然后重新打开这一页。",
    readOnly: "当前设置不可修改，改动无法保存。",
}

const EN_COPY: Copy = {
    summary: () =>
        "The caret motion, the readouts and the send bubble are all adjustable here.",
    sectionNavLabel: "dsh-chat-ux setting sections",
    sectionConversation: "Conversation",
    sectionComposer: "Composer",
    groupConversation: "Conversation flow",
    groupComposer: "Composer and readouts",
    autoFoldLabel: "Automatic folding",
    autoFoldHint: "Reasoning rows, process groups and run_code program rows open while active and fold when they finish.",
    autoFoldDetail:
        "A reasoning row opens while the model thinks and folds when thinking ends; a process group opens when a "
        + "tool call starts and folds when that stretch ends; a run_code program row opens while the program runs "
        + "and folds once it succeeds, staying open if it errors or is stopped. "
        + "Anything you folded yourself is left alone.",
    followLabel: "Follow output",
    followHint: "Keep new output in view. Scroll up to pause, return to the bottom to resume.",
    followDetail: "Smoothly follow replies, reasoning and tool output through expansion and collapse. Scroll up to pause and return to the bottom to resume.",
    caretLabel: "Caret motion",
    caretHint: "The text cursor slides to its new position instead of jumping.",
    caretDetail:
        "The text cursor slides to its new position instead of jumping. \"On move\" animates deliberate moves — arrow "
        + "keys, clicks — and leaves typing instant; \"On typing\" animates typing too. Off keeps the browser's own cursor.",
    caretOff: "Off",
    caretMove: "On move",
    caretTyping: "On typing",
    reelLabel: "Cache-hit reels",
    reelHint: "Changed digits roll to the new cache-hit reading.",
    reelDetail:
        "When the cache-hit rate in the pill below the composer changes, the digits that changed pop to their new "
        + "values — each one drops back in from just below while the old digit fades out the other way. Off swaps "
        + "the number instantly.",
    contextMeterLabel: "Context meter style",
    contextMeterHint: "How context occupancy is shown below the composer.",
    contextMeterDetail:
        "The context ring under the composer keeps dsh's original shape, with the whole occupied arc in one colour "
        + "that changes with context usage; or switch to a solid pie that takes its colour from how full the context is and lifts the cut "
        + "slice away from the plate.",
    contextMeterGradient: "Original gradient",
    contextMeterPie: "Pie",
    liveDiffLabel: "Live change counts",
    liveDiffHint: "Show live +n -m counts while writing, editing, or applying a patch.",
    liveDiffDetail:
        "Show live +n -m counts while writing, editing, or applying a patch. A single patch spanning multiple files "
        + "shows their combined counts.",
    sendFlightLabel: "Send bubble morph",
    sendFlightHint: "The composer morphs into the sent bubble.",
    sendFlightDetail:
        "Once sent, a slab the size and colour of the composer lifts off its top edge carrying the text you just typed. "
        + "It narrows and re-wraps as it goes, then turns into the colour of the bubble it lands on. "
        + "Off restores dsh's own behaviour.",
    overridden: "Overridden",
    reset: "Reset",
    failed: "The save did not take effect. Please try again.",
    unavailable:
        "This page cannot read the plugin configuration right now, so settings cannot be changed. Check that the "
        + "plugin is enabled in this environment, then open this page again.",
    readOnly: "These settings cannot be changed, so edits cannot be saved.",
}

// 插件管理页为一条 plugins.bundle.config 记录绑定的 props
export interface ChatUxConfigCardProps {
    // dsh-chat-ux 这一行的共享配置表单
    scope: ConfigForm<ChatUxSection>
    // locale 服务，部署里有的话
    locale?: LocaleLike | undefined
    // page 是要表单，summary 是标题下面那一行摘要
    view?: "summary" | "page" | undefined
}

type SettingsSection = "conversation" | "composer"

// 渲染这个插件的配置：顶部按对话、输入区分节，内容分成原生圆角卡片；页面要摘要时只给那一行字
export function ChatUxConfigCard({scope, locale, view}: ChatUxConfigCardProps): ReactElement {
    const snapshot = useSyncExternalStore(
        useCallback((listener: () => void) => scope.subscribe(listener), [scope]),
        () => scope.getSnapshot(),
    )
    // 跟着 host 的语言偏好走，每次切换都重新渲染；locale 服务缺席时问浏览器，认不出英文就落中文
    const subscribeLanguage = useCallback(
        (listener: () => void) => locale ? locale.subscribe(listener) : () => {
        },
        [locale],
    )
    const readLanguage = useCallback(() => locale ? locale.getSnapshot().active : null, [locale])
    const activeLanguage = useSyncExternalStore(subscribeLanguage, readLanguage)
    const browserLanguage = typeof navigator === "undefined" ? null : navigator.language
    // dsh 的活跃语言优先，zh-Hant 这类子标签按主语言归到中文；它缺席或拿不出内容时问浏览器语言，
    // 两条都认不出英文就用中文。dsh 自己把认不出的语言落回英文，这张卡片不跟它：中文是这套文案的主要读者
    const language = nonEmpty(activeLanguage) ?? nonEmpty(browserLanguage) ?? "zh"
    const copy = language.toLowerCase().split("-")[0] === "en" ? EN_COPY : ZH_COPY
    const [section, setSection] = useState<SettingsSection>("conversation")
    const [savingField, setSavingField] = useState<string | null>(null)
    const [failureCount, setFailureCount] = useState(0)
    const fieldId = useId()

    const autoFoldOn = storedAutoFold(snapshot.value)
    const followOn = storedFollow(snapshot.value)
    const reelOn = storedHitReel(snapshot.value)
    const contextMeterStyle = storedContextMeterStyle(snapshot.value)
    const liveDiffOn = storedLiveDiff(snapshot.value)
    const caretMode = storedCaret(snapshot.value)
    const sendFlightOn = storedSendFlight(snapshot.value)

    const unavailable = snapshot.status === "unavailable"
    const readOnly = snapshot.writable === false
    const controlsDisabled = unavailable || readOnly
    const disabledFor = (field: string): boolean => controlsDisabled || savingField === field
    const caretOptionList: readonly SegmentedControlOption<CaretMotionMode>[] = [
        {value: "off", label: copy.caretOff},
        {value: "move", label: copy.caretMove},
        {value: "typing", label: copy.caretTyping},
    ]
    const contextMeterStyleOptions: readonly SegmentedControlOption<ContextMeterStyle>[] = [
        {value: "gradient", label: copy.contextMeterGradient},
        {value: "pie", label: copy.contextMeterPie},
    ]
    const sectionTabs: readonly [SegmentedTab<SettingsSection>, ...SegmentedTab<SettingsSection>[]] = [
        {value: "conversation", label: copy.sectionConversation, id: fieldId + "-section-conversation", panelId: fieldId + "-section-conversation-panel"},
        {value: "composer", label: copy.sectionComposer, id: fieldId + "-section-composer", panelId: fieldId + "-section-composer-panel"},
    ]

    if (view === "summary") return <>{copy.summary()}</>

    // 写入一个字段，再从 host 读回来确认它真的落地了
    const writeField = async <T, >(
        field: string,
        next: T,
        readBack: (value: ChatUxSection | undefined) => T,
    ): Promise<void> => {
        setSavingField(field)
        try {
            const accepted = await scope.set(field, next)
            const landed = accepted && readBack(scope.getSnapshot().value) === next
            if (!landed) setFailureCount(count => count + 1)
        } catch {
            setFailureCount(count => count + 1)
        } finally {
            setSavingField(null)
        }
    }

    // 清掉用户层里的覆盖，让取值退回默认层
    const resetField = async (field: string): Promise<void> => {
        setSavingField(field)
        try {
            await scope.unset(field)
            if (userLayerHasField(scope.getSnapshot().user, field)) setFailureCount(count => count + 1)
        } catch {
            setFailureCount(count => count + 1)
        } finally {
            setSavingField(null)
        }
    }

    // 一行设置：标签、说明、详情按钮、覆盖徽标与重置，右侧是控件。
    // 长说明收进标签旁的提示图标，行内只留一眼能扫完的短说明
    const rowChrome = (
        field: string,
        label: string,
        hint: string,
        detail: string,
        control: ReactElement,
    ): ReactElement => {
        const overridden = userLayerHasField(snapshot.user, field)
        return (
            <div className={CARD_CLASS.row}>
                <div className={CARD_CLASS.rowText}>
                    <div className={CARD_CLASS.labelLine}>
                        <span className={CARD_CLASS.label}>{label}</span>
                        <LabelInfo text={detail} label={label}/>
                        {overridden && (
                            <span className={CARD_CLASS.badges}>
                                <Tag tone="neutral">{copy.overridden}</Tag>
                                <button
                                    type="button"
                                    className={CARD_CLASS.reset}
                                    aria-label={`${copy.reset} ${label}`}
                                    disabled={disabledFor(field)}
                                    onClick={() => void resetField(field)}
                                >
                                    {copy.reset}
                                </button>
                            </span>
                        )}
                    </div>
                    <p className={CARD_CLASS.hint}>{hint}</p>
                </div>
                {control}
            </div>
        )
    }

    return (
        <div className={CARD_CLASS.form} data-plugin-config-form="dsh-chat-ux">
            <div className={CARD_CLASS.tabs}>
                <SegmentedTabs items={sectionTabs} value={section} onChange={setSection} label={copy.sectionNavLabel} size="sm"/>
            </div>
            {failureCount > 0 && <Toast key={failureCount} text={copy.failed} icon={<IconWarningOutlineRegular/>}
                onDone={() => setFailureCount(0)}/>}
            {unavailable && <p className={CARD_CLASS.notice} role="status">{copy.unavailable}</p>}
            {readOnly && <p className={CARD_CLASS.notice} role="status">{copy.readOnly}</p>}
            <section
                id={fieldId + "-section-conversation-panel"}
                role="tabpanel"
                aria-labelledby={fieldId + "-section-conversation"}
                aria-hidden={section !== "conversation"}
                hidden={section !== "conversation"}
            >
                <div className={CARD_CLASS.group}>
                    <h3 className={CARD_CLASS.groupTitle}>{copy.groupConversation}</h3>
                    <div className={CARD_CLASS.groupCard}>
                        {rowChrome(AUTO_FOLD_FIELD, copy.autoFoldLabel, copy.autoFoldHint, copy.autoFoldDetail, (
                            <Switch
                                checked={autoFoldOn}
                                disabled={disabledFor(AUTO_FOLD_FIELD)}
                                label={copy.autoFoldLabel}
                                onChange={(next: boolean) => void writeField(AUTO_FOLD_FIELD, next, storedAutoFold)}
                            />
                        ))}
                        {rowChrome(FOLLOW_FIELD, copy.followLabel, copy.followHint, copy.followDetail, (
                            <Switch
                                checked={followOn}
                                disabled={disabledFor(FOLLOW_FIELD)}
                                label={copy.followLabel}
                                onChange={(next: boolean) => void writeField(FOLLOW_FIELD, next, storedFollow)}
                            />
                        ))}
                        {rowChrome(LIVE_DIFF_FIELD, copy.liveDiffLabel, copy.liveDiffHint, copy.liveDiffDetail, (
                            <Switch
                                checked={liveDiffOn}
                                disabled={disabledFor(LIVE_DIFF_FIELD)}
                                label={copy.liveDiffLabel}
                                onChange={(next: boolean) => void writeField(LIVE_DIFF_FIELD, next, storedLiveDiff)}
                            />
                        ))}
                    </div>
                </div>
            </section>
            <section
                id={fieldId + "-section-composer-panel"}
                role="tabpanel"
                aria-labelledby={fieldId + "-section-composer"}
                aria-hidden={section !== "composer"}
                hidden={section !== "composer"}
            >
                <div className={CARD_CLASS.group}>
                    <h3 className={CARD_CLASS.groupTitle}>{copy.groupComposer}</h3>
                    <div className={CARD_CLASS.groupCard}>
                        {rowChrome(CARET_FIELD, copy.caretLabel, copy.caretHint, copy.caretDetail, (
                            <SegmentedControl
                                id={fieldId + "-caret"}
                                value={caretMode}
                                options={caretOptionList}
                                onChange={(next) => void writeField(CARET_FIELD, next, storedCaret)}
                                label={copy.caretLabel}
                                disabled={disabledFor(CARET_FIELD)}
                                className={CARD_CLASS.segment}
                            />
                        ))}
                        {rowChrome(HIT_REEL_FIELD, copy.reelLabel, copy.reelHint, copy.reelDetail, (
                            <Switch
                                checked={reelOn}
                                disabled={disabledFor(HIT_REEL_FIELD)}
                                label={copy.reelLabel}
                                onChange={(next: boolean) => void writeField(HIT_REEL_FIELD, next, storedHitReel)}
                            />
                        ))}
                        {rowChrome(CONTEXT_METER_STYLE_FIELD, copy.contextMeterLabel, copy.contextMeterHint, copy.contextMeterDetail, (
                            <SegmentedControl
                                id={fieldId + "-context-meter-style"}
                                value={contextMeterStyle}
                                options={contextMeterStyleOptions}
                                onChange={(next) => void writeField(CONTEXT_METER_STYLE_FIELD, next, storedContextMeterStyle)}
                                label={copy.contextMeterLabel}
                                disabled={disabledFor(CONTEXT_METER_STYLE_FIELD)}
                                className={CARD_CLASS.segment}
                            />
                        ))}
                        {rowChrome(SEND_FLIGHT_FIELD, copy.sendFlightLabel, copy.sendFlightHint, copy.sendFlightDetail, (
                            <Switch
                                checked={sendFlightOn}
                                disabled={disabledFor(SEND_FLIGHT_FIELD)}
                                label={copy.sendFlightLabel}
                                onChange={(next: boolean) => void writeField(SEND_FLIGHT_FIELD, next, storedSendFlight)}
                            />
                        ))}
                    </div>
                </div>
            </section>
        </div>
    )
}

// 标签旁的说明按钮：点击或聚焦后显示完整说明，触屏也能读
function LabelInfo({text, label}: {text: string; label: string}): ReactElement {
    return (
        <Tooltip label={text} side="top" delayMs={200} maxWidth={320} portal openOnClick>
            <button type="button" className={CARD_CLASS.info} aria-label={label}>
                <IconInfoOutlineRegular size={13}/>
            </button>
        </Tooltip>
    )
}

function storedAutoFold(value: ChatUxSection | undefined): boolean {
    return value?.autoFold ?? DEFAULT_AUTO_FOLD
}

function storedFollow(value: ChatUxSection | undefined): boolean {
    return value?.followOnAppear ?? DEFAULT_FOLLOW_ON_APPEAR
}

function storedHitReel(value: ChatUxSection | undefined): boolean {
    return value?.hitReel ?? DEFAULT_HIT_REEL
}

function storedLiveDiff(value: ChatUxSection | undefined): boolean {
    return value?.liveDiff ?? DEFAULT_LIVE_DIFF
}

function storedContextMeterStyle(value: ChatUxSection | undefined): ContextMeterStyle {
    return value?.contextMeterStyle ?? DEFAULT_CONTEXT_METER_STYLE
}

function storedCaret(value: ChatUxSection | undefined): CaretMotionMode {
    return value?.caretMotion ?? DEFAULT_CARET_MOTION
}

function storedSendFlight(value: ChatUxSection | undefined): boolean {
    return value?.sendFlight ?? DEFAULT_SEND_FLIGHT
}

function nonEmpty(value: string | null | undefined): string | undefined {
    if (typeof value !== "string" || value === "") return undefined
    return value
}

// 原始用户层里有没有这个字段：标记已覆盖看的是它在不在，而不是值比不比得上默认值，恰好等于默认值的覆盖也算覆盖
function userLayerHasField(user: unknown, field: string): boolean {
    if (typeof user !== "object" || user === null) return false
    return field in (user as Record<string, unknown>)
}