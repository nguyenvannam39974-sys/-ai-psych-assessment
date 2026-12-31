import { PersonalNavBar } from "@/components/personal/PersonalNavBar";

export default function PersonalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-canvas">
      <PersonalNavBar />
      {/* PersonalNavBar 已在顶部为固定免责声明留出偏移，隐藏子视图内重复的占位高度块 */}
      <div className="[&_div[aria-hidden='true'].invisible]:hidden">
        {children}
      </div>
    </div>
  );
}
