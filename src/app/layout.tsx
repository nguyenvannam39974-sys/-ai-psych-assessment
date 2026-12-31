import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "心尺 · 心理咨询专业测评系统",
  description: "面向心理咨询师的标准化量表施测、个案档案管理与纵向追踪工具",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
