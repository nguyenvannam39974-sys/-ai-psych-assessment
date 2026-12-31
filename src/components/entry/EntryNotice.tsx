import React from "react";
import { Info } from "lucide-react";
import ui from "./entry.module.css";

/** 首页与工作台顶部细条非诊断说明，不再套独立边框卡片 */
export function EntryNotice() {
  return (
    <aside aria-label="测评说明" className={ui.notice}>
      <Info aria-hidden="true" size={15} />
      <p>本系统提供标准化心理量表施测与记录，结果仅供心理咨询师结合临床会谈综合评估参考，不构成医疗诊断</p>
    </aside>
  );
}
