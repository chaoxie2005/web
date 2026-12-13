import type { Metadata, Viewport } from "next";

import { SiteChrome } from "@/components/site-chrome";
import { getSessionUser } from "@/lib/auth";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "羽球局 · 羽毛球记分与球友社区",
    template: "%s · 羽球局",
  },
  description:
    "羽毛球记分与大屏工具：21 分制自动结算、红黄牌、一键撤回，大屏同步比分，多机位慢放复核。",
  applicationName: "羽球局",
};

export const viewport: Viewport = {
  themeColor: "#071524",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("badminton_theme");if(t==="wimbledon")t="sand";if(t==="glacier")t="cyber";if(!t)t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <SiteChrome user={user}>{children}</SiteChrome>
      </body>
    </html>
  );
}
