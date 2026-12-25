"use client";

import { VERTICAL_CATEGORIES } from "@repo/shared";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Button } from "@/components/ui/button";

export function CategoryFilter() {
  const [category, setCategory] = useQueryState(
    "category",
    parseAsStringLiteral(VERTICAL_CATEGORIES).withDefault("UR"),
  );

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {VERTICAL_CATEGORIES.map((item) => (
        <Button
          key={item}
          size="sm"
          variant={category === item ? "default" : "outline"}
          onClick={() => void setCategory(item)}
        >
          {item}
        </Button>
      ))}
    </div>
  );
}
