import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "伤病科普" };

export default function InjuriesPage() {
  return (
    <ComingSoon
      eyebrow="伤病科普 · 开发中"
      title="别让一场球，歇上三个月"
      description="膝盖、脚踝、肩、腰、肘——羽毛球最常见的伤病，其实大多可以预防。内容会从原来的小程序资料库迁移过来，并补上热身与康复动作。"
      items={[
        "按部位分类：膝盖 / 脚踝 / 肩 / 腰 / 肘",
        "每种伤病的成因、急性处理与恢复周期",
        "打球前的动态热身清单，可勾选打卡",
        "后续接入 AI 动作分析，识别高风险发力",
      ]}
    />
  );
}
