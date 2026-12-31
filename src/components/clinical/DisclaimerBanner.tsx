import { Info } from "lucide-react";

export function DisclaimerBanner() {
  const content = (
    <div className="mx-auto flex h-8 max-w-5xl items-center justify-center gap-2 px-4 text-xs text-muted">
      <Info aria-hidden="true" className="size-3.5 shrink-0 text-control" />
      <p className="truncate">本系统提供标准化心理量表施测与记录，结果仅供心理咨询师结合临床会谈综合评估参考，不构成医疗诊断</p>
    </div>
  );

  return (
    <>
      <aside
        aria-label="测评说明"
        className="fixed inset-x-0 top-0 z-50 border-b border-line bg-canvas text-muted"
      >
        {content}
      </aside>
      <div aria-hidden="true" className="invisible border-b">
        {content}
      </div>
    </>
  );
}
