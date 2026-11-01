import { NutritionSubnav } from "@/components/coach/nutrition-subnav";
import { FoodDbBanner } from "@/components/nutrition/food-db-banner";
import { PageHeader } from "@/components/shared/page-header";

export default function NutritionLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Nutrition" description="Foods, recipes and meal plans for your clients." />
      <div className="mb-4">
        <FoodDbBanner role="coach" />
      </div>
      <NutritionSubnav />
      {children}
    </>
  );
}
