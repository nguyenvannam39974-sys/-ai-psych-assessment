"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Brain,
  Compass,
  Flame,
  HeartHandshake,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Waves,
  type LucideIcon,
} from "lucide-react";
import type { ScaleCategory, ScaleCode } from "@/engine";
import { EntryNotice } from "@/components/entry/EntryNotice";
import {
  entryListState,
  entryLoadState,
  entrySnapshotTime,
  matchesCatalogTerm,
} from "@/components/entry/entry-state";
import ui from "@/components/entry/entry.module.css";

export type ScaleId = ScaleCode;

export interface CatalogScaleItem {
  code: ScaleId;
  name: string;
  shortName: string;
  category: ScaleCategory;
  categoryLabel: string;
  description: string;
  itemCount: number;
  estimatedMinutes: number;
  hasTotalScore: boolean;
  isPositiveScale?: boolean;
  isNonClinical?: boolean;
  cutoffNote: string;
  licenseNotice?: string;
}

const CATEGORY_ICON_MAP: Readonly<Record<ScaleCategory, LucideIcon>> = {
  COMPREHENSIVE_CLINICAL: Brain,
  DEPRESSION_ANXIETY: Waves,
  DISTRESS_SOMATIC: Activity,
  SLEEP_TRAUMA: Moon,
  BURNOUT_ATTENTION: Flame,
  SOCIAL_ATTACHMENT: HeartHandshake,
  PERSONALITY_RESILIENCE: Compass,
  WELLBEING_SUPPORT: Sun,
  SUBSTANCE: ShieldCheck,
};

type CategoryFilter = "ALL" | ScaleCategory;

// 优先展示咨询室高频使用的情绪、综合临床与睡眠创伤量表
const FIRST_CATEGORIES: Readonly<Partial<Record<ScaleCategory, number>>> = {
  DEPRESSION_ANXIETY: 0,
  COMPREHENSIVE_CLINICAL: 1,
  SLEEP_TRAUMA: 2,
};

// 按来访者主诉与咨询评估目标建立首屏可视化速选入口，直接映射到对应量表分类
const SITUATION_SHORTCUTS: readonly {
  category: ScaleCategory;
  text: string;
  Icon: LucideIcon;
}[] = [
  { category: "DEPRESSION_ANXIETY", text: "情绪低落、焦虑与压力主诉", Icon: Waves },
  { category: "COMPREHENSIVE_CLINICAL", text: "初诊综合评估与专项筛查", Icon: Brain },
  { category: "SLEEP_TRAUMA", text: "失眠困扰与创伤应激评估", Icon: Moon },
  { category: "BURNOUT_ATTENTION", text: "职业倦怠、注意力与拖延", Icon: Flame },
  { category: "SOCIAL_ATTACHMENT", text: "社交回避、孤独与依恋模式", Icon: HeartHandshake },
  { category: "WELLBEING_SUPPORT", text: "积极资源、自尊与社会支持", Icon: Sun },
];

/** 呼应心理评估与自我觉察的纯平几何剖面图（无渐变、无发光、无编造数字） */
function CalmProfileIllustration() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 220"
      className="w-full max-w-[22.5rem] h-auto"
      fill="none"
    >
      {/* 细刻度坐标框架，呼应量表标尺 */}
      <rect x="1" y="1" width="358" height="218" rx="6" fill="#ffffff" stroke="#e0dfd8" strokeWidth="1" />
      {[54, 108, 162].map((y) => (
        <line key={y} x1="28" y1={y} x2="332" y2={y} stroke="#ecebe4" strokeWidth="1" />
      ))}
      {[84, 148, 212, 276].map((x) => (
        <line key={x} x1={x} y1="28" x2={x} y2="188" stroke="#f2f1eb" strokeWidth="1" />
      ))}

      {/* 参考基线（虚线） */}
      <line x1="28" y1="126" x2="332" y2="126" stroke="#b9c6c2" strokeWidth="1" strokeDasharray="4 4" />

      {/* 左侧多维水平量尺示意 */}
      <rect x="34" y="42" width="110" height="6" rx="2" fill="#edf4f1" />
      <rect x="34" y="42" width="76" height="6" rx="2" fill="#0f5c54" />
      <rect x="34" y="64" width="110" height="6" rx="2" fill="#edf4f1" />
      <rect x="34" y="64" width="48" height="6" rx="2" fill="#5b8a84" />
      <rect x="34" y="86" width="110" height="6" rx="2" fill="#edf4f1" />
      <rect x="34" y="86" width="90" height="6" rx="2" fill="#0f5c54" />

      {/* 情绪与状态平滑折线轨迹 */}
      <path
        d="M36 164 L96 142 L156 152 L216 112 L276 92 L326 78"
        stroke="#0f5c54"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[
        [36, 164],
        [96, 142],
        [156, 152],
        [216, 112],
        [276, 92],
        [326, 78],
      ].map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={idx === 5 ? 5 : 3.8}
          fill={idx === 5 ? "#0f5c54" : "#ffffff"}
          stroke="#0f5c54"
          strokeWidth="2"
        />
      ))}

      {/* 底部标尺刻度线 */}
      {Array.from({ length: 19 }).map((_, i) => {
        const x = 36 + i * 16;
        const tall = i % 3 === 0;
        return (
          <line
            key={i}
            x1={x}
            y1={tall ? 192 : 196}
            x2={x}
            y2="202"
            stroke={tall ? "#8ea09c" : "#d5d3ca"}
            strokeWidth="1.2"
          />
        );
      })}
    </svg>
  );
}

/** 用 5 格可视化刻度条表达量表篇幅/耗时，比纯文字更直观 */
function LengthMeter({ itemCount, minutes }: { itemCount: number; minutes: number }) {
  const filled =
    minutes <= 2 ? 1 : minutes <= 4 ? 2 : minutes <= 7 ? 3 : minutes <= 12 ? 4 : 5;
  return (
    <div className={ui.meterWrap}>
      <div className={ui.meterTicks} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className={
              step <= filled ? `${ui.meterTick} ${ui.meterTickOn}` : ui.meterTick
            }
          />
        ))}
      </div>
      <span className={ui.meterLabel}>
        {itemCount} 题 · 约 {minutes} 分钟
      </span>
    </div>
  );
}

export type ScaleCatalogProps = {
  onStartAction: (id: ScaleId) => void;
  minutes?: Partial<Record<ScaleId, number>>;
  /** 测试夹具可注入目录；生产路由统一从 /api/scales 拉取 */
  initialScales?: readonly CatalogScaleItem[];
};

export function ScaleCatalogView({
  onStartAction,
  minutes,
  initialScales,
}: ScaleCatalogProps) {
  const [scales, setScales] = useState<readonly CatalogScaleItem[] | null>(
    initialScales ?? null
  );
  const [loading, setLoading] = useState(initialScales === undefined);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>("ALL");
  const [search, setSearch] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    if (initialScales !== undefined) {
      setScales(initialScales);
      setLoading(false);
      setFailed(false);
      return;
    }
    const request = new AbortController();
    let active = true;
    setLoading(true);
    setFailed(false);
    void fetch("/api/scales", { signal: request.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("catalogue unavailable");
        const data = (await res.json()) as { scales?: CatalogScaleItem[] };
        if (
          !Array.isArray(data.scales) ||
          data.scales.some(
            (item) =>
              !item ||
              typeof item.code !== "string" ||
              typeof item.name !== "string" ||
              typeof item.category !== "string" ||
              typeof item.description !== "string"
          )
        ) {
          throw new Error("catalogue response incomplete");
        }
        if (!active) return;
        setScales(data.scales);
        setUpdatedAt(new Date().toISOString());
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      request.abort();
    };
  }, [initialScales, reloadTick]);

  const groupOptions = useMemo(() => {
    const groups = new Map<
      ScaleCategory,
      {
        category: ScaleCategory;
        label: string;
        Icon: LucideIcon;
        items: CatalogScaleItem[];
      }
    >();
    for (const item of scales ?? []) {
      const existing = groups.get(item.category);
      if (existing) existing.items.push(item);
      else
        groups.set(item.category, {
          category: item.category,
          label: item.categoryLabel || item.category,
          Icon: CATEGORY_ICON_MAP[item.category] ?? Compass,
          items: [item],
        });
    }
    return [...groups.values()]
      .sort(
        (a, b) =>
          (FIRST_CATEGORIES[a.category] ?? 3) -
          (FIRST_CATEGORIES[b.category] ?? 3)
      )
      .map((group) =>
        group.category === "WELLBEING_SUPPORT"
          ? {
              ...group,
              items: [...group.items].sort(
                (a, b) => Number(b.code === "WHO-5") - Number(a.code === "WHO-5")
              ),
            }
          : group
      );
  }, [scales]);

  useEffect(() => {
    if (
      scales !== null &&
      category !== "ALL" &&
      !groupOptions.some((group) => group.category === category)
    ) {
      setCategory("ALL");
    }
  }, [scales, category, groupOptions]);

  const shownGroups = useMemo(
    () =>
      groupOptions
        .filter((group) => category === "ALL" || group.category === category)
        .map((group) => ({
          ...group,
          items: group.items.filter((item) =>
            matchesCatalogTerm(
              [
                item.code,
                item.name,
                item.shortName ?? "",
                item.description,
                group.label,
              ],
              search
            )
          ),
        }))
        .filter((group) => group.items.length > 0),
    [groupOptions, category, search]
  );

  const count = shownGroups.reduce((sum, group) => sum + group.items.length, 0);
  const freshness = entryLoadState({
    loading,
    failed,
    hasSnapshot: scales !== null,
  });
  const list = entryListState(freshness, count);
  const lastTime = entrySnapshotTime(updatedAt);
  const showCards = list === "ready" || (list === "stale" && count > 0);
  const refreshing = freshness === "loading" || freshness === "refreshing";

  const availableCategories = useMemo(
    () => new Set(groupOptions.map((g) => g.category)),
    [groupOptions]
  );

  function selectSituation(cat: ScaleCategory) {
    setCategory((prev) => (prev === cat ? "ALL" : cat));
    setSearch("");
    const el = document.getElementById("scale-catalogue");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className={ui.surface}>
      <main className={ui.wrap}>
        <EntryNotice />

        {/* 第一屏：只突出一个重点——面向咨询师的临床评估与个案施测入口 */}
        <section className={ui.hero} aria-labelledby="catalogue-title">
          <div className={ui.heroCopy}>
            <h1 id="catalogue-title">
              初诊评估、会谈前测还是疗效追踪？快速匹配标准化量表
            </h1>
            <p className={ui.heroLead}>
              面向心理咨询师的临床辅助测评工作区。支持咨询室现场施测、生成来访者前测组合包，以及跨会谈纵向量表对比。
            </p>
            <div className={ui.actions}>
              <Link className={ui.primary} href="/counselor">
                进入咨询师工作台
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <a className={ui.button} href="#scale-catalogue">
                <ArrowDown aria-hidden="true" size={16} />
                浏览量表库
              </a>
            </div>
          </div>
          <div className={ui.heroVisual}>
            <CalmProfileIllustration />
          </div>
        </section>

        {/* 可视化选表入口：按来访者主诉与评估目标直达对应量表 */}
        {scales !== null && (
          <section className={ui.situationSection} aria-label="按来访者主诉或评估目标筛选">
            <p className={ui.situationLabel}>按来访者主诉或当前评估目标快速选表</p>
            <div className={ui.situationGrid}>
              {SITUATION_SHORTCUTS.filter((s) =>
                availableCategories.has(s.category)
              ).map(({ category: cat, text, Icon }) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => selectSituation(cat)}
                  className={ui.situationBtn}
                >
                  <Icon aria-hidden="true" size={17} />
                  <span>{text}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 第二屏：标准化量表库与可视化主题筛选 */}
        <section
          id="scale-catalogue"
          className={ui.catalogBody}
          aria-labelledby="catalogue-scales"
          tabIndex={-1}
        >
          <div className={ui.catalogTopBar}>
            <div>
              <h2 className={ui.sectionTitle} id="catalogue-scales">
                标准化量表库
              </h2>
              {list === "ready" && (
                <p className={ui.meta}>
                  当前显示 {count} 套 · 共 {scales?.length} 套量表 · 支持现场施测或前往工作台组合发卷
                </p>
              )}
            </div>
            <div className={ui.tags}>
              {scales !== null && (
                <div className={ui.searchWrap} role="search" aria-label="搜索量表">
                  <Search aria-hidden="true" size={16} />
                  <input
                    type="search"
                    aria-label="搜索量表名称或编号"
                    className={ui.searchInput}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索量表名、缩写或主诉，如 PHQ-9、睡眠"
                  />
                </div>
              )}
              {failed && (
                <button
                  type="button"
                  className={ui.button}
                  onClick={() => setReloadTick((n) => n + 1)}
                  disabled={refreshing}
                >
                  <RefreshCw aria-hidden="true" size={15} />
                  重新加载
                </button>
              )}
            </div>
          </div>

          {/* 可视化主题芯片筛选栏（替代下拉框） */}
          {scales !== null && groupOptions.length > 0 && (
            <div
              className={ui.categoryChips}
              role="group"
              aria-label="按主题筛选量表"
            >
              <button
                type="button"
                className={ui.chip}
                aria-pressed={category === "ALL"}
                onClick={() => setCategory("ALL")}
              >
                全部
                <span className={ui.chipCount}>{scales.length}</span>
              </button>
              {groupOptions.map((g) => (
                <button
                  key={g.category}
                  type="button"
                  className={ui.chip}
                  aria-pressed={category === g.category}
                  onClick={() => setCategory(g.category)}
                >
                  {g.label}
                  <span className={ui.chipCount}>{g.items.length}</span>
                </button>
              ))}
            </div>
          )}

          <div aria-live="polite" aria-atomic="true" role="status">
            {list === "loading" && (
              <p className={ui.state}>正在读取量表目录…</p>
            )}
            {list === "unavailable" && (
              <p className={ui.stateError}>暂时无法读取量表目录，请重新加载。</p>
            )}
            {list === "stale" && (
              <p className={ui.stateStale}>
                目录未更新；
                {lastTime ? "保留 " + lastTime + " 的上次结果。" : "保留上次结果。"}
                {count === 0 ? " 上次目录没有匹配项，当前结果未核实。" : ""}
              </p>
            )}
            {list === "empty" && (
              <p className={ui.state}>
                {scales?.length
                  ? "没有找到符合条件的量表。"
                  : "当前目录没有可用量表。"}
              </p>
            )}
          </div>

          {list === "empty" && Boolean(search || category !== "ALL") && (
            <div className={ui.actions}>
              <button
                type="button"
                className={ui.button}
                onClick={() => {
                  setSearch("");
                  setCategory("ALL");
                }}
              >
                清除筛选
              </button>
            </div>
          )}

          {/* 左分类标题 + 右侧主次分明量表卡片（首项焦点大卡，其余紧凑卡片） */}
          {showCards &&
            shownGroups.map(({ category: scaleCategory, label, Icon, items }) => (
              <section
                key={scaleCategory}
                className={ui.group}
                aria-label={label}
              >
                <div className={ui.groupAside}>
                  <h3 className={ui.groupTitle}>
                    <Icon aria-hidden="true" size={17} />
                    {label}
                  </h3>
                  <p className={ui.groupCount}>{items.length} 套量表</p>
                </div>

                <div className={ui.catalogGrid}>
                  {items.map((item, idx) => {
                    const estMinutes =
                      minutes?.[item.code] ?? item.estimatedMinutes;
                    const isLead = idx === 0;
                    const isQuick = estMinutes <= 2;

                    if (isLead) {
                      return (
                        <article
                          className={ui.cardLead}
                          key={item.code}
                          aria-labelledby={"scale-title-" + item.code}
                        >
                          <div className={ui.cardLeadBody}>
                            <div className={ui.cardHeader}>
                              <span className={ui.scaleCode}>{item.code}</span>
                              {item.isNonClinical && (
                                <span className={`${ui.badge} ${ui.badgeNeutral}`}>
                                  非临床画像
                                </span>
                              )}
                              {isQuick && <span className={ui.badge}>快筛</span>}
                            </div>
                            <h4
                              className={ui.subTitle}
                              id={"scale-title-" + item.code}
                            >
                              {item.name}
                            </h4>
                            <p className={ui.cardDesc}>{item.description}</p>
                            {item.code === "SCL-90" && item.licenseNotice && (
                              <p className={ui.meta}>{item.licenseNotice}</p>
                            )}
                          </div>
                          <div className={ui.cardLeadSide}>
                            <LengthMeter
                              itemCount={item.itemCount}
                              minutes={estMinutes}
                            />
                            <button
                              type="button"
                              aria-label={"现场施测 " + item.code}
                              className={ui.primary}
                              onClick={() => onStartAction(item.code)}
                            >
                              现场施测
                              <ArrowRight aria-hidden="true" size={15} />
                            </button>
                          </div>
                        </article>
                      );
                    }

                    return (
                      <article
                        className={ui.card}
                        key={item.code}
                        aria-labelledby={"scale-title-" + item.code}
                      >
                        <div className={ui.cardHeader}>
                          <span className={ui.scaleCode}>{item.code}</span>
                          {item.isNonClinical && (
                            <span className={`${ui.badge} ${ui.badgeNeutral}`}>
                              非临床画像
                            </span>
                          )}
                          {isQuick && <span className={ui.badge}>快筛</span>}
                        </div>
                        <h4
                          className={ui.subTitle}
                          id={"scale-title-" + item.code}
                        >
                          {item.name}
                        </h4>
                        <p className={ui.cardDesc}>{item.description}</p>
                        {item.code === "SCL-90" && item.licenseNotice && (
                          <p className={ui.meta}>{item.licenseNotice}</p>
                        )}
                        <div className={ui.cardFooter}>
                          <LengthMeter
                            itemCount={item.itemCount}
                            minutes={estMinutes}
                          />
                          <button
                            type="button"
                            aria-label={"现场施测 " + item.code}
                            className={ui.button}
                            onClick={() => onStartAction(item.code)}
                          >
                            施测
                            <ArrowRight aria-hidden="true" size={15} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
        </section>
      </main>
    </div>
  );
}
