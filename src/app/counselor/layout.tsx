import { PersonalNavBar } from "@/components/personal/PersonalNavBar";

export default function CounselorLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-canvas">
      <PersonalNavBar />
      <div className="[&_div[aria-hidden='true'].invisible]:hidden">
        {children}
      </div>
    </div>
  );
}
